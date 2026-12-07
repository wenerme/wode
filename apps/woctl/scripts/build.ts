import { chmod, copyFile, rm } from 'node:fs/promises';
import { build } from 'esbuild';

const target = process.argv[2] ?? 'cli';
if (target !== 'cli' && target !== 'web' && target !== 'shell') {
	console.error('Unknown build target; expected cli, web, or shell.');
	process.exit(1);
}
const web = target !== 'cli';
const entry = { cli: 'src/cli/main.ts', web: 'src/web/index.ts', shell: 'src/shell.ts' }[target];
const chunkDirs = { web: 'dist/chunks/web', shell: 'dist/chunks/shell' };
// Browser builds split at dynamic imports: the Feishu OpenAPI catalog and other lazily loaded modules become chunks
// under dist/chunks/<target>/, fetched on first use, while the entry keeps its dist/<target>.js path. Nothing reads
// these builds as a single file (the site bundles from source, the npm package ships only dist/cli.js).
if (web) await rm(chunkDirs[target], { recursive: true, force: true });
await build({
	...(web
		? {
				entryPoints: { [target]: entry },
				outdir: 'dist',
				entryNames: '[name]',
				chunkNames: `chunks/${target}/[name]-[hash]`,
				splitting: true,
			}
		: { entryPoints: [entry], outfile: `dist/${target}.js` }),
	bundle: true,
	platform: web ? 'browser' : 'node',
	format: 'esm',
	target: web ? 'es2022' : 'node24',
	legalComments: 'none',
	external: web ? [] : ['pg-native', '@hyzyla/pdfium', 'canvaskit-wasm', 'excelize-wasm', 'pdfjs-dist', 'qrcode'],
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
	await Promise.all([
		chmod('dist/cli.js', 0o755),
		copyFile('src/native/keychain.swift', 'dist/keychain.swift'),
		build({
			entryPoints: ['src/native/telegram-mtproto-worker.ts'],
			outfile: 'dist/telegram-mtproto-worker.js',
			bundle: true, platform: 'node', format: 'esm', target: 'node24',
			external: ['teleproto', 'teleproto/*'],
		}),
	]);
}
