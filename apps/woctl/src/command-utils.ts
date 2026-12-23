import { type CliContext, type CliOptions, CliUsageError, renderCliOutput } from '@wener/common/cli';
import { getCliOutputOptions } from '@wener/common/cli/getCliOutputOptions';
import type { CliConfig } from 'common/context';
import type { CliExecution, CliHost } from './createCli';
import type { CliTable } from '@wener/common/cli';
import type { ServiceCliByteSource } from '@wener/common/service/cli';

export function setConfigEntry<T>(record: Record<string, T>, key: string, value: T): void {
	Object.defineProperty(record, key, { value, enumerable: true, configurable: true, writable: true });
}

export function optionString(options: CliOptions, key: string): string | undefined {
	const value = options[key];
	if (value !== undefined && typeof value !== 'string') throw new CliUsageError(`--${key} requires one value`);
	return value;
}
export function optionStrings(options: CliOptions, key: string): string[] {
	const value = options[key];
	if (value === undefined) return [];
	if (typeof value === 'string') return [value];
	if (Array.isArray(value)) return value;
	throw new CliUsageError(`--${key} requires values`);
}
export function optionNumber(
	options: CliOptions,
	key: string,
	constraints: { min?: number; max?: number; integer?: boolean } = {},
): number | undefined {
	const value = optionString(options, key);
	if (value === undefined) return undefined;
	const number = Number(value);
	if (
		!value.trim() ||
		!Number.isFinite(number) ||
		(constraints.integer && !Number.isSafeInteger(number)) ||
		number < (constraints.min ?? -Infinity) ||
		number > (constraints.max ?? Infinity)
	)
		throw new CliUsageError(`Invalid --${key}`);
	return number;
}
export function writeCommandOutput(value: unknown, options: CliOptions, context: CliContext, table?: CliTable): void {
	context.signal.throwIfAborted();
	context.stdout(renderCliOutput(value, { ...getCliOutputOptions(context, options), ...(table ? { table } : {}) }));
}

export function validateCommandOutputTarget(options: CliOptions, context: CliExecution): void {
	const filename = optionString(options, 'output-file');
	if (filename !== undefined && !filename.trim()) throw new CliUsageError('--output-file requires a path');
	if (filename && filename !== '-' && !context.host.writeText) throw new CliUsageError('Host does not support file output');
}

export async function writeCommandOutputToFile(value: unknown, options: CliOptions, context: CliExecution, table?: CliTable): Promise<void> {
	validateCommandOutputTarget(options, context);
	const filename = optionString(options, 'output-file');
	if (!filename || filename === '-') return writeCommandOutput(value, options, context, table);
	context.signal.throwIfAborted();
	const rendered = renderCliOutput(value, { ...getCliOutputOptions(context, options), ...(table ? { table } : {}) });
	await context.host.writeText!(filename, rendered.endsWith('\n') ? rendered : `${rendered}\n`, { signal: context.signal });
	context.signal.throwIfAborted();
}
export async function readCommandText(
	value: string,
	context: { host: Pick<CliHost, 'readText'>; signal: AbortSignal },
	limits?: { maxBytes?: number },
): Promise<string> {
	context.signal.throwIfAborted();
	const maxBytes = Math.min(limits?.maxBytes ?? 16 * 1024 * 1024, 16 * 1024 * 1024);
	let result = value;
	if (value.startsWith('@') || value === '-') {
		if (!context.host.readText) throw new CliUsageError('Host does not support file or stdin input');
		result = await context.host.readText(value, { signal: context.signal, maxBytes });
	}
	context.signal.throwIfAborted();
	if (new TextEncoder().encode(result).byteLength > maxBytes) throw new CliUsageError('Input exceeds size limit');
	return result;
}
/** Binary input only from `@file` or `-`; plain argument text is not treated as bytes. */
export async function readCommandBytes(
	value: string,
	context: { host: Pick<CliHost, 'readBytes'>; signal: AbortSignal },
	limits?: { maxBytes?: number },
): Promise<Uint8Array> {
	context.signal.throwIfAborted();
	const maxBytes = Math.min(limits?.maxBytes ?? 16 * 1024 * 1024, 64 * 1024 * 1024);
	if (!value.startsWith('@') && value !== '-') throw new CliUsageError('Binary input must be @file or - (stdin)');
	if (!context.host.readBytes) throw new CliUsageError('Host does not support binary file or stdin input');
	const result = await context.host.readBytes(value, { signal: context.signal, maxBytes });
	context.signal.throwIfAborted();
	if (result.byteLength > maxBytes) throw new CliUsageError('Input exceeds size limit');
	return result;
}
/**
 * Ranged `@file` input: the host opens the file without reading it, and every read stops with the command as well as
 * with its own signal. Stdin cannot be read in slices. `noFollow` refuses a link at the path instead of following it.
 */
export async function openCommandBytes(
	value: string,
	context: { host: Pick<CliHost, 'openBytes'>; signal: AbortSignal },
	options: { noFollow?: boolean } = {},
): Promise<ServiceCliByteSource> {
	context.signal.throwIfAborted();
	if (!value.startsWith('@')) throw new CliUsageError('Ranged binary input must be @file');
	if (!context.host.openBytes) throw new CliUsageError('Host does not support ranged file input');
	const source = await context.host.openBytes(value, {
		signal: context.signal,
		...(options.noFollow ? { noFollow: true } : {}),
	});
	const signal = (options?: { signal?: AbortSignal }) =>
		options?.signal ? AbortSignal.any([context.signal, options.signal]) : context.signal;
	return {
		size: source.size,
		...(source.version === undefined ? {} : { version: source.version }),
		read: (offset, length, options) => source.read(offset, length, { signal: signal(options) }),
		stat: (options) => source.stat({ signal: signal(options) }),
		close: () => source.close(),
	};
}
export async function loadCommandContext(context: CliExecution, options: CliOptions) {
	context.signal.throwIfAborted();
	return context.getConfigContext(options);
}
export async function changeCommandConfig(
	context: CliExecution,
	options: CliOptions,
	edit: (config: CliConfig, contextName: string) => void,
): Promise<void> {
	context.signal.throwIfAborted();
	const config = await context.host.config.load({ context: optionString(options, 'context') });
	const selected = context.getConfigContext(options);
	edit(config, selected.name);
	context.signal.throwIfAborted();
	await context.host.config.save(config);
	writeCommandOutput({ saved: true }, options, context);
}
