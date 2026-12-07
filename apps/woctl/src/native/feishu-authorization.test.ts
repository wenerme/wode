import { createHash } from 'node:crypto';
import { createServer, request as httpRequest } from 'node:http';
import { expect, it, vi } from 'vitest';
import { createNativeFeishuAuthorization, feishuLoopbackAddresses } from './feishu-authorization';

/** A port free on both loopbacks, so `localhost` and `[::1]` callbacks can use it too. */
async function availablePort(): Promise<number> {
	for (let attempt = 0; attempt < 20; attempt++) {
		const server = createServer();
		await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
		const address = server.address();
		await new Promise<void>((resolve) => server.close(() => resolve()));
		if (!address || typeof address === 'string') throw new Error('Loopback port unavailable');
		const probe = createServer();
		const free = await new Promise<boolean>((resolve) =>
			probe.once('error', () => resolve(false)).listen(address.port, '::1', () => resolve(true)),
		);
		if (free) await new Promise<void>((resolve) => probe.close(() => resolve()));
		if (free) return address.port;
	}
	throw new Error('Loopback port unavailable');
}

/** A GET to one loopback address with the Host header a browser would send, without following redirects. */
function get(address: string, port: number, path: string, host: string) {
	return new Promise<{ status: number; location?: string; body: string }>((resolve, reject) => {
		const request = httpRequest({ host: address, port, path, headers: { host } }, (response) => {
			let body = '';
			response.setEncoding('utf8').on('data', (chunk) => (body += chunk));
			response.on('end', () =>
				resolve({ status: response.statusCode ?? 0, location: response.headers.location, body }),
			);
		});
		request.once('error', reject).end();
	});
}

it.each([
	['feishu', 'accounts.feishu.cn', 'manual'],
	['feishu', 'accounts.feishu.cn', 'browser'],
	['lark', 'accounts.larksuite.com', 'manual'],
	['lark', 'accounts.larksuite.com', 'browser'],
] as const)('checks %s callback path/state for %s (%s launch)', async (domain, hostname, mode) => {
	const port = await availablePort();
	const base = `http://127.0.0.1:${port}`;
	const ready = Promise.withResolvers<string>();
	const open = vi.fn(async (url: string) => ready.resolve(url));
	const signal = new AbortController();
	const result = createNativeFeishuAuthorization(open)({
		domain,
		redirectUri: `${base}/callback`,
		appId: 'cli_fixture',
		scopes: ['offline_access', 'im:chat:read'],
		timeoutMs: 4000,
		signal: signal.signal,
		...(mode === 'manual' ? { manualLaunch: ready.resolve } : {}),
	});
	try {
		const start = await Promise.race([
			ready.promise,
			result.then(() => {
				throw new Error('No launch URL');
			}),
		]);
		expect(start).toBe(`${base}${new URL(start).pathname}`);
		expect(new URL(start).pathname).toMatch(/^\/start\/[\w-]{43}$/u);
		for (const path of ['/', '/start/', '/start/wrong']) {
			const denied = await fetch(`${base}${path}`, { redirect: 'manual' });
			expect(denied.status).toBe(404);
			expect(denied.headers.get('location')).toBeNull();
		}
		const launch = await fetch(start, { redirect: 'manual' });
		expect(launch.status).toBe(303);
		expect(launch.headers.get('cache-control')).toBe('no-store');
		expect(launch.headers.get('referrer-policy')).toBe('no-referrer');
		const replay = await fetch(start, { redirect: 'manual' });
		expect(replay.status).toBe(410);
		expect(replay.headers.get('location')).toBeNull();
		const authorization = new URL(launch.headers.get('location')!);
		expect(authorization.host).toBe(hostname);
		expect(authorization.pathname).toBe('/open-apis/authen/v1/authorize');
		expect(authorization.searchParams.get('scope')).toBe('offline_access im:chat:read');
		expect(authorization.searchParams.get('redirect_uri')).toBe(`${base}/callback`);
		expect(authorization.searchParams.get('code_challenge_method')).toBe('S256');
		const state = authorization.searchParams.get('state');
		expect(state).toMatch(/^[\w-]{43}$/u);
		expect(start).not.toContain(state!);
		expect(start).not.toContain(authorization.searchParams.get('code_challenge')!);
		const code = 'fixture-private-code';
		expect((await fetch(`${base}/other?state=${state}&code=${code}`)).status).toBe(404);
		expect((await fetch(`${base}/callback?state=wrong&code=${code}`)).status).toBe(400);
		expect((await fetch(`${base}/callback?state=${state}&state=${state}&code=${code}`)).status).toBe(400);
		expect((await fetch(`${base}/callback?state=${state}&code=${code}&code=${code}`)).status).toBe(400);
		const accepted = await fetch(`${base}/callback?state=${state}&code=${code}`);
		expect(accepted.status).toBe(200);
		expect(await accepted.text()).not.toContain(code);
		const grant = await result;
		expect(grant).toMatchObject({ code, redirectUri: `${base}/callback` });
		expect(authorization.searchParams.get('code_challenge')).toBe(
			createHash('sha256').update(grant.codeVerifier).digest('base64url'),
		);
		await expect(fetch(`${base}/callback?state=${state}&code=${code}`)).rejects.toThrow();
		if (mode === 'manual') expect(open).not.toHaveBeenCalled();
		else expect(open).toHaveBeenCalledExactlyOnceWith(start);
	} finally {
		signal.abort();
		await result.catch(() => undefined);
	}
});

it.each(['timeout', 'cancel'])('closes loopback on %s and does not surface the abort reason', async (mode) => {
	const port = await availablePort();
	const controller = new AbortController();
	const ready = Promise.withResolvers<void>();
	const open = vi.fn(async () => {});
	const result = createNativeFeishuAuthorization(open)({
		domain: 'feishu',
		appId: 'cli_fixture',
		redirectUri: `http://127.0.0.1:${port}/callback`,
		scopes: [],
		timeoutMs: mode === 'timeout' ? 500 : 4000,
		signal: controller.signal,
		manualLaunch: () => ready.resolve(),
	});
	await Promise.race([ready.promise, result]);
	if (mode === 'cancel') controller.abort('fixture-private-reason');
	await expect(result).rejects.toThrow(
		mode === 'timeout' ? /^Feishu authorization timed out$/u : /^Feishu authorization cancelled$/u,
	);
	await expect(fetch(`http://127.0.0.1:${port}/`, { redirect: 'manual' })).rejects.toThrow();
	expect(open).not.toHaveBeenCalled();
});

/** Start an authorization in manual mode and wait for its one-time launch URL. */
async function start(redirectUri: string, steps?: Parameters<typeof createNativeFeishuAuthorization>[1]) {
	const ready = Promise.withResolvers<string>();
	const controller = new AbortController();
	const result = createNativeFeishuAuthorization(vi.fn(async () => {}), steps)({
		domain: 'feishu',
		appId: 'cli_fixture',
		redirectUri,
		scopes: [],
		timeoutMs: 4000,
		signal: controller.signal,
		manualLaunch: ready.resolve,
	});
	result.catch(() => undefined);
	const launch = await Promise.race([
		ready.promise,
		result.then(() => {
			throw new Error('No launch URL');
		}),
	]);
	return { launch, result, controller };
}

it('lists the loopback addresses each callback host listens on', () => {
	expect(feishuLoopbackAddresses('127.0.0.1')).toEqual([{ address: '127.0.0.1', optional: false }]);
	expect(feishuLoopbackAddresses('[::1]')).toEqual([{ address: '::1', optional: false }]);
	expect(feishuLoopbackAddresses('localhost')).toEqual([
		{ address: '127.0.0.1', optional: false },
		{ address: '::1', optional: true },
	]);
});

it('serves a localhost callback on both loopbacks, checks the Host header and honours a custom path', async () => {
	const port = await availablePort();
	const host = `localhost:${port}`;
	const { launch, result, controller } = await start(`http://localhost:${port}/oauth/feishu`);
	try {
		const url = new URL(launch);
		expect(url.origin).toBe(`http://localhost:${port}`);
		// Another Host than the configured callback host is refused on either loopback, even the right address.
		for (const address of ['127.0.0.1', '::1']) {
			expect((await get(address, port, url.pathname, `127.0.0.1:${port}`)).status).toBe(400);
			expect((await get(address, port, url.pathname, `localhost:${port + 1}`)).status).toBe(400);
		}
		// The launch path is one-time whichever loopback the browser reaches.
		const launched = await get('::1', port, url.pathname, host);
		expect(launched.status).toBe(303);
		expect((await get('127.0.0.1', port, url.pathname, host)).status).toBe(410);
		const authorization = new URL(launched.location!);
		expect(authorization.searchParams.get('redirect_uri')).toBe(`http://localhost:${port}/oauth/feishu`);
		const state = authorization.searchParams.get('state')!;
		expect((await get('127.0.0.1', port, `/callback?state=${state}&code=c`, host)).status).toBe(404);
		expect((await get('127.0.0.1', port, `/oauth/feishu?state=wrong&code=c`, host)).status).toBe(400);
		expect((await get('127.0.0.1', port, `/oauth/feishu?state=${state}&code=fixture-code`, host)).status).toBe(200);
		await expect(result).resolves.toMatchObject({
			code: 'fixture-code',
			redirectUri: `http://localhost:${port}/oauth/feishu`,
		});
		for (const address of ['127.0.0.1', '::1']) await expect(get(address, port, '/', host)).rejects.toThrow();
	} finally {
		controller.abort();
	}
});

it('serves an [::1] callback on the IPv6 loopback only', async () => {
	const port = await availablePort();
	const { launch, result, controller } = await start(`http://[::1]:${port}/callback`);
	try {
		expect(new URL(launch).origin).toBe(`http://[::1]:${port}`);
		expect((await get('::1', port, new URL(launch).pathname, `[::1]:${port}`)).status).toBe(303);
		await expect(get('127.0.0.1', port, '/', `[::1]:${port}`)).rejects.toThrow();
	} finally {
		controller.abort();
		await result.catch(() => undefined);
	}
});

it('fails a localhost callback when the port is taken on ::1, leaving nothing listening', async () => {
	const port = await availablePort();
	const squatter = createServer((_request, response) => response.end('squatter'));
	await new Promise<void>((resolve) => squatter.listen(port, '::1', resolve));
	try {
		const ready = vi.fn();
		const attempt = createNativeFeishuAuthorization(vi.fn(async () => {}))({
			domain: 'feishu',
			appId: 'cli_fixture',
			redirectUri: `http://localhost:${port}/callback`,
			scopes: [],
			timeoutMs: 4000,
			signal: new AbortController().signal,
			manualLaunch: ready,
		});
		await expect(attempt).rejects.toThrow(/^Unable to listen on the Feishu loopback port$/u);
		expect(ready).not.toHaveBeenCalled();
		await expect(get('127.0.0.1', port, '/', `localhost:${port}`)).rejects.toThrow();
	} finally {
		await new Promise<void>((resolve) => squatter.close(() => resolve()));
	}
});

it('serves a localhost callback on 127.0.0.1 alone when the host has no IPv6 loopback', async () => {
	const port = await availablePort();
	const listen = vi.fn(async (server: import('node:http').Server, address: string, at: number) => {
		if (address === '::1') throw Object.assign(new Error('fixture: no IPv6'), { code: 'EADDRNOTAVAIL' });
		await new Promise<void>((resolve) => server.listen(at, address, resolve));
	});
	const { launch, result, controller } = await start(`http://localhost:${port}/callback`, { listen });
	try {
		expect(listen.mock.calls.map(([, address]) => address)).toEqual(['127.0.0.1', '::1']);
		expect((await get('127.0.0.1', port, new URL(launch).pathname, `localhost:${port}`)).status).toBe(303);
	} finally {
		controller.abort();
		await result.catch(() => undefined);
	}
	// Any other failure on ::1 stops it; so does any failure on 127.0.0.1.
	for (const failing of ['::1', '127.0.0.1']) {
		const refused = vi.fn(async (server: import('node:http').Server, address: string, at: number) => {
			if (address === failing) throw Object.assign(new Error('fixture: denied'), { code: 'EACCES' });
			await new Promise<void>((resolve) => server.listen(at, address, resolve));
		});
		await expect(start(`http://localhost:${port}/callback`, { listen: refused })).rejects.toThrow(
			/^Unable to listen on the Feishu loopback port$/u,
		);
		await expect(get('127.0.0.1', port, '/', `localhost:${port}`)).rejects.toThrow();
	}
});

it('refuses a redirect URI it cannot serve before listening', async () => {
	for (const redirectUri of ['http://example.com:9999/callback', 'http://LOCALHOST:9999/callback', 'http://localhost:9999']) {
		const listen = vi.fn();
		await expect(
			createNativeFeishuAuthorization(vi.fn(), { listen })({
				domain: 'feishu',
				appId: 'cli_fixture',
				redirectUri,
				scopes: [],
				timeoutMs: 1000,
				signal: new AbortController().signal,
			}),
		).rejects.toThrow(/^Invalid Feishu redirect URI$/u);
		expect(listen).not.toHaveBeenCalled();
	}
});
