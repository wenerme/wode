import { type CliContext, type CliOptions, CliUsageError } from '@wener/common/cli';
import { optionString } from './command-utils';
import type { CliExecution } from './createCli';

type Call = { signal: AbortSignal };
export type SecretSink = { write(content: Uint8Array, options: Call): Promise<void> };

export interface CliSecretOutputHost {
	prepareSecretFile?(path: string, options: Call): Promise<SecretSink>;
	prepareSecretStdout?(context: Pick<CliContext, 'term'>): SecretSink | undefined;
	allowSecretStdin?(context: Pick<CliContext, 'term'>): boolean;
}

export interface LocalSecretOutputHost extends CliSecretOutputHost {
	prepareSecretMaskedStdout?(context: Pick<CliContext, 'term'>): SecretSink | undefined;
	prepareSecretRawStdout?(context: Pick<CliContext, 'term'>): SecretSink | undefined;
}

const secretFileOption = { name: 'secret-out', description: 'Create a new private file with the secret' } as const;

export const secretOutputOptions = [
	secretFileOption,
	{ name: 'reveal', type: 'boolean', description: 'Write secret JSON to stdout if permitted by the local host' },
] as const;

export const localSecretOutputOptions = [
	secretFileOption,
	{ name: 'mask', type: 'boolean', description: 'Show a masked preview with limited leading and trailing characters' },
	{ name: 'reveal', type: 'boolean', description: 'Display the secret as text on a terminal, escaping control characters' },
	{ name: 'stdout', type: 'boolean', description: 'Write exact UTF-8 bytes to non-terminal stdout without an added newline' },
] as const;

export async function writeSecretOutputBytes(stream: WritableStream<Uint8Array>, bytes: Uint8Array, signal: AbortSignal) {
	signal.throwIfAborted();
	const writer = stream.getWriter();
	try {
		await writer.write(bytes);
	} finally {
		writer.releaseLock();
	}
}

/** Authorize the destination before looking up any secret. Never use an ordinary CLI stream or renderer. */
export async function prepareSecretOutput(
	options: CliOptions,
	context: CliExecution,
	policy: { label: 'Vault'; host?: CliSecretOutputHost; fileOnly?: string } | { label: 'Local'; host?: LocalSecretOutputHost },
): Promise<{ reveal: boolean; masked?: true; sink: SecretSink }> {
	const { host, label } = policy;
	const path = optionString(options, 'secret-out');
	const reveal = options.reveal === true;
	const rawStdout = label === 'Local' && options.stdout === true;
	const masked = label === 'Local' && options.mask === true;
	const validFile = path !== undefined && Boolean(path.trim()) && path !== '-';
	if (policy.label === 'Vault' && policy.fileOnly && (reveal || !validFile)) throw new CliUsageError(policy.fileOnly);
	if (Number(path !== undefined) + Number(reveal) + Number(rawStdout) + Number(masked) !== 1 || (path !== undefined && !validFile))
		throw new CliUsageError(label === 'Local'
			? 'Choose one of --mask, --reveal, --stdout, or --secret-out FILE'
			: 'Choose one of --secret-out FILE or --reveal');
	if (['json', 'output', 'format', 'compact'].some((key) => options[key] !== undefined))
		throw new CliUsageError(`${label} secret output does not support presentation flags`);
	if (context.host.runtime || !host)
		throw new CliUsageError(label === 'Vault' ? 'Vault requires an authorized local host' : 'Local secret output requires an authorized local host');
	if (path !== undefined) {
		if (!host.prepareSecretFile) throw new CliUsageError(`Host does not provide protected ${label} file output`);
		return { reveal, sink: await host.prepareSecretFile(path, { signal: context.signal }) };
	}
	if (policy.label === 'Local' && masked) {
		const sink = policy.host?.prepareSecretMaskedStdout?.(context);
		if (!sink) throw new CliUsageError('Local secret --mask requires host-authorized stdout');
		return { reveal, masked: true, sink };
	}
	if (policy.label === 'Local' && rawStdout) {
		const sink = policy.host?.prepareSecretRawStdout?.(context);
		if (!sink) throw new CliUsageError('Local secret --stdout requires host-authorized non-terminal stdout; use --reveal on a terminal');
		return { reveal, sink };
	}
	const sink = host.prepareSecretStdout?.(context);
	if (!sink)
		throw new CliUsageError(label === 'Local'
			? 'Local secret --reveal requires a terminal; use --mask, --stdout, or --secret-out FILE'
			: 'Host does not allow Vault secrets on stdout; use --secret-out FILE');
	return { reveal, sink };
}

export function validateSecretInputSource(input: string, context: CliExecution, host?: CliSecretOutputHost): void {
	if (input === '-' && !host?.allowSecretStdin?.(context))
		throw new CliUsageError('Local secret stdin is unavailable or is connected to a terminal');
}

export function encodeSecretString(value: string, invalidUtf8 = 'Local secret cannot be written as exact UTF-8'): Uint8Array {
	const bytes = new TextEncoder().encode(value);
	if (new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes) !== value) throw new CliUsageError(invalidUtf8);
	return bytes;
}

function escapeCodeUnits(character: string): string {
	return character.split('').map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`).join('');
}

/** Display text, not JSON or a byte-exact transport. Only the final newline is emitted as a control character. */
export function encodeSecretTerminalText(value: string): Uint8Array {
	const text = value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (character) => {
		switch (character) {
			case '\n': return '\\n';
			case '\r': return '\\r';
			case '\t': return '\\t';
			default: return escapeCodeUnits(character);
		}
	});
	return encodeSecretString(`${text}\n`);
}

/** Conservative display heuristic, not an entropy estimate. The mask never encodes the exact length. */
export function encodeMaskedSecretText(value: string): Uint8Array {
	const mask = '****';
	const characters = value.isWellFormed() ? Array.from(value) : [];
	const length = characters.length;
	let edge = length >= 24 ? 4 : length >= 18 ? 3 : length >= 12 ? 2 : length >= 5 ? 1 : 0;
	const numeric = /^[\p{Nd}\p{Pd}\s.,_+():/\u066b\u066c\u2212]+$/u.test(value) && /\p{Nd}/u.test(value);
	if (edge && (numeric || [1, 2, 3, 4].some((period) =>
		length >= 2 * period && characters.every((character, index) => character === characters[index % period])))) edge = 0;
	// Check the hidden middle, not the displayed characters: varied ends must not unmask a nearly constant middle.
	while (edge > 0 && new Set(characters.slice(edge, -edge)).size < 2 * edge) edge--;
	return encodeSecretTerminalText(edge === 0 ? mask : `${characters.slice(0, edge).join('')}${mask}${characters.slice(-edge).join('')}`);
}

export function encodeSecretJson(value: unknown, reveal = false): Uint8Array {
	const json = JSON.stringify(value);
	// An opted-in terminal must not interpret control sequences inside a secret as terminal control commands.
	const output = reveal ? json.replace(/[\p{Cc}\p{Cf}]/gu, escapeCodeUnits) : json;
	return new TextEncoder().encode(`${output}\n`);
}
