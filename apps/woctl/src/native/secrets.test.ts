import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createNativeSecretService } from './secrets';

vi.mock('node:child_process', () => ({ spawn: vi.fn() }));

const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
const spawnMock = vi.mocked(spawn);
const key = { service: 'fixture.service', name: 'profile' };

beforeEach(() => {
	Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' });
});
afterEach(() => {
	Object.defineProperty(process, 'platform', platform);
	vi.useRealTimers();
	vi.restoreAllMocks();
	spawnMock.mockReset();
});

function fakeChild() {
	const child = Object.assign(new EventEmitter(), {
		pid: 1234567,
		stdin: new PassThrough(),
		stdout: new PassThrough(),
		kill: vi.fn(),
	});
	const chunks: Buffer[] = [];
	child.stdin.on('data', (chunk: Buffer) => chunks.push(chunk));
	spawnMock.mockReturnValueOnce(child as unknown as ReturnType<typeof spawn>);
	const killGroup = vi.spyOn(process, 'kill').mockReturnValue(true);
	return {
		child,
		killGroup,
		input: () => JSON.parse(Buffer.concat(chunks).toString('utf8')),
		reply(data: string | Buffer, code = 0) {
			child.stdout.write(data);
			child.emit('close', code);
		},
	};
}

it('is lazy and is unavailable off macOS', () => {
	expect(createNativeSecretService()).toBeDefined();
	Object.defineProperty(process, 'platform', { ...platform, value: 'linux' });
	expect(createNativeSecretService()).toBeUndefined();
	expect(spawnMock).not.toHaveBeenCalled();
});

it('sends a UTF-8 JSON request only on stdin and reads a private stdout response', async () => {
	const store = createNativeSecretService()!;
	const value = '\uFEFF"\n\u0000:\\ \u{1F512}';
	const write = fakeChild();
	const creating = store.create(key, value);
	expect(write.input()).toEqual({ op: 'create', ...key, value });
	expect(spawnMock).toHaveBeenCalledExactlyOnceWith('/usr/bin/swift', [fileURLToPath(new URL('./keychain.swift', import.meta.url))], {
		detached: true,
		stdio: ['pipe', 'pipe', 'ignore'],
		env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin' },
	});
	write.reply('{"status":"created"}');
	await expect(creating).resolves.toBeUndefined();

	const read = fakeChild();
	const getting = store.get(key);
	expect(read.input()).toEqual({ op: 'get', ...key });
	const wire = Buffer.from(JSON.stringify({ status: 'found', value }));
	const split = wire.indexOf(Buffer.from('\u{1F512}')) + 2;
	read.child.stdout.write(wire.subarray(0, split));
	read.reply(wire.subarray(split));
	await expect(getting).resolves.toBe(value);
});

it('accepts a 16 KiB value even with worst-case JSON escaping', async () => {
	const helper = fakeChild();
	const value = '\x00'.repeat(16 * 1024);
	const result = createNativeSecretService()!.get(key);
	helper.reply(JSON.stringify({ status: 'found', value }));
	await expect(result).resolves.toBe(value);
});

it('maps missing, deleted and duplicate replies by operation', async () => {
	const store = createNativeSecretService()!;
	const read = fakeChild();
	const getting = store.get(key);
	read.reply('{"status":"missing"}');
	await expect(getting).resolves.toBeNull();
	const absent = fakeChild();
	const deletingAbsent = store.delete(key);
	absent.reply('{"status":"missing"}');
	await expect(deletingAbsent).resolves.toBe(false);
	const present = fakeChild();
	const deletingPresent = store.delete(key);
	expect(present.input()).toEqual({ op: 'delete', ...key });
	present.reply('{"status":"deleted"}');
	await expect(deletingPresent).resolves.toBe(true);
	const add = fakeChild();
	const creating = store.create(key, 'fixture');
	add.reply('{"status":"duplicate"}');
	await expect(creating).rejects.toThrow('item already exists');
	expect(spawnMock).toHaveBeenCalledTimes(4);
});

it.each([
	['{"status":"denied"}', /access denied/],
	['{"status":"unavailable"}', /default macOS Keychain is unavailable/],
	['{"status":"failed"}', /operation failed/],
	['{"status":"created"}', /Invalid reply/],
	['{"status":"found","value":42}', /Invalid reply/],
	['{"status":"missing","extra":"fixture-secret"}', /^Invalid reply from macOS Keychain helper$/],
	['{"status":"found","value":"fixture-secret"} invalid', /Invalid reply/],
	['{"status":"failed","status":"missing"}', /Invalid reply/],
	[Buffer.from([0xc0, 0x80]), /Invalid reply/],
] as const)('rejects unexpected or failed helper replies (%#)', async (wire, error) => {
	const helper = fakeChild();
	const result = createNativeSecretService()!.get(key);
	helper.reply(wire);
	await expect(result).rejects.toThrow(error);
});

it('does not treat helper startup failure as a missing item or expose subprocess details', async () => {
	const store = createNativeSecretService()!;
	const failed = fakeChild();
	const reading = store.get(key);
	failed.child.stdin.emit('error', new Error('fixture-secret'));
	failed.reply('{"status":"missing"}', 1);
	await expect(reading).rejects.toThrow('xcode-select --install');
	const unavailable = fakeChild();
	const deleting = store.delete(key);
	unavailable.child.emit('error', new Error('fixture-secret'));
	await expect(deleting).rejects.toThrow(/^macOS Keychain helper unavailable\./);
});

it('rejects invalid keys, non-UTF-8-representable or oversized values, and pre-cancelled operations before spawn', async () => {
	const store = createNativeSecretService()!;
	for (const name of ['', 'nul\0byte', '\uD800', '\u{1F512}'.repeat(65)]) {
		await expect(store.get({ ...key, name })).rejects.toThrow('Invalid macOS Keychain key');
	}
	for (const value of ['\uD800', '\u{1F512}'.repeat(4097)]) {
		await expect(store.create(key, value)).rejects.toThrow('Invalid macOS Keychain value');
	}
	const signal = AbortSignal.abort('fixture-secret');
	await expect(store.delete(key, { signal })).rejects.toMatchObject({
		name: 'AbortError', message: 'macOS Keychain operation cancelled',
	});
	expect(spawnMock).not.toHaveBeenCalled();
});

it.each(['abort', 'timeout', 'oversize'] as const)('kills the helper process group and closes pipes on %s', async (failure) => {
	vi.useFakeTimers();
	const helper = fakeChild();
	const controller = new AbortController();
	const result = createNativeSecretService()!.get(key, { signal: controller.signal });
	const expected = expect(result).rejects.toThrow({
		abort: 'operation cancelled', timeout: 'operation timed out', oversize: 'Invalid reply',
	}[failure]);
	if (failure === 'abort') controller.abort('fixture-secret');
	if (failure === 'timeout') await vi.advanceTimersByTimeAsync(30_000);
	if (failure === 'oversize') helper.child.stdout.write(Buffer.alloc(128 * 1024 + 1));
	await expected;
	expect(helper.killGroup).toHaveBeenCalledExactlyOnceWith(-helper.child.pid, 'SIGKILL');
	expect(helper.child.stdin.destroyed).toBe(true);
	expect(helper.child.stdout.destroyed).toBe(true);
	expect(vi.getTimerCount()).toBe(0);
});
