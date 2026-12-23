import type { CliContext } from '@wener/common/cli/Cli';
import { createCli } from '../createCli';
import { createNativeHost } from './index';

export function createNativeCli(config: string) {
	return createCli(createNativeHost({ config }));
}

export async function executeNativeCli(input: { argv: readonly string[]; config: string }, io: CliContext) {
	return (await createNativeCli(input.config).execute(input.argv, io)).exitCode;
}
