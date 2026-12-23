import { chmod, copyFile, readdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const target = process.argv[2] ?? 'cli';
if (target !== 'cli' && target !== 'web' && target !== 'shell') {
	console.error('Unknown build target; expected cli, web, or shell.');
	process.exit(1);
}
const web = target !== 'cli';
const entry = { cli: 'src/cli/main.ts', web: 'src/web/index.ts', shell: 'src/shell.ts' }[target];
const chunkDir = `dist/chunks/${target}`;
if (web) await rm(chunkDir, { recursive: true, force: true });
const define: Record<string, string> = {};
if (!web) {
	const { createNativeCli } = await import('../src/native/full-cli');
	const { commands } = createNativeCli(fileURLToPath(new URL('./unused-catalog.yaml', import.meta.url))).catalog();
	define.__WOCTL_NATIVE_ROOTS__ = JSON.stringify(commands.flatMap(({ name, aliases }) => [name, ...(aliases ?? [])]));
}
const { metafile } = await build({
	entryPoints: { [target]: entry },
	outdir: 'dist',
	entryNames: '[name]',
	chunkNames: `chunks/${target}/[name]-[hash]`,
	splitting: true,
	bundle: true,
	platform: web ? 'browser' : 'node',
	format: 'esm',
	target: web ? 'es2022' : 'node24',
	define,
	legalComments: 'none',
	metafile: !web,
	external: web
		? []
		: [
				'pg-native',
				'@hyzyla/pdfium',
				'canvaskit-wasm',
				'excelize-wasm',
				'pdfjs-dist',
				'qrcode',
				'teleproto',
				'koffi',
				'socks',
			],
	...(web
		? {}
		: {
				banner: {
					js: '#!/usr/bin/env node\nimport { createRequire as __createRequire } from "node:module";\nconst require = __createRequire(import.meta.url);',
				},
			}),
	logLevel: 'info',
});

if (!web) {
	if (!metafile) throw new Error('Node build did not return its output manifest');
	await chmod('dist/cli.js', 0o755);
	await copyFile(new URL('./woctl.sh', import.meta.url), 'dist/woctl');
	await chmod('dist/woctl', 0o755);
	// Do not delete the linked CLI's old chunks before a successful build. Only current
	// build output should go into the npm package alongside dist/cli.js.
	const current = new Set(Object.keys(metafile.outputs).map((file) => resolve(file)));
	for (const name of await readdir(chunkDir)) {
		const path = resolve(chunkDir, name);
		if (name.endsWith('.js') && !current.has(path)) await rm(path, { force: true });
	}
}
