import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SecretOperationUnsupportedError } from '@wener/common/secret';
import { expect, it, vi } from 'vitest';
import { type CliHost, createCli } from '../createCli';
import { createNativeCli } from '../native/full-cli';
import { createNativeLocalSecretOutput } from '../native/secret-output';
import { openNativeByteSource } from '../native/byte-source';
import { createNativeSecretService } from '../native/secrets';
import type { LocalSecretOutputHost } from '../secret-output';
import { createSecretCommand } from './secret';

vi.mock('../native/secrets', () => ({ createNativeSecretService: vi.fn() }));

const name = 'FIXTURE_ONLY';
const value = '\uFEFFsynthetic-value\u009B\u2066\n';
const signal = new AbortController().signal;
const bytes = new TextEncoder().encode(value);

function fixture(output?: LocalSecretOutputHost, runtime?: CliHost['runtime']) {
	const config = { load: vi.fn(async () => { throw new Error('Unexpected configuration load'); }), save: vi.fn() };
	const readBytes = vi.fn(async () => bytes);
	const list = vi.fn(async (): Promise<string[]> => [name]);
	const store = { get: vi.fn(async (): Promise<string | null> => value), list, set: vi.fn(async () => {}), delete: vi.fn(async () => true) };
	const outputHost = { allowSecretStdin: ({ term }: { term?: { stdinIsTTY?: boolean } }) => term?.stdinIsTTY !== true, ...output };
	const cli = createCli({
		config,
		commands: [createSecretCommand(store, outputHost)],
		readBytes,
		openBytes: (path, options) => openNativeByteSource(path.slice(1), options.signal, options.noFollow ? { noFollow: true } : {}),
		runtime,
	});
	const stdout = vi.fn<(text: string) => void>();
	const stderr = vi.fn<(text: string) => void>();
	const io = { signal, stdout, stderr };
	return { cli, io, config, readBytes, list, store, stdout, stderr, run: (...args: string[]) => cli.execute(['secret', ...args], io) };
}

it('lists only valid, distinct local names; help and static metadata do not query the store', async () => {
	const f = fixture();
	f.list.mockResolvedValueOnce(['Z', 'A', 'A', 'BAD NAME', 'BAD\n', 'ESC\u001b', 'x'.repeat(129)]).mockResolvedValueOnce([]);
	await f.run('--help');
	expect(f.stdout.mock.lastCall![0]).toMatch(/^\s+list\s/mu);
	await f.run('list', '--help');
	expect(f.stdout.mock.lastCall![0]).toMatch(/Usage: woctl secret list/u);
	const definition = f.cli.catalog().commands.find((command) => command.name === 'secret')?.commands?.find((command) => command.name === 'list');
	expect(definition?.name).toBe('list');
	expect(definition?.availability?.hostCapability).toBeUndefined();
	expect(f.list).not.toHaveBeenCalled();
	await f.run('list', '--json');
	expect(JSON.parse(f.stdout.mock.lastCall![0])).toEqual([{ name: 'A' }, { name: 'Z' }]);
	expect(f.list).toHaveBeenCalledExactlyOnceWith({ signal });
	await f.run('list', '--json');
	expect(JSON.parse(f.stdout.mock.lastCall![0])).toEqual([]);
	const longName = 'NAME_'.padEnd(128, 'X');
	f.list.mockResolvedValueOnce([longName, 'B']).mockResolvedValueOnce([]);
	await f.cli.execute(['secret', 'list'], { ...f.io, columns: 30 });
	expect(f.stdout.mock.lastCall![0]).toBe(`B\n${longName}`);
	f.stdout.mockClear();
	await f.run('list');
	expect(f.stdout).not.toHaveBeenCalled();
	expect(f.store.get).not.toHaveBeenCalled();
	expect(f.store.set).not.toHaveBeenCalled();
	expect(f.store.delete).not.toHaveBeenCalled();
	expect(f.config.load).not.toHaveBeenCalled();
});

it('reports unsupported enumeration without a fake empty list, refuses remote runtime, and sanitizes errors', async () => {
	const unsupported = fixture();
	await unsupported.run('--help');
	expect(unsupported.stdout.mock.lastCall![0]).toMatch(/^\s+list\s/mu);
	expect(unsupported.list).not.toHaveBeenCalled();
	unsupported.stdout.mockClear();
	unsupported.list.mockRejectedValueOnce(new SecretOperationUnsupportedError('list'));
	await expect(unsupported.run('list', '--json')).rejects.toBeInstanceOf(SecretOperationUnsupportedError);
	expect(unsupported.stdout).not.toHaveBeenCalled();
	expect(unsupported.config.load).not.toHaveBeenCalled();
	expect(unsupported.store.get).not.toHaveBeenCalled();
	const runtime = { call: vi.fn(), getSchema: vi.fn() };
	const remote = fixture(undefined, runtime);
	await expect(remote.run('list')).rejects.toThrow(/Local secret list is unavailable/u);
	expect(remote.list).not.toHaveBeenCalled();
	expect(runtime.getSchema).not.toHaveBeenCalled();
	expect(runtime.call).not.toHaveBeenCalled();
	const f = fixture();
	f.list.mockRejectedValueOnce(new Error(value));
	await expect(f.run('list', '--json')).rejects.toThrow(/^Local secret list failed$/u);
	const controller = new AbortController();
	const reason = new Error('fixture cancelled');
	f.list.mockImplementationOnce(async () => { controller.abort(reason); return [name]; });
	await expect(f.cli.execute(['secret', 'list'], { ...f.io, signal: controller.signal })).rejects.toBe(reason);
	expect(f.stdout).not.toHaveBeenCalled();
});

it('sets without confirmation and deletes only with confirmation, without pre-reads or secret values in summaries', async () => {
	const f = fixture();
	await expect(f.run('set', name, '--input', '-', '--no-yes')).rejects.toThrow(/set declined/u);
	await expect(f.run('set', name, '--input', 'literal')).rejects.toThrow(/Expected a positional VALUE, --input/u);
	await expect(f.run('set', name, '--input', '-', '--format', 'missing')).rejects.toThrow(/Invalid local secret summary/u);
	expect(f.readBytes).not.toHaveBeenCalled();
	await expect(f.cli.execute(['secret', 'set', name, '--input', '-'], { ...f.io, term: { stdinIsTTY: true } }))
		.rejects.toThrow(/stdin is unavailable or is connected to a terminal/u);
	expect(f.readBytes).not.toHaveBeenCalled();
	f.readBytes.mockResolvedValueOnce(new Uint8Array()).mockResolvedValueOnce(new Uint8Array([0xff]));
	await expect(f.run('set', name, '--input', '-')).rejects.toThrow(/must not be empty/u);
	await expect(f.run('set', name, '--input', '-')).rejects.toThrow(/UTF-8/u);
	expect(f.store.set).not.toHaveBeenCalled();
	await f.run('set', name, '--input', '-', '--json');
	expect(f.store.set).toHaveBeenCalledExactlyOnceWith(name, value, { signal });
	expect(JSON.parse(f.stdout.mock.lastCall![0])).toEqual({ name, saved: true });

	await expect(f.run('delete', name)).rejects.toThrow('requires --yes');
	await expect(f.run('delete', name, '--yes', '--format', 'missing')).rejects.toThrow(/Invalid local secret summary/u);
	expect(f.store.delete).not.toHaveBeenCalled();
	f.store.delete.mockResolvedValueOnce(false);
	await f.run('delete', name, '--yes', '--json');
	expect(f.store.delete).toHaveBeenCalledExactlyOnceWith(name, { signal });
	expect(JSON.parse(f.stdout.mock.lastCall![0])).toEqual({ name, deleted: false });
	expect(f.store.get).not.toHaveBeenCalled();
	expect(f.config.load).not.toHaveBeenCalled();
});

it('passes a positional value unchanged and accepts the old optional --yes', async () => {
	const f = fixture();
	const literal = `@literal ${value}`;
	const dashLiteral = '--input=not-an-option';
	await f.run('set', name, literal, '--json');
	await f.run('set', name, '--json', '--', dashLiteral);
	await f.run('set', name, literal, '--json', '--yes');
	expect(f.store.set.mock.calls).toEqual([[name, literal, { signal }], [name, dashLiteral, { signal }], [name, literal, { signal }]]);
	expect(f.stdout.mock.calls.map(([output]) => JSON.parse(output))).toEqual(Array(3).fill({ name, saved: true }));
	expect(f.stderr).not.toHaveBeenCalled();
	expect(f.readBytes).not.toHaveBeenCalled();
	expect(f.config.load).not.toHaveBeenCalled();
});

it('rejects explicit refusal, conflicting inputs and invalid positional values before I/O', async () => {
	const f = fixture();
	await expect(f.run('set', name, value, '--yes=false')).rejects.toThrow(/set declined/u);
	await expect(f.run('set', name, value, '--input', '-')).rejects.toThrow(/not both/u);
	await expect(f.run('set', name)).rejects.toThrow(/Expected a positional VALUE/u);
	await expect(f.run('set', name, value, 'extra')).rejects.toThrow(/Invalid command arguments/u);
	await expect(f.run('set', name, '')).rejects.toThrow(/must not be empty/u);
	await expect(f.run('set', name, '\uD800')).rejects.toThrow(/must be UTF-8/u);
	await expect(f.run('set', name, 'é'.repeat(8193))).rejects.toThrow(/at most 16 KiB/u);
	expect(f.store.set).not.toHaveBeenCalled();
	expect(f.readBytes).not.toHaveBeenCalled();
	expect(f.stdout).not.toHaveBeenCalled();
});

it('does not repeat a possible dash-shaped value in option or output-format errors', async () => {
	const f = fixture();
	const marker = 'private-fixture-value';
	const cases = [
		{ flags: [`--${marker}`], message: /^Invalid or unknown option/u },
		{ flags: [`--log-level=${marker}`], message: /^Invalid --log-level/u },
		{ flags: [`--format=${marker}`, '--input', '-'], message: /^Invalid local secret summary fields/u },
	];
	for (const { flags, message } of cases) {
		const error = await f.run('set', name, ...flags).catch((error: unknown) => error);
		expect(error).toMatchObject({ message: expect.stringMatching(message) });
		expect((error as Error).message).not.toContain(marker);
	}
	expect(f.store.set).not.toHaveBeenCalled();
	expect(f.readBytes).not.toHaveBeenCalled();
	expect(f.stdout).not.toHaveBeenCalled();
	expect(f.stderr).not.toHaveBeenCalled();
});

it.skipIf(!process.getuid)('gets exact UTF-8 in a new 0600 file and rejects unsafe output before lookup', async () => {
	const root = await mkdtemp(join(await realpath(tmpdir()), 'woctl-secret-output-'));
	try {
		const f = fixture(createNativeLocalSecretOutput());
		const path = join(root, 'secret.txt');
		for (const flags of [[], ['--secret-out', '-'], ['--secret-out', path, '--json'], ['--secret-out', path, '--reveal'], ['--secret-out', path, '--stdout']])
			await expect(f.run('get', name, ...flags)).rejects.toThrow();
		expect(f.store.get).not.toHaveBeenCalled();
		f.store.get.mockResolvedValueOnce(null);
		await expect(f.run('get', name, '--secret-out', path)).rejects.toThrow('Local secret not found');
		await expect(stat(path)).rejects.toMatchObject({ code: 'ENOENT' });
		await f.run('get', name, '--secret-out', path);
		expect(await readFile(path)).toEqual(Buffer.from(bytes));
		expect((await stat(path)).mode & 0o777).toBe(0o600);
		await expect(f.run('get', name, '--secret-out', path)).rejects.toThrow('Local secret output unavailable');
		await expect(f.run('set', name, '--input', '@/dev/null')).rejects.toThrow(/regular, unchanged UTF-8/u);
		expect(f.store.get).toHaveBeenCalledTimes(2);
		expect(f.stdout).not.toHaveBeenCalled();
		expect(f.stderr).not.toHaveBeenCalled();
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

it('reveals unquoted terminal text and escapes line breaks, terminal controls and invisible format characters', async () => {
	const writes: Uint8Array[] = [];
	const write = vi.fn(async (content: Uint8Array) => { writes.push(content); });
	const output = {
		prepareSecretStdout: vi.fn(({ term }) => term?.kind === 'tty' && term.stdoutIsTTY === true ? { write } : undefined),
	} satisfies LocalSecretOutputHost;
	const f = fixture(output);
	const streamWrites: Uint8Array[] = [];
	const stdoutStream = new WritableStream<Uint8Array>({ write: (chunk) => { streamWrites.push(chunk); } });
	f.store.get.mockResolvedValueOnce('plain user').mockResolvedValueOnce('"printable" \\path\t\r\x1b[2J\u2028');
	for (let i = 0; i < 3; i++)
		await f.cli.execute(['secret', 'get', name, '--reveal'], { ...f.io, term: { kind: 'tty', stdoutIsTTY: true }, stdoutStream });
	const text = writes.map((content) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(content));
	expect(text).toEqual([
		'plain user\n',
		'"printable" \\path\\t\\r\\u001b[2J\\u2028\n',
		'\\ufeffsynthetic-value\\u009b\\u2066\\n\n',
	]);
	for (const line of text) expect(line.slice(0, -1)).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u);
	expect(streamWrites).toHaveLength(0);
	expect(f.stdout).not.toHaveBeenCalled();
	const denied = fixture({ prepareSecretStdout: () => undefined });
	await expect(denied.run('get', name, '--reveal')).rejects.toThrow(/--reveal requires a terminal/u);
	expect(denied.store.get).not.toHaveBeenCalled();
});

it('writes exact bytes only to an authorized raw stdout port, without adding a newline or using ordinary streams', async () => {
	const write = vi.fn(async (_content: Uint8Array) => {});
	const prepareSecretRawStdout = vi.fn<NonNullable<LocalSecretOutputHost['prepareSecretRawStdout']>>(
		({ term }) => term?.stdoutIsTTY === false ? { write } : undefined,
	);
	const f = fixture({ prepareSecretRawStdout });
	const ordinaryWrite = vi.fn();
	const stdoutStream = new WritableStream<Uint8Array>({ write: ordinaryWrite });
	const piped = { ...f.io, term: { kind: 'virtual' as const, stdoutIsTTY: false }, stdoutStream };
	const args = ['secret', 'get', name];
	for (const flags of [[], ['--stdout', '--reveal'], ['--stdout', '--secret-out', 'out']])
		await expect(f.cli.execute([...args, ...flags], piped)).rejects.toThrow(/Choose one/u);
	for (const flag of [['--json'], ['--output', 'json'], ['--format', 'name'], ['--compact']])
		await expect(f.cli.execute([...args, '--stdout', ...flag], piped)).rejects.toThrow(/presentation flags/u);
	await expect(f.cli.execute([...args, '--stdout'], { ...piped, term: { kind: 'tty', stdoutIsTTY: true } }))
		.rejects.toThrow(/host-authorized non-terminal stdout/u);
	expect(f.store.get).not.toHaveBeenCalled();
	expect(write).not.toHaveBeenCalled();
	const denied = fixture();
	await expect(denied.cli.execute([...args, '--stdout'], { ...denied.io, term: piped.term, stdoutStream }))
		.rejects.toThrow(/host-authorized non-terminal stdout/u);
	expect(denied.store.get).not.toHaveBeenCalled();
	const literal = 'example á\x00 "value"';
	f.store.get.mockResolvedValueOnce(null).mockResolvedValueOnce(literal);
	await expect(f.cli.execute([...args, '--stdout'], piped)).rejects.toThrow('Local secret not found');
	expect(write).not.toHaveBeenCalled();
	await f.cli.execute([...args, '--stdout'], piped);
	await f.cli.execute([...args, '--stdout'], piped);
	expect(write.mock.calls).toEqual([[new TextEncoder().encode(literal), { signal }], [bytes, { signal }]]);
	expect(prepareSecretRawStdout.mock.invocationCallOrder.at(-1)!).toBeLessThan(f.store.get.mock.invocationCallOrder.at(-1)!);
	write.mockRejectedValueOnce(new Error(value));
	await expect(f.cli.execute([...args, '--stdout'], piped)).rejects.toThrow(/^Local secret output was not delivered$/u);
	expect(ordinaryWrite).not.toHaveBeenCalled();
	expect(f.stdout).not.toHaveBeenCalled();
	expect(f.stderr).not.toHaveBeenCalled();
});

it('writes only an escaped masked preview to an authorized sink, not the ordinary CLI stream', async () => {
	const write = vi.fn(async (_content: Uint8Array) => {});
	const ports = { prepareSecretRawStdout: vi.fn(), prepareSecretStdout: vi.fn(), prepareSecretFile: vi.fn() };
	const f = fixture({ ...ports, prepareSecretMaskedStdout: () => ({ write }) });
	await f.run('get', name, '--help');
	expect(f.stdout.mock.lastCall![0]).toContain('--mask');
	expect(f.store.get).not.toHaveBeenCalled();
	f.stdout.mockClear();
	const ordinaryWrite = vi.fn();
	const stdoutStream = new WritableStream<Uint8Array>({ write: ordinaryWrite });
	const fixtures = [
		['', '****'], ['tiny', '****'], ['\uD800', '****'], ['123-456', '****'], ['123.456', '****'],
		['١٢٣٫٤٥٦', '****'], ['A.123z', 'A****z'], ['abc'.repeat(9), '****'],
		['wener', 'w****r'], ['abcdefghijk', 'a****k'], ['fixture user', 'fi****er'],
		['abcdefghijklmnopqr', 'abc****pqr'], ['abcdefghijklmnopqrstuvwx', 'abcd****uvwx'],
		[`ABCD${'A'.repeat(16)}WXYZ`, 'AB****YZ'],
		['💡aaaaa🔒', '****'], ['💡abcde🔒', '💡****🔒'], ['\u001bABCDEFGHIJK\u2028', '\\u001bA****K\\u2028'],
	] as const;
	for (const [literal] of fixtures) {
		f.store.get.mockResolvedValueOnce(literal);
		await f.cli.execute(['secret', 'get', name, '--mask'], { ...f.io, term: { stdoutIsTTY: false }, stdoutStream });
	}
	expect(write.mock.calls.map(([bytes]) => new TextDecoder().decode(bytes))).toEqual(fixtures.map(([, masked]) => `${masked}\n`));
	expect(f.store.get.mock.calls).toEqual(Array(fixtures.length).fill([name, { signal }]));
	for (const port of Object.values(ports)) expect(port).not.toHaveBeenCalled();
	expect(ordinaryWrite).not.toHaveBeenCalled();
	expect(f.stdout).not.toHaveBeenCalled();
	expect(f.stderr).not.toHaveBeenCalled();
	expect(f.config.load).not.toHaveBeenCalled();
});

it('rejects conflicting mask options and an ordinary stream without authorization before lookup', async () => {
	const f = fixture();
	for (const flag of [['--reveal'], ['--stdout'], ['--secret-out', 'unused']])
		await expect(f.run('get', name, '--mask', ...flag)).rejects.toThrow(/Choose one of --mask/u);
	await expect(f.run('get', name, '--mask=false')).rejects.toThrow(/Choose one of --mask/u);
	await expect(f.run('get', name, '--mask', '--json')).rejects.toThrow(/presentation flags/u);
	const stdoutStream = new WritableStream<Uint8Array>();
	await expect(f.cli.execute(['secret', 'get', name, '--mask'], { ...f.io, stdoutStream }))
		.rejects.toThrow(/--mask requires host-authorized stdout/u);
	expect(f.store.get).not.toHaveBeenCalled();
	expect(f.stdout).not.toHaveBeenCalled();
});

it('does not print a success mask when lookup is missing, denied or cancelled', async () => {
	const write = vi.fn(async (_content: Uint8Array) => {});
	const f = fixture({ prepareSecretMaskedStdout: () => ({ write }) });
	f.store.get.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error(value));
	await expect(f.run('get', name, '--mask')).rejects.toThrow(/^Local secret not found$/u);
	await expect(f.run('get', name, '--mask')).rejects.toThrow(/^Local secret lookup failed$/u);
	const controller = new AbortController();
	const reason = new Error('fixture cancelled');
	f.store.get.mockImplementationOnce(async () => { controller.abort(reason); return value; });
	await expect(f.cli.execute(['secret', 'get', name, '--mask'], { ...f.io, signal: controller.signal })).rejects.toBe(reason);
	expect(write).not.toHaveBeenCalled();
	write.mockRejectedValueOnce(new Error(value));
	await expect(f.run('get', name, '--mask')).rejects.toThrow(/^Local secret output was not delivered$/u);
	expect(f.stdout).not.toHaveBeenCalled();
	expect(f.stderr).not.toHaveBeenCalled();
});

it('never dispatches local secrets through a remote runtime or prepares a disclosure there', async () => {
	const prepareSecretMaskedStdout = vi.fn();
	const prepareSecretRawStdout = vi.fn();
	const prepareSecretStdout = vi.fn();
	const runtime = { call: vi.fn(), getSchema: vi.fn() };
	const remote = fixture({ prepareSecretMaskedStdout, prepareSecretRawStdout, prepareSecretStdout }, runtime);
	for (const flag of ['--reveal', '--stdout', '--mask'])
		await expect(remote.run('get', name, flag)).rejects.toThrow('Local secret get is unavailable');
	await expect(remote.run('set', name, '--input', '-')).rejects.toThrow('Local secret set is unavailable');
	await expect(remote.run('delete', name, '--yes')).rejects.toThrow('Local secret delete is unavailable');
	for (const fn of [prepareSecretMaskedStdout, prepareSecretRawStdout, prepareSecretStdout, runtime.call, runtime.getSchema]) expect(fn).not.toHaveBeenCalled();
	expect(remote.store.get).not.toHaveBeenCalled();
	expect(remote.store.set).not.toHaveBeenCalled();
	expect(remote.store.delete).not.toHaveBeenCalled();
});

it.skipIf(process.platform === 'win32')('stops undrained raw or masked native pipes on SIGINT and handles closed readers', async () => {
	const home = await mkdtemp(join(await realpath(tmpdir()), 'woctl-secret-pipe-'));
	const script = `
		import { once } from 'node:events';
		import { createNativeLocalSecretOutput } from ${JSON.stringify(new URL('../native/secret-output.ts', import.meta.url).href)};
		const controller = new AbortController();
		const interrupt = () => controller.abort();
		process.once('SIGINT', interrupt);
		process.once('SIGTERM', interrupt);
		const mode = process.argv[1];
		const blocked = mode.endsWith('-blocked');
		const output = createNativeLocalSecretOutput({ interrupt, stopOnAbort: () => process.exit(130) });
		const sink = mode.startsWith('mask-') ? output.prepareSecretMaskedStdout({}) : output.prepareSecretRawStdout({});
		if (!sink) throw new Error('No output port');
		const start = once(process, 'message');
		process.send('ready');
		await start;
		if (blocked) process.stdout.write(new Uint8Array(4 * 1024 * 1024));
		const pending = sink.write(new Uint8Array(16 * 1024), { signal: controller.signal });
		process.send('writing');
		try {
			await pending;
			process.exitCode = 41;
		} catch (error) {
			process.exitCode = error.code === 'EPIPE' ? 0 : 42;
		} finally {
			process.disconnect();
		}
	`;
	try {
		for (const mode of ['raw-blocked', 'raw-closed', 'mask-blocked', 'mask-closed'] as const) {
			const blocked = mode.endsWith('-blocked');
			const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script, '--', mode], {
				cwd: fileURLToPath(new URL('../../', import.meta.url)),
				env: { HOME: home, TMPDIR: home, PATH: process.env.PATH },
				stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
			});
			let stderr = '';
			child.stderr!.on('data', (data) => { stderr = (stderr + String(data)).slice(-2000); });
			const deadline = AbortSignal.timeout(20_000);
			const exited = once(child, 'exit', { signal: deadline });
			void exited.catch(() => {});
			try {
				const [ready] = await once(child, 'message', { signal: deadline });
				expect(ready, stderr).toBe('ready');
				if (!blocked) child.stdout!.destroy();
				const writing = once(child, 'message', { signal: deadline });
				child.send('start');
				const [queued] = await writing;
				expect(queued, stderr).toBe('writing');
				if (blocked) child.kill('SIGINT');
				expect(await exited, stderr).toEqual([blocked ? 130 : 0, null]);
			} finally {
				if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
			}
		}
	} finally {
		await rm(home, { recursive: true, force: true });
	}
}, 90_000);

it('does not report a successfully completed terminal disclosure as cancelled', async () => {
	const controller = new AbortController();
	const write = vi.fn(async (_content: Uint8Array, { signal }: { signal: AbortSignal }) => {
		signal.throwIfAborted();
		controller.abort(new Error('late cancellation after terminal write'));
	});
	const f = fixture({ prepareSecretStdout: () => ({ write }) });
	await expect(f.cli.execute(['secret', 'get', name, '--reveal'], {
		...f.io, signal: controller.signal, term: { kind: 'tty', stdoutIsTTY: true },
	})).resolves.toEqual({ exitCode: 0 });
	expect(write).toHaveBeenCalledOnce();
});

it('does not leak backend error details or deliver a value after cancellation', async () => {
	const write = vi.fn(async () => {});
	const f = fixture({ prepareSecretFile: async () => ({ write }) });
	f.store.get.mockRejectedValueOnce(new Error(value));
	await expect(f.run('get', name, '--secret-out', 'unused')).rejects.toThrow(/^Local secret lookup failed$/u);
	f.store.set.mockRejectedValueOnce(new Error(value));
	await expect(f.run('set', name, '--input', '-')).rejects.toThrow(/^Local secret set failed$/u);
	f.store.delete.mockRejectedValueOnce(new Error(value));
	await expect(f.run('delete', name, '--yes')).rejects.toThrow(/^Local secret delete failed$/u);
	const controller = new AbortController();
	f.store.get.mockImplementationOnce(async () => { controller.abort(new Error('Cancelled')); return value; });
	await expect(f.cli.execute(['secret', 'get', name, '--secret-out', 'unused'], { ...f.io, signal: controller.signal }))
		.rejects.toThrow('Cancelled');
	expect(write).not.toHaveBeenCalled();
});

it('says explicitly when a committed set or delete could not deliver its safe summary', async () => {
	const f = fixture();
	f.stdout.mockImplementationOnce(() => { throw new Error(value); });
	await expect(f.run('set', name, '--input', '-')).rejects.toThrow(
		/^Local secret set completed but the summary was not delivered$/u,
	);
	expect(f.store.set).toHaveBeenCalledOnce();
	f.stdout.mockImplementationOnce(() => { throw new Error(value); });
	await expect(f.run('delete', name, '--yes')).rejects.toThrow(
		/^Local secret delete completed but the summary was not delivered$/u,
	);
	expect(f.store.delete).toHaveBeenCalledOnce();
});

it('awaits asynchronous output-stream errors after local mutations', async () => {
	for (const action of ['set', 'delete'] as const) {
		const f = fixture();
		const stdoutStream = new WritableStream<Uint8Array>({ write: () => { throw new Error(value); } });
		await expect(f.cli.execute(['secret', action, name, ...(action === 'set' ? ['--input', '-'] : ['--yes'])],
			{ ...f.io, stdoutStream })).rejects.toThrow(`Local secret ${action} completed but the summary was not delivered`);
		expect(action === 'set' ? f.store.set : f.store.delete).toHaveBeenCalledOnce();
	}
});

it.skipIf(!process.getuid)('uses the compiled Bun backend for CRUD and reports unsupported list without falling back', async () => {
	const root = await mkdtemp(join(await realpath(tmpdir()), 'woctl-compiled-secrets-fixture-'));
	const native = { get: vi.fn(), list: vi.fn(), set: vi.fn(), delete: vi.fn(), create: vi.fn() };
	vi.mocked(createNativeSecretService).mockReturnValue(native);
	const backend = { get: vi.fn(async () => value), set: vi.fn(async () => {}), delete: vi.fn(async () => true) };
	vi.stubGlobal('Bun', { secrets: backend });
	vi.stubGlobal('__WOCTL_COMPILED__', true);
	vi.stubGlobal('__WOCTL_COMPILED_NO_DOTENV__', true);
	const argv = process.execArgv;
	process.execArgv = [];
	try {
		const config = join(root, 'config.yaml');
		const input = join(root, 'input.txt');
		const linkPath = join(root, 'link.txt');
		const output = join(root, 'output.txt');
		await writeFile(config, '[an unreadable config');
		await writeFile(input, bytes, { mode: 0o600 });
		await symlink(input, linkPath);
		const cli = createNativeCli(config);
		const stdout = vi.fn<(text: string) => void>();
		const run = (...args: string[]) => cli.execute(['secret', ...args], { signal, stdout, stderr: vi.fn() });
		await run('--help');
		expect(stdout.mock.lastCall![0]).toMatch(/^\s+list\s/mu);
		stdout.mockClear();
		await expect(run('list', '--json')).rejects.toThrow(/^Local secret list is not supported by the selected credential backend$/u);
		expect(stdout).not.toHaveBeenCalled();
		expect(backend.get).not.toHaveBeenCalled();
		await run('set', name, '--input', `@${input}`);
		await run('set', name, 'positional fixture');
		await expect(run('set', name, '--input', `@${linkPath}`)).rejects.toThrow(/regular, unchanged UTF-8/u);
		await expect(run('get', name, '--stdout')).rejects.toThrow(/host-authorized non-terminal stdout/u);
		await expect(run('get', name, '--mask')).rejects.toThrow(/--mask requires host-authorized stdout/u);
		await run('get', name, '--secret-out', output);
		await run('delete', name, '--yes');
		await expect(run('create', name, '--input', `@${input}`)).rejects.toThrow();
		expect(await readFile(output)).toEqual(Buffer.from(bytes));
		expect(backend.set.mock.calls).toEqual([[{ service: 'woctl', name, value }], [{ service: 'woctl', name, value: 'positional fixture' }]]);
		expect(backend.get).toHaveBeenCalledExactlyOnceWith({ service: 'woctl', name });
		expect(backend.delete).toHaveBeenCalledExactlyOnceWith({ service: 'woctl', name });
		for (const operation of Object.values(native)) expect(operation).not.toHaveBeenCalled();
	} finally {
		process.execArgv = argv;
		vi.unstubAllGlobals();
		vi.mocked(createNativeSecretService).mockReset();
		await rm(root, { recursive: true, force: true });
	}
});

it('registers listing when the native store is selected without selecting or reading any service config', async () => {
	const root = await mkdtemp(join(await realpath(tmpdir()), 'woctl-native-secret-list-'));
	const native = { get: vi.fn(), list: vi.fn(async () => [name]), set: vi.fn(), delete: vi.fn(), create: vi.fn() };
	vi.mocked(createNativeSecretService).mockReturnValue(native);
	try {
		const config = join(root, 'config.yaml');
		await writeFile(config, '[invalid YAML');
		const cli = createNativeCli(config);
		const stdout = vi.fn<(text: string) => void>();
		const run = (...args: string[]) => cli.execute(['secret', ...args], { signal, stdout });
		await run('--help');
		expect(stdout.mock.lastCall![0]).toMatch(/^\s+list\s/mu);
		expect(native.list).not.toHaveBeenCalled();
		await run('list', '--json');
		expect(JSON.parse(stdout.mock.lastCall![0])).toEqual([{ name }]);
		expect(native.list).toHaveBeenCalledExactlyOnceWith('woctl', { signal });
		expect(native.get).not.toHaveBeenCalled();
	} finally {
		vi.mocked(createNativeSecretService).mockReset();
		await rm(root, { recursive: true, force: true });
	}
});
