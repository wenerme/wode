import { CliUsageError, renderCliOutput, type CliOptions } from '@wener/common/cli';
import { SecretOperationCompletedError, type SecretOperationOptions, SecretOperationUnsupportedError } from '@wener/common/secret';
import { ServiceCliYesOption, serviceCliRequireYes } from '@wener/common/service/cli';
import { ConfigSecretNamePattern, type ConfigSecretLookup } from '@wener/common/service/config';
import { getCliOutputOptions } from '@wener/common/cli/getCliOutputOptions';
import { optionString, openCommandBytes, readCommandBytes, writeCommandOutput } from '../command-utils';
import type { CliExecution, WoctlCommand } from '../createCli';
import { encodeMaskedSecretText, encodeSecretString, encodeSecretTerminalText, localSecretOutputOptions, type LocalSecretOutputHost, prepareSecretOutput, validateSecretInputSource, writeSecretOutputBytes } from '../secret-output';

const maxInputBytes = 16 * 1024;

/** Host-local operations already scoped to woctl's own configuration secrets. */
export interface LocalSecretAccess {
	get: ConfigSecretLookup;
	list(options?: SecretOperationOptions): Promise<readonly string[]>;
	set?(name: string, value: string, options?: SecretOperationOptions): Promise<void>;
	delete?(name: string, options?: SecretOperationOptions): Promise<boolean>;
}

function secretName(args: readonly string[]) {
	const [name] = args;
	if (args.length !== 1 || !name || ConfigSecretNamePattern.exec(name)?.[0] !== name)
		throw new CliUsageError('Expected one valid secret name');
	return name;
}

function preparedSummary(value: unknown, options: CliOptions, context: CliExecution) {
	const format = getCliOutputOptions(context, options);
	try {
		return renderCliOutput(value, format);
	} catch {
		throw new CliUsageError('Invalid local secret summary fields; check --format');
	}
}

function selectSetInput(value: string | undefined, input: string | undefined) {
	if (value !== undefined) {
		if (input !== undefined) throw new CliUsageError('Choose either a positional VALUE or --input, not both');
		if (!value.length) throw new CliUsageError('Secret input must not be empty');
		if (!value.isWellFormed() || value.length > maxInputBytes || new TextEncoder().encode(value).byteLength > maxInputBytes)
			throw new CliUsageError('Secret input must be UTF-8 and at most 16 KiB');
		return { kind: 'value', value } as const;
	}
	if (!input || (input !== '-' && !(input.startsWith('@') && input.length > 1)))
		throw new CliUsageError('Expected a positional VALUE, --input @file or --input -');
	return { kind: 'input', input } as const;
}

async function readSetInput(input: string, context: CliExecution): Promise<string> {
	const { signal } = context;
	try {
		let bytes: Uint8Array;
		if (input === '-') {
			bytes = await readCommandBytes(input, context, { maxBytes: maxInputBytes });
		} else {
			const source = await openCommandBytes(input, context, { noFollow: true });
			try {
				if (!Number.isSafeInteger(source.size) || source.size > maxInputBytes) throw new Error();
				bytes = await source.read(0, source.size, { signal });
				const after = await source.stat({ signal });
				if (bytes.byteLength !== source.size || after.size !== source.size || after.version !== source.version) throw new Error();
			} finally {
				await source.close();
			}
		}
		return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
	} catch {
		signal.throwIfAborted();
		throw new CliUsageError('Cannot read a regular, unchanged UTF-8 secret input within 16 KiB');
	}
}

async function deliverSummary(value: string, context: CliExecution, action: 'set' | 'delete') {
	try {
		const stream = context.stdoutStream ?? context.writeStream;
		if (stream) {
			if (stream.locked) throw new Error();
			await writeSecretOutputBytes(stream, new TextEncoder().encode(value.endsWith('\n') ? value : `${value}\n`), context.signal);
		} else context.stdout(value);
	} catch {
		throw new Error(`Local secret ${action} completed but the summary was not delivered`);
	}
}

export function createSecretCommand(store: LocalSecretAccess | undefined, output?: LocalSecretOutputHost): WoctlCommand {
	return {
		name: 'secret',
		description: 'Manage local woctl configuration secrets',
		offline: true,
		commands: [
			{
				name: 'list',
				description: 'List local secret names without reading their values',
				summary: ['Fails if the selected local credential backend cannot list names.'],
				offline: true,
				async run({ options }, context) {
					if (!store || context.host.runtime) throw new CliUsageError('Local secret list is unavailable');
					const { signal } = context;
					let names: readonly string[];
					try {
						names = await store.list({ signal });
					} catch (error) {
						signal.throwIfAborted();
						if (error instanceof SecretOperationUnsupportedError) throw new SecretOperationUnsupportedError('list');
						throw new Error('Local secret list failed');
					}
					const rows = [...new Set(names.filter((name) => typeof name === 'string' && ConfigSecretNamePattern.exec(name)?.[0] === name))]
						.sort().map((name) => ({ name }));
					if (options.output === undefined && options.format === undefined && options.json !== true) {
						signal.throwIfAborted();
						// Default human output is copyable, including on a narrow terminal.
						if (rows.length) context.stdout(rows.map(({ name }) => name).join('\n'));
					} else writeCommandOutput(rows, { ...options, truncate: false }, context);
				},
			},
			{
				name: 'get',
				description: 'Read a local secret using an explicit output mode',
				offline: true,
				arguments: '<NAME>',
				output: 'custom',
				options: localSecretOutputOptions,
				async run({ args, options }, context) {
					if (!store || context.host.runtime) throw new CliUsageError('Local secret get is unavailable');
					const name = secretName(args);
					const target = await prepareSecretOutput(options, context, { host: output, label: 'Local' });
					const { signal } = context;
					signal.throwIfAborted();
					let value: string | null;
					try {
						value = await store.get(name, { signal });
					} catch {
						signal.throwIfAborted();
						throw new Error('Local secret lookup failed');
					}
					signal.throwIfAborted();
					if (value === null) throw new Error('Local secret not found');
					const bytes = target.masked ? encodeMaskedSecretText(value)
						: target.reveal ? encodeSecretTerminalText(value) : encodeSecretString(value);
					try {
						await target.sink.write(bytes, { signal });
					} catch {
						throw new Error('Local secret output was not delivered');
					}
				},
			},
			{
				name: 'set',
				description: 'Create or replace a local secret',
				summary: [
					'Prefer --input for sensitive values; positional values are visible in process arguments.',
					'For a value starting with a dash, use: woctl secret set NAME -- VALUE',
				],
				offline: true,
				arguments: '<NAME> [VALUE]',
				redactUnknownOptions: true,
				options: [
					{ name: 'input', description: 'UTF-8 @file or - (pipe, not TTY), up to 16 KiB, including trailing newlines' },
					{ ...ServiceCliYesOption, description: 'Optional for compatibility; --yes=false prevents the write' },
				],
				async run({ args, options }, context) {
					if (!store?.set || context.host.runtime) throw new CliUsageError('Local secret set is unavailable');
					const name = secretName(args.slice(0, 1));
					if (options.yes === false) throw new CliUsageError('Local secret set declined (--yes=false)');
					const source = selectSetInput(args[1], optionString(options, 'input'));
					if (source.kind === 'input') validateSecretInputSource(source.input, context, output);
					const summary = preparedSummary({ name, saved: true }, options, context);
					const { signal } = context;
					signal.throwIfAborted();
					const value = source.kind === 'value' ? source.value : await readSetInput(source.input, context);
					if (!value.length) throw new CliUsageError('Secret input must not be empty');
					signal.throwIfAborted();
					try {
						await store.set(name, value, { signal });
					} catch (error) {
						if (error instanceof SecretOperationCompletedError)
							throw new Error('Local secret set completed but host cleanup failed; inspect the local secret before retrying');
						signal.throwIfAborted();
						throw new Error('Local secret set failed');
					}
					await deliverSummary(summary, context, 'set');
				},
			},
			{
				name: 'delete',
				description: 'Delete one local secret by name',
				offline: true,
				arguments: '<NAME>',
				options: [ServiceCliYesOption],
				async run({ args, options }, context) {
					if (!store?.delete || context.host.runtime) throw new CliUsageError('Local secret delete is unavailable');
					const name = secretName(args);
					serviceCliRequireYes(options, 'Local secret delete');
					const summaries = {
						false: preparedSummary({ name, deleted: false }, options, context),
						true: preparedSummary({ name, deleted: true }, options, context),
					};
					const { signal } = context;
					signal.throwIfAborted();
					let deleted: boolean;
					try {
						deleted = await store.delete(name, { signal });
					} catch (error) {
						if (error instanceof SecretOperationCompletedError)
							throw new Error('Local secret delete completed but host cleanup failed; inspect the local secret before retrying');
						signal.throwIfAborted();
						throw new Error('Local secret delete failed');
					}
					await deliverSummary(summaries[String(deleted) as 'true' | 'false'], context, 'delete');
				},
			},
		],
	};
}
