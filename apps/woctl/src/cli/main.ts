import type { CliContext } from '@wener/common/cli/Cli';
import { CliHelpOption, CliUsageError } from '@wener/common/cli/CliCommand';
import { findCliCommandIndex, parseCliArgs, unknownCliCommandError } from '@wener/common/cli/parseCliArgs';
import { APP_NAME } from '../const';
import { getNativeCommandOptions, hasConfigFileExtension } from '../native/command-options';
import { GlobalCliOptions, isRenderCommand } from './options';

// Injected from the native registry. Dispatch includes hidden and configured roots; spelling hints do not.
// Running this TS file directly has no manifest and uses the normal registry.
declare const __WOCTL_NATIVE_ROOTS__: { registered: readonly string[]; visible: readonly string[] };

async function main(signal: AbortSignal): Promise<number> {
	const input = getNativeCommandOptions(process.argv.slice(2));
	const globalOptions = [CliHelpOption, ...GlobalCliOptions];
	const command = input.argv[findCliCommandIndex(input.argv, globalOptions)];
	const supportedConfig = hasConfigFileExtension(input.config);
	if (
		supportedConfig &&
		typeof __WOCTL_NATIVE_ROOTS__ !== 'undefined' &&
		!__WOCTL_NATIVE_ROOTS__.registered.includes(command ?? '')
	) {
		// No root matched, so only global options apply. Keep the full parser's error order and token redaction.
		const { args } = parseCliArgs(input.argv, globalOptions);
		if (args.length) throw unknownCliCommandError(args[0], '', () => __WOCTL_NATIVE_ROOTS__.visible);
	}
	const io: CliContext = {
		signal,
		stdoutStream: new WritableStream<Uint8Array>({
			write(chunk) {
				return new Promise<void>((resolve, reject) => {
					const { stdout } = process;
					const onError = (error: Error) => reject(error);
					stdout.once('error', onError);
					try {
						stdout.write(chunk, (error) => {
							if (error) {
								reject(error);
								// Node reports callback errors before emitting the stream error (for example EPIPE).
								setImmediate(() => stdout.removeListener('error', onError));
							} else {
								stdout.removeListener('error', onError);
								resolve();
							}
						});
					} catch (error) {
						stdout.removeListener('error', onError);
						reject(error);
					}
				});
			},
		}),
		columns: process.stdout.columns,
		write: (value) => {
			process.stdout.write(value);
		},
		stdout: (value) => {
			process.stdout.write(value.endsWith('\n') ? value : `${value}\n`);
		},
		stderr: (value) => {
			process.stderr.write(`${value}\n`);
		},
	};
	// Unsupported config extensions still use the normal native configuration error path.
	if (isRenderCommand(command) && supportedConfig) {
		const { executeNativeRender } = await import('../native/render-cli');
		return executeNativeRender(input.argv, io);
	}
	const { executeNativeCli } = await import('../native/full-cli');
	return executeNativeCli({ ...input, secretStdoutOwner: { interrupt: abort, stopOnAbort: () => process.exit(130) } }, io);
}

const controller = new AbortController();
const abort = () => controller.abort(new Error('Command cancelled'));
process.once('SIGINT', abort);
process.once('SIGTERM', abort);
try {
	process.exitCode = await main(controller.signal);
} catch (error) {
	process.stderr.write(`${APP_NAME}: ${error instanceof Error ? error.message : 'Command failed'}\n`);
	process.exitCode = controller.signal.aborted
		? 130
		: error instanceof CliUsageError ||
				(error instanceof Error &&
					error.name === 'CliConfigError' &&
					error instanceof (await import('common/context')).CliConfigError)
			? 2
			: 1;
} finally {
	process.removeListener('SIGINT', abort);
	process.removeListener('SIGTERM', abort);
}
