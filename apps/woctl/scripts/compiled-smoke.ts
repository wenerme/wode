import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APP_VERSION } from '../src/const';

/** Verify the local command subset independently of the checkout's cwd, config and runtime packages. */
export async function smokeCompiledCli(executable: string) {
	const directory = await mkdtemp(join(tmpdir(), 'woctl-compiled-smoke-'));
	try {
		const home = join(directory, 'home');
		const emptyPath = join(directory, 'empty-path');
		await Promise.all([mkdir(home), mkdir(emptyPath)]);
		const config = join(directory, 'fixture.yaml');
		await writeFile(
			config,
			'services:\n  - name: scratch\n    type: sqlite\n    options: { filename: ":memory:", timeoutMs: 5000 }\nprompts:\n  greet:\n    template: Hello {{name}}\n',
		);
		// A project preload must never run as a side effect of invoking the binary.
		await writeFile(join(directory, 'bunfig.toml'), 'preload = ["./missing-preload.ts"]\n');
		const env = {
			HOME: home,
			USERPROFILE: home,
			TMPDIR: directory,
			TEMP: directory,
			TMP: directory,
			...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}),
			PATH: emptyPath,
			NO_COLOR: '1',
		};
		function run(args: string[], expectedStatus = 0, input?: string, withBun = false) {
			const result = spawnSync(executable, ['--config', config, ...args], {
				cwd: directory,
				env: withBun ? { ...env, PATH: process.env.PATH } : env,
				input,
				encoding: 'utf8',
				timeout: 20_000,
				maxBuffer: 4 * 1024 * 1024,
			});
			if (result.error) throw result.error;
			assert.equal(result.status, expectedStatus, `${args[0]}: ${result.stderr}`);
			return result;
		}
		assert.equal(run(['--version']).stdout.trim(), APP_VERSION);
		assert.match(run(['--help']).stdout, /Usage: woctl/);
		assert.match(run(['__woctl_compiled_smoke_unknown__'], 2).stderr, /Unknown command/);
		assert.equal(run(['prompt', 'render', 'greet', '--var', 'name=World']).stdout.trim(), 'Hello World');
		assert.equal(
			run(['render', '-', '--input', 'markdown', '--format', 'md'], 0, '# Local fixture\n').stdout,
			'# Local fixture\n',
		);
		const sql = run(
			[
				'sql',
				'query',
				"SELECT ? AS value, CAST(9007199254740993 AS INTEGER) AS wide, X'0001' AS bytes",
				'--params',
				'[42]',
				'--service',
				'scratch',
				'--json',
			],
			0,
			undefined,
			true,
		);
		assert.deepEqual(JSON.parse(sql.stdout).rows, [{ value: 42, wide: '9007199254740993', bytes: [0, 1] }]);
		const missingRuntime = run(['sql', 'query', 'SELECT 1', '--service', 'scratch', '--json'], 1);
		assert.equal(missingRuntime.stdout, '');
		assert.equal(missingRuntime.stderr.trim(), 'woctl: SQL operation failed');
		console.error(
			'Compiled CLI smoke passed (version, help, usage error, prompt, Markdown stdin, SQLite with/missing Bun)',
		);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
}
