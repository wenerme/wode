import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { expect, it } from 'vitest';

it('keeps the Feishu flows browser-safe and independent of the CLI', async () => {
	const result = await build({
		entryPoints: [fileURLToPath(new URL('./index.ts', import.meta.url))],
		bundle: true,
		write: false,
		platform: 'browser',
		format: 'esm',
		metafile: true,
		logLevel: 'silent',
	});
	const inputs = Object.keys(result.metafile!.inputs);
	expect(inputs.filter((path) => /(?:^|\/)cli(?:\/|\.ts$)|^node:/u.test(path))).toEqual([]);
});
