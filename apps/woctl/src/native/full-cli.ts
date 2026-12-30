import type { CliContext } from '@wener/common/cli/Cli';
import { createCli } from '../createCli';
import { createNativeHost, type NativeHostOptions } from './index';

export function createNativeCli(config: string) {
	return createCli(createNativeHost({ config }));
}

export async function executeNativeCli(input: NativeHostOptions & { argv: readonly string[] }, io: CliContext) {
	return (await createCli(createNativeHost(input)).execute(input.argv, io)).exitCode;
}
