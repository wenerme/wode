import { spawn } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createFeishuAuthorizationUrl } from '@wener/client/feishu/server';
import { parseFeishuLoopbackRedirect } from '@wener/common/service/feishu';
import type { FeishuAuthorizationHost } from '../commands/feishu-auth';

/** How the loopback listeners are started; tests replace `listen` to stand in for a host without IPv6. */
export interface NativeFeishuAuthorizationSteps {
	listen?: (server: Server, address: string, port: number, signal: AbortSignal) => Promise<void>;
}

/** Errors that mean the host has no such loopback address at all, so no browser can reach it there either. */
const ADDRESS_UNAVAILABLE = new Set(['EADDRNOTAVAIL', 'EAFNOSUPPORT']);

/** Listen, or fail with the listen error; the signal closes the server (the caller races it with the session). */
const listenOn = (server: Server, address: string, port: number, signal: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		const failed = (error: Error) => {
			server.off('listening', listening);
			reject(error);
		};
		const listening = () => {
			server.off('error', failed);
			resolve();
		};
		server.once('error', failed).once('listening', listening);
		server.listen({ host: address, port, signal });
	});

/**
 * The addresses to listen on for a redirect host, each required or not. `localhost` may resolve to either loopback in
 * a browser, so both are served: 127.0.0.1 must listen; ::1 may be missing only when the host has no IPv6 loopback at
 * all (then no browser reaches it either). Any other failure, such as the port taken on ::1 by another process that
 * could receive the callback, stops the login.
 */
export function feishuLoopbackAddresses(host: '127.0.0.1' | 'localhost' | '[::1]') {
	if (host === '[::1]') return [{ address: '::1', optional: false }];
	return host === 'localhost'
		? [
				{ address: '127.0.0.1', optional: false },
				{ address: '::1', optional: true },
			]
		: [{ address: '127.0.0.1', optional: false }];
}

export function createNativeFeishuAuthorization(
	openBrowser: (url: string) => Promise<void> = openSystemBrowser,
	steps: NativeFeishuAuthorizationSteps = {},
): FeishuAuthorizationHost {
	const listen = steps.listen ?? listenOn;
	return async ({ domain, appId, redirectUri: requested, scopes, timeoutMs, signal, manualLaunch }) => {
		if (signal.aborted) throw new Error('Feishu authorization cancelled');
		// Checked again here: only a loopback callback this host serves is ever listened on or sent to Feishu.
		const redirect = parseFeishuLoopbackRedirect(requested);
		if (!redirect || redirect.uri !== requested) throw new Error('Invalid Feishu redirect URI');
		const { host, port, path: callbackPath, uri: redirectUri } = redirect;
		const state = randomBytes(32).toString('base64url');
		const launchPath = `/start/${randomBytes(32).toString('base64url')}`;
		const codeVerifier = randomBytes(32).toString('base64url');
		const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
		const origin = `http://${host}:${port}`;
		const authorization = createFeishuAuthorizationUrl({ domain, appId, redirectUri, state, codeChallenge, scopes });
		const deadline = AbortSignal.timeout(timeoutMs);
		const wait = AbortSignal.any([signal, deadline]);
		let completed = false;
		let launched = false;
		const callback = Promise.withResolvers<string>();
		// Settled from listeners that may fire after the login gave up; never an unhandled rejection.
		callback.promise.catch(() => undefined);
		const cancel = () =>
			callback.reject(
				new Error(
					deadline.aborted && !signal.aborted ? 'Feishu authorization timed out' : 'Feishu authorization cancelled',
				),
			);
		const handle = (request: IncomingMessage, response: ServerResponse) => {
			response.setHeader('Cache-Control', 'no-store');
			response.setHeader('Referrer-Policy', 'no-referrer');
			response.setHeader('Content-Type', 'text/plain; charset=utf-8');
			response.setHeader('Connection', 'close');
			const reply = (status: number, text: string) => {
				response.statusCode = status;
				response.end(text);
			};
			const target = request.url;
			// The Host header must name the configured callback host, whichever loopback the connection came in on.
			if (request.method !== 'GET' || request.headers.host !== `${host}:${port}` || !target) {
				reply(400, 'Invalid authorization request.');
				return;
			}
			if (completed || wait.aborted) {
				reply(410, 'This authorization session is closed.');
				return;
			}
			if (target === launchPath) {
				if (launched) {
					reply(410, 'This authorization link has already been used.');
					return;
				}
				launched = true;
				response.setHeader('Location', authorization.href);
				reply(303, 'Continue to Feishu.');
				return;
			}
			if (target.split('?', 1)[0] !== callbackPath) {
				reply(404, 'Not found.');
				return;
			}
			const params = new URLSearchParams(target.slice(callbackPath.length));
			const states = params.getAll('state');
			const received = Buffer.from(states[0] ?? '');
			const expected = Buffer.from(state);
			if (states.length !== 1 || received.length !== expected.length || !timingSafeEqual(received, expected)) {
				reply(400, 'Invalid authorization state.');
				return;
			}
			const codes = params.getAll('code');
			if (codes.length === 0 && params.getAll('error').length === 1) {
				completed = true;
				response.statusCode = 400;
				response.end('Feishu authorization was not granted.', () =>
					callback.reject(new Error('Feishu authorization was not granted')),
				);
				return;
			}
			if (
				params.has('error') ||
				codes.length !== 1 ||
				codes[0].length > 4096 ||
				/[^\x21-\x7e]/u.test(codes[0]) ||
				!codes[0]
			) {
				reply(400, 'Invalid authorization callback.');
				return;
			}
			completed = true;
			response.end('Authorization callback received. Return to the terminal.', () => callback.resolve(codes[0]));
		};
		const servers: Server[] = [];
		wait.addEventListener('abort', cancel, { once: true });
		try {
			for (const { address, optional } of feishuLoopbackAddresses(host)) {
				const server = createServer({ maxHeaderSize: 8192, requestTimeout: 5000, headersTimeout: 5000 }, handle);
				servers.push(server);
				try {
					await Promise.race([listen(server, address, port, wait), callback.promise]);
				} catch (error) {
					if (wait.aborted) throw error;
					servers.pop();
					const code = (error as { code?: unknown } | undefined)?.code;
					if (optional && typeof code === 'string' && ADDRESS_UNAVAILABLE.has(code)) continue;
					throw new Error('Unable to listen on the Feishu loopback port');
				}
				server.on('error', () => callback.reject(new Error('Unable to listen on the Feishu loopback port')));
			}
			void Promise.resolve()
				.then(() => {
					if (!wait.aborted) return (manualLaunch ?? openBrowser)(`${origin}${launchPath}`);
				})
				.catch(() => callback.reject(new Error('Unable to open Feishu authorization; try --no-browser')));
			const code = await callback.promise;
			return { code, redirectUri, codeVerifier };
		} finally {
			wait.removeEventListener('abort', cancel);
			await Promise.all(
				servers.map(
					(server) =>
						new Promise<void>((resolve) => {
							server.close(() => resolve());
							server.closeAllConnections();
						}),
				),
			);
		}
	};
}

function openSystemBrowser(url: string): Promise<void> {
	const [command, ...args] =
		process.platform === 'darwin'
			? ['open', url]
			: process.platform === 'win32'
				? ['rundll32.exe', 'url.dll,FileProtocolHandler', url]
				: ['xdg-open', url];
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { stdio: 'ignore' });
		child.once('error', reject);
		child.once('exit', (code) => (code === 0 ? resolve() : reject(new Error('Browser launch failed'))));
		child.unref();
	});
}
