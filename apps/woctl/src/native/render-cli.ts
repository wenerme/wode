import { Cli, type CliContext } from '@wener/common/cli/Cli';
import { createCliLogger, GlobalCliOptions } from '../cli/options';
import { createRenderCommands, type RenderExecution } from '../commands/render';
import { APP_NAME, ENV, LEGACY_ENV } from '../const';
import { createNativeRenderHost } from './render-host';

/** The Node entry selects this registry only for render/markdown; no service configuration is needed. */
export async function executeNativeRender(argv: readonly string[], io: CliContext): Promise<number> {
	const host = createNativeRenderHost(process.cwd());
	const selected = host.env?.[ENV.context] || host.env?.[LEGACY_ENV.context] || undefined;
	const commands = createRenderCommands();
	const createRenderCli = (context?: string) => {
		const cli = new Cli<RenderExecution>(APP_NAME, {
			options: GlobalCliOptions.map((option) => (option.name === 'context' ? { ...option, default: context } : option)),
		});
		for (const command of commands) cli.add(command);
		cli.seal();
		return cli;
	};
	let cli = createRenderCli(selected);
	const parsed = cli.parse(argv);
	const explicitContext = parsed.options.context;
	if (parsed.options.help && typeof explicitContext === 'string' && explicitContext !== selected)
		cli = createRenderCli(explicitContext);
	const log = createCliLogger(parsed.options, host.env, io.stderr);
	log('debug', 'context=<unavailable> services=0');
	log('info', `execute ${parsed.path.join(' ')}`);
	return (await cli.execute(argv, { ...io, term: io.term ?? host.term, env: io.env ?? host.env, host }))?.exitCode ?? 0;
}
