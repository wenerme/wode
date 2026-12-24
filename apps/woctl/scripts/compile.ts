import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { smokeCompiledCli } from './compiled-smoke';

const { values } = parseArgs({
	options: {
		mode: { type: 'string', default: 'aot' },
		trim: { type: 'boolean' },
		explain: { type: 'string', multiple: true },
		outdir: { type: 'string' },
		outfile: { type: 'string' },
		help: { type: 'boolean', short: 'h' },
	},
});
if (values.help) {
	console.log(`Build an experimental woctl executable with Bun 1.5.
Usage: just compile [--mode=aot|jit|bytecode] [--trim] [--explain=summary|json|trim|guards|guards-json|allocations] [--outdir=PATH | --outfile=FILE]
By default, the output is separate from the npm CLI in dist/compiled. Use just install local to install the AOT binary in ~/.local/bin/woctl.
See docs/woctl/compilation.md for runtime limits.`);
	process.exit(0);
}

const mode = values.mode;
if (mode !== 'aot' && mode !== 'jit' && mode !== 'bytecode') throw new Error(`Unknown compile mode: ${mode}`);
const reports = values.explain ?? [];
if (reports.some((report) => !['summary', 'json', 'trim', 'guards', 'guards-json', 'allocations'].includes(report))) {
	throw new Error('Unknown compiler explanation report');
}
const trim = values.trim || reports.includes('trim');
if (mode !== 'aot' && (trim || reports.length)) throw new Error('Trim and explanation reports require AOT mode');
if (values.outdir !== undefined && values.outfile !== undefined) throw new Error('Choose either --outdir or --outfile');

const app = fileURLToPath(new URL('../', import.meta.url));
const tool = fileURLToPath(new URL('../../../scripts/bun-tool.mjs', import.meta.url));
const name = `woctl-${mode}${trim ? '-trim' : ''}${process.platform === 'win32' ? '.exe' : ''}`;
const output =
	values.outfile !== undefined
		? resolve(values.outfile)
		: values.outdir !== undefined
			? resolve(values.outdir, name)
			: join(app, 'dist/compiled', name);
const outdir = dirname(output);

const { createNativeCli } = await import('../src/native/full-cli');
const { commands } = createNativeCli(fileURLToPath(new URL('./unused-catalog.yaml', import.meta.url))).catalog();
const nativeRoots = JSON.stringify(commands.flatMap(({ name: root, aliases }) => [root, ...(aliases ?? [])]));

// Preserve the same runtime package boundary as the npm CLI (including WASM,
// worker and native addon resources). Do not claim a self-contained distribution.
const manifest = JSON.parse(await readFile(join(app, 'package.json'), 'utf8')) as {
	dependencies?: Record<string, string>;
	optionalDependencies?: Record<string, string>;
};
const externals = ['pg-native', ...Object.keys({ ...manifest.dependencies, ...manifest.optionalDependencies })].sort();

await mkdir(outdir, { recursive: true });
const staging = await mkdtemp(join(outdir, '.compile-'));
const candidate = join(staging, basename(output));
let signal: NodeJS.Signals | null = null;
try {
	const result = spawnSync(
		process.execPath,
		[
			tool,
			'compile',
			'--production',
			'--format=esm',
			'--keep-names',
			'--env=disable',
			// The trust marker must stay paired with disabled compile-time dotenv autoload.
			'--no-compile-autoload-dotenv',
			'--define',
			'__WOCTL_COMPILED_NO_DOTENV__=true',
			'--no-compile-autoload-bunfig',
			'--no-compile-autoload-tsconfig',
			'--no-compile-autoload-package-json',
			...(mode === 'aot' ? [] : ['--no-aot']),
			...(mode === 'bytecode' ? ['--bytecode'] : []),
			...(trim ? ['--trim'] : []),
			...reports.map((report) => (report === 'summary' ? '--explain' : `--explain=${report}`)),
			...externals.flatMap((dependency) => ['--external', dependency]),
			'--define',
			'__WOCTL_COMPILED__=true',
			'--define',
			`__WOCTL_NATIVE_ROOTS__=${nativeRoots}`,
			`--outfile=${candidate}`,
			'src/cli/main.ts',
			'src/native/nats-worker.ts',
		],
		{ cwd: app, stdio: 'inherit' },
	);
	if (result.error) throw result.error;
	if (result.status !== 0) {
		process.exitCode = result.status ?? 1;
		signal = result.signal;
	} else {
		await smokeCompiledCli(candidate);
		await rename(candidate, output);
		console.error(`Experimental executable: ${output} (${(await stat(output)).size} bytes)`);
	}
} finally {
	await rm(staging, { recursive: true, force: true });
}
if (signal) process.kill(process.pid, signal);
