import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APP_VERSION } from '../src/const';

/** Verify the local command subset independently of the checkout's cwd, config and runtime packages. */
export async function smokeCompiledCli(executable: string) {
	const directory = await mkdtemp(join(await realpath(tmpdir()), 'woctl-compiled-smoke-'));
	try {
		const home = join(directory, 'home');
		const trustedDir = join(home, '.wode');
		const emptyPath = join(directory, 'empty-path');
		await Promise.all([mkdir(home, { mode: 0o700 }), mkdir(emptyPath)]);
		await mkdir(trustedDir, { mode: 0o700 });
		const config = join(directory, 'fixture.yaml');
		await writeFile(
			config,
			'services:\n  - name: scratch\n    type: sqlite\n    options: { filename: ":memory:", timeoutMs: 5000 }\nprompts:\n  greet:\n    template: Hello {{name}}\n',
		);
		await writeFile(
			join(trustedDir, 'woctl.yaml'),
			'services:\n  - name: smoke-vault\n    type: vault\n    baseUrl: https://vault.example.test\n    options:\n      auth:\n        method: token\n        token: "${env.WOCTL_SMOKE_MISSING_TOKEN}"\n',
			{ mode: 0o600 },
		);
		// A project preload or dotenv file must never run or populate process.env as a side effect of invoking the binary.
		await writeFile(join(directory, 'bunfig.toml'), 'preload = ["./missing-preload.ts"]\n');
		await writeFile(
			join(directory, '.env'),
			'WOCTL_CONFIG=/nonexistent/from-dotenv.txt\nWOCTL_CONTEXT=from-dotenv\nWOCTL_SMOKE_MISSING_TOKEN=from-dotenv\n',
		);
		await writeFile(join(directory, 'explicit.env'), 'WOCTL_SMOKE_MISSING_TOKEN=from-explicit-env\n');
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
		function run(
			args: string[],
			expectedStatus = 0,
			options: { input?: string; withBun?: boolean; withConfig?: boolean; extraEnv?: Record<string, string> } = {},
		) {
			const cliArgs = options.withConfig === false ? args : ['--config', config, ...args];
			const result = spawnSync(executable, cliArgs, {
				cwd: directory,
				env: {
					...env,
					...(options.withBun ? { PATH: process.env.PATH } : {}),
					...options.extraEnv,
				},
				input: options.input,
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
		const secretHelp = run(['secret', '--help']).stdout;
		for (const command of ['get', 'set', 'delete', 'list']) assert.match(secretHelp, new RegExp(`^\\s+${command}\\s`, 'mu'));
		assert.doesNotMatch(secretHelp, /^\s+create\s/mu);
		assert.match(run(['secret', 'list', '--help']).stdout, /Usage: woctl secret list/u);
		const setHelp = run(['secret', 'set', '--help']).stdout;
		assert.match(setHelp, /woctl secret set <NAME> \[VALUE\]/u);
		assert.match(setHelp, /--input/u);
		const getHelp = run(['secret', 'get', '--help']).stdout;
		assert.match(getHelp, /--stdout/u);
		assert.match(getHelp, /--mask/u);
		// These invocations must stop before touching a platform credential store.
		for (const [command, args, message] of [
			['get', ['--reveal'], 'Local secret --reveal requires a terminal; use --mask, --stdout, or --secret-out FILE'],
			['get', ['--stdout', '--reveal'], 'Choose one of --mask, --reveal, --stdout, or --secret-out FILE'],
			['get', ['--mask', '--reveal'], 'Choose one of --mask, --reveal, --stdout, or --secret-out FILE'],
			['get', ['--mask', '--secret-out', 'unused'], 'Choose one of --mask, --reveal, --stdout, or --secret-out FILE'],
			['get', ['--mask', '--json'], 'Local secret output does not support presentation flags'],
			['get', ['--stdout', '--json'], 'Local secret output does not support presentation flags'],
			['set', [], 'Expected a positional VALUE, --input @file or --input -'],
			['set', ['synthetic positional value', '--input', '-'], 'Choose either a positional VALUE or --input, not both'],
			['set', ['synthetic positional value', '--yes=false'], 'Local secret set declined (--yes=false)'],
			['set', ['--synthetic-option-shaped-value'], 'Invalid or unknown option; run the command with --help'],
			['delete', [], 'Local secret delete requires --yes'],
		] as const) {
			const result = run(['secret', command, 'WOCTL_SMOKE_FIXTURE', ...args], 2);
			assert.equal(result.stdout, '');
			assert.equal(result.stderr.trim(), `woctl: ${message}`);
		}
		assert.equal(run(['prompt', 'render', 'greet', '--var', 'name=World']).stdout.trim(), 'Hello World');
		assert.equal(
			run(['render', '-', '--input', 'markdown', '--format', 'md'], 0, { input: '# Local fixture\n' }).stdout,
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
			{ withBun: true },
		);
		assert.deepEqual(JSON.parse(sql.stdout).rows, [{ value: 42, wide: '9007199254740993', bytes: [0, 1] }]);
		const missingRuntime = run(['sql', 'query', 'SELECT 1', '--service', 'scratch', '--json'], 1);
		assert.equal(missingRuntime.stdout, '');
		assert.equal(missingRuntime.stderr.trim(), 'woctl: SQL operation failed');
		// Untrusted runtime settings must fail closed before opening Vault or touching the network.
		const insecureTls = run(['vault', 'whoami', '--service', 'smoke-vault'], 1, {
			withConfig: false,
			extraEnv: { NODE_TLS_REJECT_UNAUTHORIZED: '0' },
		});
		assert.equal(insecureTls.stderr.trim(), 'woctl: Vault connection not authorized');
		const bunEnvFile = run(['vault', 'whoami', '--service', 'smoke-vault'], 1, {
			withConfig: false,
			extraEnv: { BUN_OPTIONS: '--env-file=explicit.env' },
		});
		assert.equal(bunEnvFile.stderr.trim(), 'woctl: Vault connection not authorized');
		if (process.getuid) {
			// Normal compiled runs are trusted (no cwd .env autoload), so Vault authorizes and fails offline on the missing token.
			const missingToken = run(['vault', 'whoami', '--service', 'smoke-vault'], 1, { withConfig: false });
			assert.equal(missingToken.stderr.trim(), 'woctl: Vault: auth');
		}
		console.error(
			'Compiled CLI smoke passed (version, help, usage error, local secret guards, prompt, Markdown stdin, SQLite with/missing Bun, trusted credential runtime)',
		);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
}
