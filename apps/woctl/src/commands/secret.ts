import { CliUsageError, renderCliOutput, type CliOptions } from '@wener/common/cli';
import { SecretOperationCompletedError, type SecretOperationOptions } from '@wener/common/secret';
import { ServiceCliYesOption, serviceCliRequireYes } from '@wener/common/service/cli';
import { ConfigSecretNamePattern, type ConfigSecretLookup } from '@wener/common/service/config';
import { getCliOutputOptions } from '@wener/common/cli/getCliOutputOptions';
import { optionString, openCommandBytes, readCommandBytes } from '../command-utils';
import type { CliExecution, WoctlCommand } from '../createCli';
import { type CliSecretOutputHost, encodeSecretJson, encodeSecretString, prepareSecretOutput, secretOutputOptions, validateSecretInputSource, writeSecretOutputBytes } from '../secret-output';

/** Host-local operations already scoped to woctl's own configuration secrets. */
export interface LocalSecretAccess {
	get: ConfigSecretLookup;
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
	return renderCliOutput(value, getCliOutputOptions(context, options));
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

export function createSecretCommand(store: LocalSecretAccess | undefined, output?: CliSecretOutputHost): WoctlCommand {
	return {
		name: 'secret',
		description: 'Manage local woctl configuration secrets',
		offline: true,
		commands: [
			{
				name: 'get',
				description: 'Read a local secret into an explicit, protected output',
				offline: true,
				arguments: '<NAME>',
				output: 'custom',
				options: [...secretOutputOptions],
				async run({ args, options }, context) {
					if (!store || context.host.runtime) throw new CliUsageError('Local secret get is unavailable');
					const name = secretName(args);
					const { reveal, sink } = await prepareSecretOutput(options, context, { host: output, label: 'Local' });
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
					const bytes = reveal ? encodeSecretJson(value, true) : encodeSecretString(value);
					try {
						await sink.write(bytes, { signal });
					} catch {
						throw new Error('Local secret output was not delivered');
					}
				},
			},
			{
				name: 'set',
				description: 'Create or replace a local secret',
				offline: true,
				arguments: '<NAME>',
				options: [
					{ name: 'input', description: 'UTF-8 @file or - (pipe, not TTY), up to 16 KiB, including trailing newlines' },
					ServiceCliYesOption,
				],
				async run({ args, options }, context) {
					if (!store?.set || context.host.runtime) throw new CliUsageError('Local secret set is unavailable');
					const name = secretName(args);
					serviceCliRequireYes(options, 'Local secret set');
					const summary = preparedSummary({ name, saved: true }, options, context);
					const input = optionString(options, 'input');
					if (!input || (input !== '-' && !(input.startsWith('@') && input.length > 1))) {
						throw new CliUsageError('Expected --input @file or --input -');
					}
					validateSecretInputSource(input, context, output);
					const { signal } = context;
					let value: string;
					try {
						let bytes: Uint8Array;
						if (input === '-') {
							bytes = await readCommandBytes(input, context, { maxBytes: 16 * 1024 });
						} else {
							const source = await openCommandBytes(input, context, { noFollow: true });
						try {
							if (!Number.isSafeInteger(source.size) || source.size > 16 * 1024) throw new Error();
							bytes = await source.read(0, source.size, { signal });
							const after = await source.stat({ signal });
							if (bytes.byteLength !== source.size || after.size !== source.size || after.version !== source.version) throw new Error();
						} finally {
							await source.close();
						}
						}
						value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
					} catch {
						signal.throwIfAborted();
						throw new CliUsageError('Cannot read a regular, unchanged UTF-8 secret input within 16 KiB');
					}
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
