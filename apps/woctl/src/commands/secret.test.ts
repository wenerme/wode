import { mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { type CliHost, createCli } from '../createCli';
import { createNativeCli } from '../native/full-cli';
import { createNativeSecretOutput } from '../native/secret-output';
import { openNativeByteSource } from '../native/byte-source';
import { createNativeSecretService } from '../native/secrets';
import type { CliSecretOutputHost } from '../secret-output';
import { createSecretCommand } from './secret';

vi.mock('../native/secrets', () => ({ createNativeSecretService: vi.fn() }));

const name = 'FIXTURE_ONLY';
const value = '\uFEFFsynthetic-value\u009B\u2066\n';
const signal = new AbortController().signal;
const bytes = new TextEncoder().encode(value);

function fixture(output?: CliSecretOutputHost, runtime?: CliHost['runtime']) {
	const config = { load: vi.fn(async () => { throw new Error('Unexpected configuration load'); }), save: vi.fn() };
	const readBytes = vi.fn(async () => bytes);
	const store = { get: vi.fn(async (): Promise<string | null> => value), set: vi.fn(async () => {}), delete: vi.fn(async () => true) };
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
	return { cli, io, config, readBytes, store, stdout, stderr, run: (...args: string[]) => cli.execute(['secret', ...args], io) };
}

it('uses one confirmed set or delete, without a pre-read, config or value in summaries', async () => {
	const f = fixture();
	await expect(f.run('set', name, '--input', '-')).rejects.toThrow('requires --yes');
	await expect(f.run('set', name, '--input', 'literal', '--yes')).rejects.toThrow(/Expected --input/u);
	await expect(f.run('set', name, '--input', '-', '--yes', '--format', 'missing')).rejects.toThrow(/Unknown field/u);
	expect(f.readBytes).not.toHaveBeenCalled();
	await expect(f.cli.execute(['secret', 'set', name, '--input', '-', '--yes'], { ...f.io, term: { stdinIsTTY: true } }))
		.rejects.toThrow(/stdin is unavailable or is connected to a terminal/u);
	expect(f.readBytes).not.toHaveBeenCalled();
	f.readBytes.mockResolvedValueOnce(new Uint8Array()).mockResolvedValueOnce(new Uint8Array([0xff]));
	await expect(f.run('set', name, '--input', '-', '--yes')).rejects.toThrow(/must not be empty/u);
	await expect(f.run('set', name, '--input', '-', '--yes')).rejects.toThrow(/UTF-8/u);
	expect(f.store.set).not.toHaveBeenCalled();
	await f.run('set', name, '--input', '-', '--yes', '--json');
	expect(f.store.set).toHaveBeenCalledExactlyOnceWith(name, value, { signal });
	expect(JSON.parse(f.stdout.mock.lastCall![0])).toEqual({ name, saved: true });

	await expect(f.run('delete', name)).rejects.toThrow('requires --yes');
	await expect(f.run('delete', name, '--yes', '--format', 'missing')).rejects.toThrow(/Unknown field/u);
	expect(f.store.delete).not.toHaveBeenCalled();
	f.store.delete.mockResolvedValueOnce(false);
	await f.run('delete', name, '--yes', '--json');
	expect(f.store.delete).toHaveBeenCalledExactlyOnceWith(name, { signal });
	expect(JSON.parse(f.stdout.mock.lastCall![0])).toEqual({ name, deleted: false });
	expect(f.store.get).not.toHaveBeenCalled();
	expect(f.config.load).not.toHaveBeenCalled();
});

it.skipIf(!process.getuid)('gets exact UTF-8 in a new 0600 file and rejects unsafe output before lookup', async () => {
	const root = await mkdtemp(join(await realpath(tmpdir()), 'woctl-secret-output-'));
	try {
		const f = fixture(createNativeSecretOutput('Local'));
		const path = join(root, 'secret.txt');
		for (const flags of [[], ['--secret-out', '-'], ['--secret-out', path, '--json'], ['--secret-out', path, '--reveal'], ['--reveal']])
			await expect(f.run('get', name, ...flags)).rejects.toThrow();
		expect(f.store.get).not.toHaveBeenCalled();
		f.store.get.mockResolvedValueOnce(null);
		await expect(f.run('get', name, '--secret-out', path)).rejects.toThrow('Local secret not found');
		await expect(stat(path)).rejects.toMatchObject({ code: 'ENOENT' });
		await f.run('get', name, '--secret-out', path);
		expect(await readFile(path)).toEqual(Buffer.from(bytes));
		expect((await stat(path)).mode & 0o777).toBe(0o600);
		await expect(f.run('get', name, '--secret-out', path)).rejects.toThrow('Local secret output unavailable');
		await expect(f.run('set', name, '--input', '@/dev/null', '--yes')).rejects.toThrow(/regular, unchanged UTF-8/u);
		expect(f.store.get).toHaveBeenCalledTimes(2);
		expect(f.stdout).not.toHaveBeenCalled();
		expect(f.stderr).not.toHaveBeenCalled();
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

it('uses an explicit, host-authorized terminal sink with escaped controls and never sends commands to a runtime', async () => {
	const writes: Uint8Array[] = [];
	const write = vi.fn(async (content: Uint8Array) => { writes.push(content); });
	const output = {
		prepareSecretStdout: vi.fn(({ term }) => term?.kind === 'tty' && term.stdoutIsTTY === true ? { write } : undefined),
	} satisfies CliSecretOutputHost;
	const f = fixture(output);
	const streamWrites: Uint8Array[] = [];
	const stdoutStream = new WritableStream<Uint8Array>({ write: (chunk) => { streamWrites.push(chunk); } });
	await f.cli.execute(['secret', 'get', name, '--reveal'], { ...f.io, term: { kind: 'tty', stdoutIsTTY: true }, stdoutStream });
	const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(writes[0]);
	expect(JSON.parse(text)).toBe(value);
	expect(text.slice(0, -1)).not.toMatch(/[\p{Cc}\p{Cf}]/u);
	expect(write).toHaveBeenCalledOnce();
	expect(streamWrites).toHaveLength(0);
	expect(f.stdout).not.toHaveBeenCalled();
	const denied = fixture({ prepareSecretStdout: () => undefined });
	await expect(denied.run('get', name, '--reveal')).rejects.toThrow(/does not allow Local secrets on stdout/u);
	expect(denied.store.get).not.toHaveBeenCalled();
	const remote = fixture(output, { call: vi.fn(), getSchema: vi.fn() });
	await expect(remote.run('get', name, '--reveal')).rejects.toThrow('Local secret get is unavailable');
	await expect(remote.run('set', name, '--input', '-', '--yes')).rejects.toThrow('Local secret set is unavailable');
	await expect(remote.run('delete', name, '--yes')).rejects.toThrow('Local secret delete is unavailable');
	expect(remote.store.get).not.toHaveBeenCalled();
	expect(remote.store.set).not.toHaveBeenCalled();
	expect(remote.store.delete).not.toHaveBeenCalled();
});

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
	await expect(f.run('set', name, '--input', '-', '--yes')).rejects.toThrow(/^Local secret set failed$/u);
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
	await expect(f.run('set', name, '--input', '-', '--yes')).rejects.toThrow(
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
		await expect(f.cli.execute(['secret', action, name, ...(action === 'set' ? ['--input', '-', '--yes'] : ['--yes'])],
			{ ...f.io, stdoutStream })).rejects.toThrow(`Local secret ${action} completed but the summary was not delivered`);
		expect(action === 'set' ? f.store.set : f.store.delete).toHaveBeenCalledOnce();
	}
});

it.skipIf(!process.getuid)('registers get/set/delete in the native CLI with the compiled Bun backend, not the native fallback', async () => {
	const root = await mkdtemp(join(await realpath(tmpdir()), 'woctl-compiled-secrets-fixture-'));
	const native = { get: vi.fn(), set: vi.fn(), delete: vi.fn(), create: vi.fn() };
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
		const run = (...args: string[]) => cli.execute(['secret', ...args], { signal, stdout: vi.fn(), stderr: vi.fn() });
		await run('set', name, '--input', `@${input}`, '--yes');
		await expect(run('set', name, '--input', `@${linkPath}`, '--yes')).rejects.toThrow(/regular, unchanged UTF-8/u);
		await run('get', name, '--secret-out', output);
		await run('delete', name, '--yes');
		await expect(run('create', name, '--input', `@${input}`)).rejects.toThrow();
		expect(await readFile(output)).toEqual(Buffer.from(bytes));
		expect(backend.set).toHaveBeenCalledExactlyOnceWith({ service: 'woctl', name, value });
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
