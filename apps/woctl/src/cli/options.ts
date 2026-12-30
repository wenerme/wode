import { type CliOption, type CliOptions, CliUsageError } from '@wener/common/cli/CliCommand';
import { ENV, LEGACY_ENV } from '../const';

export const GlobalCliOptions: readonly CliOption[] = [
	{ name: 'context', aliases: ['c'], description: 'Select a context for this command' },
	{ name: 'json', type: 'boolean', description: 'Complete JSON output' },
	{
		name: 'output',
		aliases: ['o'],
		description: 'Data output: table, json, yaml, csv, md, etc. (default: table; compact JSON in agents)',
	},
	{ name: 'format', aliases: ['f'], description: 'Output fields, e.g. name,provider' },
	{ name: 'compact', type: 'boolean', negatable: true, description: 'Compact JSON output; disable with --no-compact' },
	{ name: 'log-level', description: 'Log level: trace, verbose, debug, info, warning, error' },
	{ name: 'verbose', type: 'boolean', description: 'Enable verbose logging' },
];

export const RenderCommand = { name: 'render' } as const;
export const MarkdownCommand = { name: 'markdown', aliases: ['md'] } as const;

export function isRenderCommand(name: string | undefined): boolean {
	return (
		name === RenderCommand.name ||
		name === MarkdownCommand.name ||
		MarkdownCommand.aliases.some((alias) => alias === name)
	);
}

const LogLevels = ['trace', 'verbose', 'debug', 'info', 'warning', 'error'] as const;
export type LogLevel = (typeof LogLevels)[number];

export function createCliLogger(
	options: CliOptions,
	env: Readonly<Record<string, string | undefined>> | undefined,
	stderr: ((text: string) => void) | undefined,
) {
	// The CLI parser has already validated the declaration (one string or omitted).
	const value =
		options['log-level'] ??
		(options.verbose === true ? 'verbose' : (env?.[ENV.logLevel] ?? env?.[LEGACY_ENV.logLevel]));
	const configured = value === undefined || value === '' ? 'error' : value;
	const rank = LogLevels.indexOf(configured as LogLevel);
	if (rank < 0) throw new CliUsageError(`Invalid --log-level; use one of: ${LogLevels.join(', ')}`);
	return (level: LogLevel, message: string) => {
		if (stderr && LogLevels.indexOf(level) >= rank)
			stderr(`[${level}] ${message.replace(/[\u0000-\u001f\u007f]/gu, ' ').slice(0, 240)}`);
	};
}
