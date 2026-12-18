import { CliUsageError } from '@wener/common/cli';
import type { ISecretService } from '@wener/common/secret';
import { ConfigSecretNamePattern } from '@wener/common/service/config';
import { optionString, readCommandBytes, writeCommandOutput } from '../command-utils';
import type { WoctlCommand } from '../createCli';

export function createSecretCommand(store: ISecretService | undefined): WoctlCommand {
	return {
		name: 'secret',
		description: 'Manage local woctl configuration secrets',
		offline: true,
		commands: [
			{
				name: 'create',
				description: 'Create a local secret without replacing an existing value',
				offline: true,
				arguments: '<NAME>',
				options: [{ name: 'input', description: 'UTF-8 @file or - (pipe, not TTY), up to 16 KiB, including trailing newlines' }],
				async run({ args, options }, context) {
					if (!store || context.host.runtime) throw new CliUsageError('Local secret creation is unavailable');
					const [name] = args;
					if (args.length !== 1 || !name || !ConfigSecretNamePattern.test(name)) throw new CliUsageError('Expected one valid secret name');
					const input = optionString(options, 'input');
					if (!input || (input !== '-' && !(input.startsWith('@') && input.length > 1))) {
						throw new CliUsageError('Expected --input @file or --input -');
					}
					if (input === '-' && context.term?.stdinIsTTY) {
						throw new CliUsageError('Do not type a secret into the terminal; use a protected @file or pipe it to stdin');
					}
					const { signal } = context;
					let value: string;
					try {
						const bytes = await readCommandBytes(input, context, { maxBytes: 16 * 1024 });
						value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
					} catch {
						signal.throwIfAborted();
						throw new CliUsageError('Cannot read secret input as UTF-8 within 16 KiB');
					}
					if (!value.length) throw new CliUsageError('Secret input must not be empty');
					signal.throwIfAborted();
					try {
						await store.create({ service: 'woctl', name }, value, { signal });
					} catch {
						signal.throwIfAborted();
						throw new Error('Cannot create local secret; existing secrets are never overwritten');
					}
					writeCommandOutput({ name, created: true }, options, context);
				},
			},
		],
	};
}
