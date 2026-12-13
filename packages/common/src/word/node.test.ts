import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { convertDocxToMarkdown, WordDocumentError } from './index';
import { convertLegacyWordToDocx } from './node';

const input = new Uint8Array([1, 2, 3]);
let fixture: string;
beforeEach(async () => {
	fixture = await mkdtemp(join(tmpdir(), 'word-fixture-'));
});
afterEach(async () => {
	vi.unstubAllEnvs();
	await rm(fixture, { recursive: true, force: true });
});

async function fake(body: string) {
	const executable = join(fixture, 'fake converter.cjs');
	await writeFile(
		executable,
		`#!${process.execPath}
const fs = require('node:fs');
const {join} = require('node:path');
const {fileURLToPath} = require('node:url');
const assert = require('node:assert/strict');
const root = fs.realpathSync(process.cwd());
fs.appendFileSync(${JSON.stringify(join(fixture, 'roots'))}, root + '\\n');
${body}`,
		{ mode: 0o700 },
	);
	return executable;
}

async function cleaned(count = 1) {
	const roots = (await readFile(join(fixture, 'roots'), 'utf8')).trim().split('\n');
	expect(new Set(roots).size).toBe(count);
	for (const root of roots) await expect(access(root)).rejects.toMatchObject({ code: 'ENOENT' });
}

describe.skipIf(process.platform === 'win32')('native legacy Word conversion', () => {
	it('uses private per-call paths, arguments and security settings under concurrency', async () => {
		vi.stubEnv('WOCTL_TEST_SECRET', 'do-not-forward');
		const executable = await fake(`
assert.equal(process.env.WOCTL_TEST_SECRET, undefined);
assert.equal(fs.realpathSync(process.env.HOME), root);
assert.equal(fs.realpathSync(process.env.TMPDIR), join(root, 'tmp'));
assert.equal(fs.statSync(root).mode & 0o777, 0o700);
const [profile, ...args] = process.argv.slice(2);
assert.ok(profile.startsWith('-env:UserInstallation=file://'));
assert.equal(fs.realpathSync(fileURLToPath(profile.slice(profile.indexOf('=file:') + 1))), join(root, 'profile'));
const xcu = fs.readFileSync('profile/user/registrymodifications.xcu', 'utf8');
for (const [key, value] of Object.entries({ DisableMacrosExecution: true, MacroSecurityLevel: 3, DisableActiveContent: true, BlockUntrustedRefererLinks: true, Link: 0, Field: false, Chart: false })) {
  assert.ok(xcu.includes('oor:name="' + key + '" oor:op="fuse"><value>' + value + '</value>'));
}
assert.ok(args.includes('--headless'));
assert.ok(args.includes('--infilter=MS Word 97'));
assert.deepEqual(args.slice(-5), ['--convert-to', 'docx:Office Open XML Text', '--outdir', 'output', 'input.doc']);
fs.copyFileSync('input.doc', 'output/input.docx');`);
		const results = await Promise.all([1, 2].map(() => convertLegacyWordToDocx(input, { executable })));
		expect(results).toEqual([input, input]);
		await cleaned(2);
	});

	it.each([
		[
			'nonzero exit',
			`process.stderr.write('sensitive'.repeat(65536)); process.exitCode = 9;`,
			/exit 9, diagnostics withheld\)$/,
		],
		['no output', '', /readable .docx/],
		['symlink', `fs.symlinkSync('../input.doc','output/input.docx');`, /readable .docx/],
		[
			'oversize',
			`fs.closeSync(fs.openSync('output/input.docx','w')); fs.truncateSync('output/input.docx',16777217);`,
			/16 MiB/,
		],
	] as const)('rejects %s and cleans up', async (_name, body, message) => {
		const error = await convertLegacyWordToDocx(input, { executable: await fake(body) }).catch((e) => e);
		expect(error).toBeInstanceOf(WordDocumentError);
		expect(error).toMatchObject({ kind: 'runtime' });
		expect(error.message).toMatch(message);
		await cleaned();
	});

	it('waits for the child on timeout', async () => {
		const executable = await fake('setInterval(() => {}, 10000);');
		const error = await convertLegacyWordToDocx(input, { executable, timeoutMs: 1000 }).catch((e) => e);
		expect(error).toBeInstanceOf(WordDocumentError);
		expect(error).toMatchObject({ kind: 'runtime' });
		expect(error.message).toMatch(/timed out/);
		await cleaned();
	});

	it('settles immediately with runtime kind when spawn fails with non-ENOENT error', async () => {
		const nonExecutable = join(fixture, 'not-executable');
		await writeFile(nonExecutable, 'not executable', { mode: 0o600 });
		const started = Date.now();
		const error = await convertLegacyWordToDocx(input, { executable: nonExecutable, timeoutMs: 10_000 }).catch(
			(e) => e,
		);
		expect(Date.now() - started).toBeLessThan(5_000);
		expect(error).toBeInstanceOf(WordDocumentError);
		expect(error).toMatchObject({ kind: 'runtime' });
		expect(error.message).toMatch(/exit unknown/);
	});

	it('kills a launcher descendant holding inherited pipes on abort', async () => {
		const executable = await fake(
			`require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 10000)'], {stdio:'inherit'}).unref();`,
		);
		const controller = new AbortController();
		const reason = new Error('Cancelled by caller');
		const result = expect(convertLegacyWordToDocx(input, { executable, signal: controller.signal })).rejects.toBe(
			reason,
		);
		try {
			await vi.waitFor(() => access(join(fixture, 'roots')));
		} finally {
			controller.abort(reason);
		}
		await result;
		await cleaned();
	});
});

it.skipIf(process.platform === 'win32')(
	'reports empty input, missing converter, oversized input and pre-abort distinctly',
	async () => {
		const executable = join(fixture, 'missing');
		const emptyErr = await convertLegacyWordToDocx(new Uint8Array(), { executable }).catch((e) => e);
		expect(emptyErr).toBeInstanceOf(WordDocumentError);
		expect(emptyErr).toMatchObject({ kind: 'input' });
		expect(emptyErr.message).toMatch(/empty/);

		const missingErr = await convertLegacyWordToDocx(input, { executable }).catch((e) => e);
		expect(missingErr).toBeInstanceOf(WordDocumentError);
		expect(missingErr).toMatchObject({ kind: 'input', message: 'Legacy .doc requires LibreOffice (soffice on PATH)' });

		const oversizeErr = await convertLegacyWordToDocx(new Uint8Array(16777217), { executable }).catch((e) => e);
		expect(oversizeErr).toBeInstanceOf(WordDocumentError);
		expect(oversizeErr).toMatchObject({ kind: 'input' });
		expect(oversizeErr.message).toMatch(/input limit/);

		const signal = AbortSignal.abort();
		await expect(convertLegacyWordToDocx(input, { executable, signal })).rejects.toBe(signal.reason);

		const cause = new Error('root');
		const custom = new WordDocumentError('msg', { cause, kind: 'runtime' });
		expect(custom.kind).toBe('runtime');
		expect(custom.cause).toBe(cause);
		expect(new WordDocumentError().kind).toBe('input');
	},
);

it.skipIf(process.platform !== 'win32')(
	'refuses a native Windows legacy conversion before starting the converter',
	async () => {
		await expect(convertLegacyWordToDocx(input)).rejects.toThrow('POSIX host');
	},
);

it.skipIf(process.platform === 'win32' || process.env.WOCTL_TEST_LIBREOFFICE !== '1')(
	'round trips a local Word 97 fixture through LibreOffice',
	async () => {
		const run = promisify(execFile);
		const env = {
			PATH: process.env.PATH,
			HOME: fixture,
			CFFIXED_USER_HOME: fixture,
			TMPDIR: fixture,
			XDG_CACHE_HOME: fixture,
			SAL_DISABLE_USERMIGRATION: '1',
		};
		await writeFile(join(fixture, 'sample.txt'), 'Local Word fixture\n');
		await run(
			'soffice',
			[
				`-env:UserInstallation=${pathToFileURL(join(fixture, 'profile')).href}`,
				'--headless',
				'--convert-to',
				'doc:MS Word 97',
				'--outdir',
				fixture,
				'sample.txt',
			],
			{ cwd: fixture, env },
		);
		const doc = await readFile(join(fixture, 'sample.doc'));
		expect(doc.subarray(0, 8).toString('hex')).toBe('d0cf11e0a1b11ae1');
		const result = await convertLegacyWordToDocx(doc);
		expect(convertDocxToMarkdown(result).markdown.trim()).toBe('Local Word fixture');
	},
	60_000,
);
