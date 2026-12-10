import { mkdir, mkdtemp, readdir, rm, rmdir, stat, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FeishuConnection } from '@wener/common/service/feishu';
import { expect, it, vi } from 'vitest';
import { createNativeFeishuAuthStore } from './feishu-auth-store';

const connection: FeishuConnection = {
	context: 'local',
	service: 'chat',
	appId: 'cli_fixture',
	domain: 'feishu',
	endpoint: 'https://open.feishu.cn/open-apis/',
};
const grant = {
	accessToken: 'fixture-access',
	refreshToken: 'fixture-refresh',
	expiresAt: 100,
	scopes: ['im:chat:read'],
};

it('keeps a lazy, owner-only store and atomically replaces only the matching connection', async () => {
	const root = await mkdtemp(join(tmpdir(), 'woctl-feishu-'));
	const dir = join(root, 'auth');
	const store = createNativeFeishuAuthStore(dir);
	const signal = new AbortController().signal;
	try {
		await expect(store.load(connection, signal)).resolves.toBeUndefined();
		expect(await readdir(root)).toEqual([]);
		await store.save(connection, grant, signal);
		const files = await readdir(dir);
		expect(files).toHaveLength(1);
		expect((await stat(dir)).mode & 0o777).toBe(0o700);
		const original = await stat(join(dir, files[0]));
		expect(original.mode & 0o777).toBe(0o600);
		for (const changed of [
			{ context: 'dev' },
			{ service: 'other' },
			{ appId: 'other' },
			{ domain: 'lark' as const },
			{ endpoint: 'other' },
		]) {
			await expect(store.load({ ...connection, ...changed }, signal)).resolves.toBeUndefined();
		}
		const updated = { ...grant, accessToken: 'fixture-replaced' };
		await store.save(connection, updated, signal);
		expect(await readdir(dir)).toEqual(files);
		expect((await stat(join(dir, files[0]))).ino).not.toBe(original.ino);
		await expect(store.load(connection, signal)).resolves.toEqual(updated);
		await expect(store.save(connection, { ...grant, accessToken: 'bad fixture secret' }, signal)).rejects.toThrow(
			'Unable to access',
		);
		await expect(store.load(connection, signal)).resolves.toEqual(updated);
		await store.remove(connection, signal);
		expect(await readdir(dir)).toEqual([]);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

it('serializes refreshes between independent stores and cancels waiters', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'woctl-feishu-'));
	const first = createNativeFeishuAuthStore(dir);
	const second = createNativeFeishuAuthStore(dir);
	const signal = new AbortController().signal;
	const cancel = new AbortController();
	const run = vi.fn(async () => undefined);
	const barrier = Promise.withResolvers<void>();
	const entered = Promise.withResolvers<void>();
	const owner = first.withRefreshLock(connection, signal, async () => {
		entered.resolve();
		await barrier.promise;
	});
	try {
		await entered.promise;
		const waiter = second.withRefreshLock(connection, cancel.signal, run);
		cancel.abort(new Error('fixture cancelled'));
		await expect(waiter).rejects.toThrow('fixture cancelled');
		expect(run).not.toHaveBeenCalled();
		const next = second.withRefreshLock(connection, signal, run);
		barrier.resolve();
		await Promise.all([owner, next]);
		expect(run).toHaveBeenCalledOnce();
		expect(await readdir(dir)).toEqual([]);
	} finally {
		barrier.resolve();
		await owner.catch(() => undefined);
		await rm(dir, { recursive: true, force: true });
	}
});

it('does not use an insecure directory', async () => {
	const root = await mkdtemp(join(tmpdir(), 'woctl-feishu-'));
	const dir = join(root, 'public');
	try {
		await mkdir(dir, { mode: 0o755 });
		await expect(
			createNativeFeishuAuthStore(dir).save(connection, grant, new AbortController().signal),
		).rejects.toThrow('Unable to access');
		expect(await readdir(dir)).toEqual([]);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

it('does not take over an old lock and only recovers after manual removal', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'woctl-feishu-'));
	const store = createNativeFeishuAuthStore(dir);
	const signal = new AbortController().signal;
	const run = vi.fn(async () => undefined);
	try {
		await store.save(connection, grant, signal);
		const [file] = await readdir(dir);
		const lock = join(dir, `${file}.lock`);
		await mkdir(lock, { mode: 0o700 });
		await utimes(lock, 1, 1);
		const original = await stat(lock);
		const error = await store.withRefreshLock(connection, signal, run).catch((error: unknown) => error);
		expect(error).toBeInstanceOf(Error);
		expect((error as Error).message).toContain(`${file}.lock`);
		expect((error as Error).message).toContain('verify none can hold the lock');
		expect((error as Error).message).toContain('remove only that empty .lock directory');
		expect((error as Error).message).not.toMatch(/fixture-|woctl-feishu-/u);
		expect(run).not.toHaveBeenCalled();
		expect((await stat(lock)).ino).toBe(original.ino);
		await expect(store.load(connection, signal)).resolves.toEqual(grant);
		await rmdir(lock);
		await store.withRefreshLock(connection, signal, run);
		expect(run).toHaveBeenCalledOnce();
		expect(await readdir(dir)).toEqual([file]);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}, 10_000);
