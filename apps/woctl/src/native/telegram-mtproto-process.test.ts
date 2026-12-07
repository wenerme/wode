import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { createTelegramMtprotoProcessClient } from './telegram-mtproto-process';

async function withWorker<T>(body: string, run: (client: ReturnType<typeof createTelegramMtprotoProcessClient>) => Promise<T>) {
	const directory = await mkdtemp(join(tmpdir(), 'woctl-tg-process-'));
	try {
		const path = join(directory, 'worker.mjs');
		await writeFile(path, body);
		return await run(createTelegramMtprotoProcessClient(pathToFileURL(path)));
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
}

const credentials = { apiId: 1234, apiHash: 'fixture-app-secret' };

it('passes QR and password privately to the child and reaps it after a result', async () => {
	await withWorker(`
		process.on('message', (message) => {
			if (message.op === 'login' && message.apiHash === 'fixture-app-secret' && !process.env.TELEGRAM_API_HASH) {
				process.send({ op: 'qr', id: 1, url: String(process.pid) });
			} else if (message.id === 1) {
				process.send({ op: 'password', id: 2 });
			} else if (message.id === 2 && message.value === 'fixture-password') {
				process.send({ op: 'session', result: { session: 'fixture-session', identity: { id: '123' } } });
			} else {
				process.send({ op: 'error' });
			}
		});
	`, async (client) => {
		let pid: number | undefined;
		const result = await client.login({ ...credentials, signal: new AbortController().signal,
			async onQr(url) { pid = Number(url); }, async password() { return 'fixture-password'; } });
		expect(result).toEqual({ session: 'fixture-session', identity: { id: '123' } });
		expect(pid).toBeGreaterThan(1);
		expect(() => process.kill(pid!, 0)).toThrow(expect.objectContaining({ code: 'ESRCH' }));
	});
});

it('cancels an unresponsive child without waiting on its authentication timer', async () => {
	await withWorker(`
		process.once('message', () => process.send({ op: 'qr', id: 1, url: String(process.pid) }));
		setInterval(() => {}, 60000);
	`, async (client) => {
		let pid: number | undefined;
		const abort = new AbortController();
		const error = new Error('fixture abort');
		await expect(client.login({ ...credentials, signal: abort.signal,
			async onQr(url) { pid = Number(url); abort.abort(error); }, async password() { throw Error('Unexpected prompt'); } })).rejects.toBe(error);
		expect(pid).toBeGreaterThan(1);
		expect(() => process.kill(pid!, 0)).toThrow(expect.objectContaining({ code: 'ESRCH' }));
	});
});
