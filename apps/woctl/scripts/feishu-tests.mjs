#!/usr/bin/env node
/**
 * The Feishu fixture test set: every Feishu-related test file Git knows about (tracked or untracked, never
 * ignored, never deleted from the work tree), run with vitest by exact path. Paths come from Git rather than a
 * vitest glob because globs do not honour .gitignore and would pick up ignored local tests.
 *
 *   node apps/woctl/scripts/feishu-tests.mjs --list               print the file list
 *   node apps/woctl/scripts/feishu-tests.mjs [options]            run them
 *   node apps/woctl/scripts/feishu-tests.mjs --only <file> ...    run only listed files (repeatable)
 *
 * Only a fixed set of vitest options passes through (`-t`/`--testNamePattern`, `--reporter`, `--bail`,
 * `--maxWorkers`); a path, a glob or any other argument exits non-zero, so the set can never grow to files outside
 * the list. The file list is selected by one pattern below; making it configurable is left for later.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));

/** The service, client, runtime and host areas the Feishu work touches, plus the host tests it relies on. */
const pattern = new RegExp(
	'^(?:' +
		[
			'(?:packages/wener-client/src/feishu/(?:server|openapi|docs|resolve|mail|ws)|packages/wener-common/src/service/(?:feishu|runtime|cli|registry))/.*\\.test\\.ts',
			'apps/woctl/src/(?:builtin/feishu[^/]*|feishu-tests-script|commands/feishu[^/]*|native/feishu[^/]*|native/config(?:-ownership)?|native/byte-source|native/file-output|native/file-list|native/xlsx/workbook|service-dry-run|service-catalog-view|builtin/cli|openobserve-write\\.integration|catalog(?:\\.integration)?|command-visibility|web-bundle|builtin/local-discovery)\\.test\\.ts',
		].join('|') +
		')$',
	'u',
);

export function listFeishuTests(cwd = root) {
	const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
		cwd,
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024,
	}).split('\0');
	const selected = new Set(
		files.filter((file) => pattern.test(file) && !file.includes('ignored') && existsSync(path.join(cwd, file))),
	);
	return [...selected].sort();
}

const REPORTERS = new Set(['default', 'verbose', 'dot', 'basic', 'tap', 'tap-flat', 'junit', 'json', 'github-actions']);

export class FeishuTestUsageError extends Error {}

/**
 * Split the arguments into the run mode, the `--only` files and the vitest options that may pass through. Anything
 * not on the list (a path, a glob, an unknown flag) is refused rather than handed to vitest.
 */
export function parseFeishuTestArgs(args, files) {
	const listed = new Set(files);
	const only = [];
	const vitest = [];
	let list = false;
	let workers = '--maxWorkers=2';
	const value = (index, name) => {
		const next = args[index + 1];
		if (next === undefined || next.startsWith('-')) throw new FeishuTestUsageError(`${name} needs a value`);
		return next;
	};
	for (let index = 0; index < args.length; index++) {
		const arg = args[index];
		const [name, inline] =
			arg.startsWith('--') && arg.includes('=')
				? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)]
				: [arg, undefined];
		if (name === '--list' && inline === undefined) list = true;
		else if (name === '--only') {
			const file = inline ?? value(index++, '--only');
			if (!listed.has(file))
				throw new FeishuTestUsageError(`--only takes a file from the Feishu test list (see --list): ${file}`);
			only.push(file);
		} else if (name === '-t' || name === '--testNamePattern') {
			const pattern = inline ?? value(index++, name);
			// Passed as one `--testNamePattern=…` token so the value can never become a separate `--` or a filter.
			if (!pattern || pattern.startsWith('-'))
				throw new FeishuTestUsageError(`${name} needs a pattern that does not start with -`);
			vitest.push(`--testNamePattern=${pattern}`);
		} else if (name === '--reporter') {
			const reporter = inline ?? value(index++, name);
			if (!REPORTERS.has(reporter))
				throw new FeishuTestUsageError(`--reporter must be one of ${[...REPORTERS].join(', ')}`);
			vitest.push(`--reporter=${reporter}`);
		} else if (name === '--bail' && (inline === undefined || /^[1-9]\d{0,3}$/u.test(inline))) {
			vitest.push(inline === undefined ? '--bail=1' : `--bail=${inline}`);
		} else if (name === '--maxWorkers' && inline !== undefined && /^(?:[1-9]\d{0,2}|[1-9]\d?%|100%)$/u.test(inline)) {
			workers = `--maxWorkers=${inline}`;
		} else throw new FeishuTestUsageError(`Unsupported argument: ${arg}; files come only from the Feishu test list`);
	}
	if (list && vitest.length) throw new FeishuTestUsageError('--list takes no vitest options');
	const selected = only.length ? [...new Set(only)] : files;
	if (!selected.length)
		throw new FeishuTestUsageError('The Feishu test list is empty; refusing to run vitest without files');
	const options = [workers, ...vitest];
	// Every option is a single `--name=value` token; a bare `--` or a positional before the files would widen the run.
	if (options.some((option) => !/^--[A-Za-z]+=./u.test(option)))
		throw new FeishuTestUsageError('Internal error: refusing to pass a non-inline vitest option');
	return { list, files: selected, vitest: options };
}

function main(args) {
	let parsed;
	try {
		parsed = parseFeishuTestArgs(args, listFeishuTests());
	} catch (error) {
		if (!(error instanceof FeishuTestUsageError)) throw error;
		process.stderr.write(`feishu-tests: ${error.message}\n`);
		return 2;
	}
	if (parsed.list) {
		process.stdout.write(`${parsed.files.join('\n')}\n`);
		return 0;
	}
	// The files are positional filters and only ever list entries. Never put `--` before them: vitest then drops the
	// filters and runs every test it can find, ignored ones included.
	const vitest = ['node_modules/vitest/vitest.mjs', 'run', ...parsed.vitest, ...parsed.files];
	return spawnSync(process.execPath, vitest, { cwd: root, stdio: 'inherit' }).status ?? 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
	process.exitCode = main(process.argv.slice(2));
