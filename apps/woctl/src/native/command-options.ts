import { homedir } from 'node:os';
import { extname, resolve } from 'node:path';
import { CliUsageError } from '@wener/common/cli/CliCommand';
import { DEFAULT_CONFIG_DIRECTORY, DEFAULT_CONFIG_FILENAME, ENV, LEGACY_ENV } from '../const';

export function hasConfigFileExtension(path: string): boolean {
	return ['.yaml', '.yml'].includes(extname(path));
}

/** Resolve Node-only bootstrap options without constructing clients or writing configuration. */
export function getNativeCommandOptions(argv: readonly string[]): { argv: string[]; config: string } {
	const args: string[] = [];
	let config =
		process.env[ENV.config] ||
		process.env[LEGACY_ENV.config] ||
		resolve(homedir(), DEFAULT_CONFIG_DIRECTORY, DEFAULT_CONFIG_FILENAME);
	for (let i = 0; i < argv.length; i++) {
		const token = argv[i];
		if (token === '--') {
			args.push(...argv.slice(i));
			break;
		}
		if (token === '--config' || token.startsWith('--config=')) {
			const value = token === '--config' ? argv[++i] : token.slice('--config='.length);
			if (!value || value.startsWith('-')) throw new CliUsageError('--config requires a file path');
			config = value;
		} else args.push(token);
	}
	if (args.length === 1 && ['--version', '-v'].includes(args[0])) args[0] = 'version';
	return { argv: args, config: resolve(config) };
}
