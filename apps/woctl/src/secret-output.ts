import { type CliContext, type CliOptions, CliUsageError } from '@wener/common/cli';
import { optionString } from './command-utils';
import type { CliExecution } from './createCli';

type Call = { signal: AbortSignal };
type SecretSink = { write(content: Uint8Array, options: Call): Promise<void> };

export interface CliSecretOutputHost {
	prepareSecretFile?(path: string, options: Call): Promise<SecretSink>;
	prepareSecretStdout?(context: Pick<CliContext, 'term'>): SecretSink | undefined;
	allowSecretStdin?(context: Pick<CliContext, 'term'>): boolean;
}

export const secretOutputOptions = [
	{ name: 'secret-out', description: 'Create a new private file with the secret' },
	{ name: 'reveal', type: 'boolean', description: 'Write secret JSON to stdout if permitted by the local host' },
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

/** Authorize the destination before looking up any secret. Never use a regular renderer or file writer. */
export async function prepareSecretOutput(
	options: CliOptions,
	context: CliExecution,
	{ host, label, fileOnly }: { host?: CliSecretOutputHost; label: 'Vault' | 'Local'; fileOnly?: string },
) {
	const path = optionString(options, 'secret-out');
	const reveal = options.reveal === true;
	if (fileOnly && (reveal || path === undefined || !path.trim() || path === '-')) throw new CliUsageError(fileOnly);
	if ((path !== undefined) === reveal || (path !== undefined && (!path.trim() || path === '-')))
		throw new CliUsageError('Choose one of --secret-out FILE or --reveal');
	if (['json', 'output', 'format', 'compact'].some((key) => options[key] !== undefined))
		throw new CliUsageError(`${label} secret output does not support presentation flags`);
	if (context.host.runtime || !host)
		throw new CliUsageError(label === 'Vault' ? 'Vault requires an authorized local host' : 'Local secret output requires an authorized local host');
	if (path !== undefined) {
		if (!host.prepareSecretFile) throw new CliUsageError(`Host does not provide protected ${label} file output`);
		return { reveal, sink: await host.prepareSecretFile(path, { signal: context.signal }) };
	}
	const sink = host.prepareSecretStdout?.(context);
	if (!sink)
		throw new CliUsageError(`Host does not allow ${label} secrets on stdout; use --secret-out FILE`);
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

export function encodeSecretJson(value: unknown, reveal = false): Uint8Array {
	const json = JSON.stringify(value);
	// An opted-in terminal must not interpret control sequences inside a secret as terminal control commands.
	const output = reveal ? json.replace(/[\p{Cc}\p{Cf}]/gu, (character) =>
		character.split('').map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`).join('')) : json;
	return new TextEncoder().encode(`${output}\n`);
}
