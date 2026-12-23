import { CliConfigError, createMemoryCliConfigStore } from 'common/context';
import { describe, expect, it, vi } from 'vitest';
import { VERSION } from './core';
import { createCli } from './createCli';
import { createWebCli } from './web';

function output() {
	const stdout: string[] = [];
	const stderr: string[] = [];
	return {
		stdout,
		stderr,
		io: {
			signal: new AbortController().signal,
			stdout: (text: string) => stdout.push(text),
			stderr: (text: string) => stderr.push(text),
		},
	};
}

function emptyStore() {
	return createMemoryCliConfigStore({});
}

describe('basic diagnostics', () => {
	it('prints stable offline info for an empty configuration', async () => {
		const cli = createWebCli({ config: emptyStore(), info: { runtime: 'test' } });
		const { io, stdout, stderr } = output();
		const result = await cli.execute(['info', '--json'], io);
		const value = JSON.parse(stdout.pop() ?? '');
		expect(result.exitCode).toBe(0);
		expect(value).toMatchObject({
			runtime: 'test',
			version: VERSION,
			isAgent: false,
			agent: null,
			agentInfo: null,
			context: 'local',
			services: { configured: 0, enabled: 0, disabled: 0, unsupported: 0 },
			ai: { providers: 0, models: 0, prompts: 0 },
			error: null,
		});
		expect(value).not.toHaveProperty('baseUrl');
		expect(stderr).toEqual([]);
	});
	it('uses the effective host environment for both agent diagnostics and standard output defaults', async () => {
		const piSession = '01abcdef-2345-4789-8abc-0123456789ab';
		const codexThread = '01abcdef-9999-4789-8abc-0123456789ab';
		const getEnv = vi.fn(() => { throw new Error('Agent detection must not query the credential environment'); });
		const cli = createWebCli({
			config: emptyStore(),
			env: { AI_AGENT: 'pi', PI_SESSION_ID: piSession, PI_SESSION_FILE: '/private/fixture.jsonl', API_TOKEN: 'fixture-token' },
			getEnv,
		});
		const agent = output();
		await cli.executeLine('info', agent.io);
		const compact = agent.stdout.join('');
		expect(compact.trim().split('\n')).toHaveLength(1);
		expect(JSON.parse(compact)).toMatchObject({ isAgent: true, agent: 'pi', agentInfo: { name: 'pi', sessionId: piSession } });
		expect(compact).not.toMatch(/private\/fixture|fixture-token/u);

		const table = output();
		await cli.executeLine('info --output table', { ...table.io, columns: 120 });
		expect(table.stdout.join('')).toContain('Agent:');
		expect(table.stdout.join('')).toMatch(/Session ID\s+01abcdef/u);

		const thread = output();
		await cli.executeLine('info --json', { ...thread.io, env: { CODEX_THREAD_ID: codexThread, PI_SESSION_ID: piSession } });
		expect(JSON.parse(thread.stdout.join('')).agentInfo).toEqual({ name: 'codex', threadId: codexThread });

		const human = output();
		await cli.executeLine('info', { ...human.io, env: {} });
		expect(human.stdout.join('')).not.toContain('Agent:');
		expect(human.stdout.join('')).toContain('System:');
		expect(getEnv).not.toHaveBeenCalled();
	});
	it('respects an explicit embedding host or execution presentation preference in an agent', async () => {
		const cli = createWebCli({ config: emptyStore(), env: { CLAUDECODE: '1' }, outputDefaults: { format: 'table' } });
		const host = output();
		await cli.executeLine('info', host.io);
		expect(host.stdout.join('')).toContain('Agent:');
		expect(host.stdout.join('')).toMatch(/Name\s+claude/u);
		const execution = output();
		await cli.executeLine('info', { ...execution.io, outputDefaults: { format: 'json' } });
		expect(JSON.parse(execution.stdout.join('')).agentInfo).toEqual({ name: 'claude' });
	});
	it('reports effective terminal graphics, color and hyperlink capabilities without a probe', async () => {
		const cli = createWebCli({
			config: emptyStore(),
			env: { TERM_PROGRAM: 'ghostty', ZELLIJ: '1', COLORTERM: 'truecolor' },
			term: { kind: 'tty', stdoutIsTTY: true },
		});
		const { io, stdout } = output();
		await cli.executeLine('info --json', io);
		expect(JSON.parse(stdout.pop()!).terminal).toMatchObject({
			color: true,
			trueColor: true,
			images: null,
			hyperlinks: false,
			multiplexer: 'zellij',
		});
	});
	it('falls back to term.name for terminal.term when env.TERM is unset', async () => {
		const cli = createWebCli({
			config: emptyStore(),
			term: { kind: 'tty', stdoutIsTTY: true, name: 'xterm-kitty' },
		});
		const first = output();
		await cli.executeLine('info --json', first.io);
		expect(JSON.parse(first.stdout.pop()!).terminal.term).toBe('xterm-kitty');
		const overridden = output();
		await cli.executeLine('info --json', { ...overridden.io, env: { TERM: 'xterm-256color' } });
		expect(JSON.parse(overridden.stdout.pop()!).terminal.term).toBe('xterm-256color');
	});
	it('applies the same host color policy to data output', async () => {
		const config = createMemoryCliConfigStore({ services: [{ name: 'system', type: 'system' }] });
		const tty = { kind: 'tty' as const, stdoutIsTTY: true };
		const colored = output();
		await createWebCli({ config, term: tty, env: { TERM: 'xterm-256color' } }).executeLine(
			'system echo example --output table',
			colored.io,
		);
		expect(colored.stdout.join('')).toContain('\x1b[');
		const plain = output();
		await createWebCli({ config, term: tty, env: { NO_COLOR: '' } }).executeLine(
			'system echo example --output table',
			plain.io,
		);
		expect(plain.stdout.join('')).not.toContain('\x1b');
	});

	it('checks enabled, disabled and unsupported services plus invalid defaults without side effects', async () => {
		const fetch = vi.fn<typeof globalThis.fetch>();
		const getEnv = vi.fn(() => {
			throw new Error('diagnostics must not resolve secrets');
		});
		const readText = vi.fn(async () => {
			throw new Error('diagnostics must not read files');
		});
		const config = createMemoryCliConfigStore({
			services: [
				{ name: 'system', type: 'system' },
				{ name: 'future', type: 'future' },
				{ name: 'off', type: 'system', disabled: true },
			],
			defaults: { system: 'future', missing: 'absent' },
		});
		const cli = createWebCli({ config, fetch, getEnv, readText });
		const { io, stdout } = output();
		const result = await cli.executeLine('context check --json', io);
		const value = JSON.parse(stdout.pop() ?? '');
		expect(result.exitCode).toBe(1);
		expect(value.services).toEqual(
			expect.arrayContaining([
				{ name: 'system', provider: 'system', status: 'enabled' },
				{ name: 'future', provider: 'future', status: 'unsupported' },
				{ name: 'off', provider: 'system', status: 'disabled' },
			]),
		);
		expect(value.issues).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ code: 'default-provider-mismatch', severity: 'error', service: 'future' }),
				expect.objectContaining({ code: 'missing-default', severity: 'error', service: 'absent' }),
			]),
		);
		expect(fetch).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
		expect(readText).not.toHaveBeenCalled();
		const verify = await cli.executeLine('service verify --json', io);
		expect(verify.exitCode).toBe(1);
		const checked = JSON.parse(stdout.pop() ?? '');
		expect(checked.services).toHaveLength(3);
		const alias = await cli.executeLine('service check --json', io);
		expect(alias.exitCode).toBe(1);
		expect(JSON.parse(stdout.pop() ?? '')).toEqual(checked);
	});

	it('returns success for non-strict unsupported warnings and failure in strict mode', async () => {
		const cli = createWebCli({
			config: createMemoryCliConfigStore({ services: [{ name: 'future', type: 'future' }] }),
		});
		const { io, stdout } = output();
		const relaxed = await cli.executeLine('ctx check --json', io);
		expect(relaxed.exitCode).toBe(0);
		expect(JSON.parse(stdout.pop() ?? '')).toMatchObject({ ok: true, issues: [{ code: 'unsupported-provider' }] });
		const strict = await cli.executeLine('context check --strict --json', io);
		expect(strict.exitCode).toBe(1);
		expect(JSON.parse(stdout.pop() ?? '')).toMatchObject({ ok: false, issues: [{ severity: 'warning' }] });
	});

	it('uses flag over verbose and env log levels, writing diagnostics only to stderr', async () => {
		const cli = createWebCli({ config: emptyStore(), env: { WOCLI_LOG_LEVEL: 'error' } });
		const first = output();
		await cli.executeLine('--help', first.io);
		expect(first.stdout.join('\n')).toContain('info');
		expect(first.stderr).toEqual([]);
		const verbose = output();
		await cli.executeLine('--verbose --help', verbose.io);
		expect(verbose.stderr.join('\n')).toMatch(/\[info\]|\[debug\]/u);
		const quiet = output();
		await cli.executeLine('--log-level error --help', quiet.io);
		expect(quiet.stderr).toEqual([]);
		await expect(cli.executeLine('--log-level nope --help', quiet.io)).rejects.toThrow('Invalid --log-level');
		const version = output();
		await cli.executeLine('-v', version.io);
		expect(version.stdout.join('')).toContain(VERSION);
	});

	it('keeps info available in sanitized configuration recovery mode', async () => {
		const config = {
			load: vi.fn(async () => {
				throw new CliConfigError('Invalid YAML: apiKey: fixture-secret\nforged: true');
			}),
			save: vi.fn(),
		};
		const cli = createCli({
			config,
			info: { runtime: 'node', node: 'fixture-node', platform: 'fixture-platform', configPath: '/tmp/woctl.yaml' },
		});
		const { io, stdout, stderr } = output();
		const result = await cli.executeLine('info --json', io);
		const value = JSON.parse(stdout.pop() ?? '');
		expect(result.exitCode).toBe(0);
		expect(value).toMatchObject({ runtime: 'node', node: 'fixture-node', configPath: '/tmp/woctl.yaml' });
		expect(value.error).toBe('Configuration unavailable');
		expect(stdout.join('\n')).not.toContain('fixture-secret');
		expect(stderr).toEqual([]);
		const verbose = output();
		await cli.executeLine('info --verbose --json', verbose.io);
		expect(verbose.stderr.join('\n')).not.toContain('fixture-secret');
		expect(verbose.stderr.join('\n')).toContain('context=<unavailable>');
		await expect(cli.executeLine('service verify --json', io)).rejects.toBeInstanceOf(CliConfigError);
	});

	it('renders info in readable sections while keeping structured field projections', async () => {
		const cli = createWebCli({ config: emptyStore() });
		const plain = output();
		await cli.executeLine('info', plain.io);
		const text = plain.stdout.join('\n');
		for (const section of ['System:', 'Config:', 'Services:', 'Terminal:']) expect(text).toContain(section);
		expect(text).not.toContain('SECTION');
		expect(text).not.toContain('rows');
		expect(text).not.toContain('null');
		const projected = output();
		await cli.executeLine('info --json --format context,services.configured', projected.io);
		expect(JSON.parse(projected.stdout.join(''))).toMatchObject({ context: 'local', 'services.configured': 0 });
	});

	it('reports prototype-named missing defaults without treating inherited properties as services', async () => {
		const cli = createWebCli({
			config: createMemoryCliConfigStore({ defaults: { constructor: 'constructor', toString: 'toString' } }),
		});
		const { io, stdout } = output();
		const result = await cli.executeLine('context check --json', io);
		const value = JSON.parse(stdout.pop() ?? '');
		expect(result.exitCode).toBe(1);
		expect(value.issues).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ code: 'missing-default', service: 'constructor' }),
				expect.objectContaining({ code: 'missing-default', service: 'toString' }),
			]),
		);
	});
});
