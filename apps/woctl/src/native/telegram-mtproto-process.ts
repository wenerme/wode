import { fork } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { TelegramMtprotoAuthPorts, TelegramMtprotoIdentity } from '../commands/telegram-mtproto';

type Client = TelegramMtprotoAuthPorts['client'];
type Login = Parameters<Client['login']>[0];
type Whoami = Parameters<Client['whoami']>[0];
type LoginResult = Awaited<ReturnType<Client['login']>>;

export type TelegramMtprotoWorkerRequest =
	| { op: 'login'; apiId: number; apiHash: string }
	| { op: 'whoami'; apiId: number; apiHash: string; session: string }
	| { op: 'answer'; id: number; value?: string };
export type TelegramMtprotoWorkerResponse =
	| { op: 'qr'; id: number; url: string }
	| { op: 'password'; id: number }
	| { op: 'identity'; result: TelegramMtprotoIdentity }
	| { op: 'session'; result: LoginResult }
	| { op: 'error' };

function getModuleUrl(): URL {
	return typeof __filename === 'string' ? pathToFileURL(__filename) : new URL(import.meta.url);
}

function resolveWorker(): URL {
	const moduleUrl = getModuleUrl();
	return new URL(moduleUrl.pathname.endsWith('.ts') ? './telegram-mtproto-worker.ts' : './telegram-mtproto-worker.js', moduleUrl);
}

export function createTelegramMtprotoProcessClient(worker?: URL): Client {
	return {
		login: (input) => run(worker ?? resolveWorker(), 'login', input),
		whoami: (input) => run(worker ?? resolveWorker(), 'whoami', input),
	};
}

function run(worker: URL, op: 'login', input: Login): Promise<LoginResult>;
function run(worker: URL, op: 'whoami', input: Whoami): Promise<TelegramMtprotoIdentity>;
async function run(worker: URL, op: 'login' | 'whoami', input: Login | Whoami): Promise<LoginResult | TelegramMtprotoIdentity> {
	const { apiId, apiHash } = input;
	const signal = op === 'login' ? input.signal : AbortSignal.any([input.signal, AbortSignal.timeout(20_000)]);
	signal.throwIfAborted();
	const source = worker.pathname.endsWith('.ts');
	const child = fork(fileURLToPath(worker), [], {
		// Credentials travel only on IPC. Never inherit TELEGRAM_API_HASH or preload hooks.
		env: {}, execArgv: source ? ['--import', pathToFileURL(createRequire(getModuleUrl()).resolve('tsx')).href] : [],
		stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
	});
	const closed = new Promise<void>((resolve) => child.once('close', () => resolve()));
	let abort: (() => void) | undefined;
	let active = true;
	const send = (message: TelegramMtprotoWorkerRequest) => new Promise<void>((resolve, reject) => {
		child.send(message, (error) => error ? reject(new Error('Telegram MTProto worker disconnected')) : resolve());
	});
	try {
		return await new Promise<LoginResult | TelegramMtprotoIdentity>((resolve, reject) => {
			abort = () => reject(signal.reason);
			signal.addEventListener('abort', abort, { once: true });
			if (signal.aborted) abort();
			const fail = () => reject(new Error('Telegram MTProto worker failed'));
			child.on('error', fail);
			child.once('exit', fail);
			let prompting = false;
			child.on('message', (message: TelegramMtprotoWorkerResponse) => {
				if (!active || signal.aborted) return;
				if (!message || typeof message !== 'object') return fail();
				if (message.op === 'session' && op === 'login') return resolve(message.result);
				if (message.op === 'identity' && op === 'whoami') return resolve(message.result);
				if (!('onQr' in input) || (message.op !== 'qr' && message.op !== 'password')) return fail();
				void (async () => {
					let value: string | undefined;
					if (message.op === 'qr') {
						if (!prompting) await input.onQr(message.url);
					} else {
						if (prompting) throw new Error('Concurrent Telegram password prompts');
						prompting = true;
						try { value = await input.password(); }
						finally { prompting = false; }
					}
					if (active && !signal.aborted) await send({ op: 'answer', id: message.id, value });
				})().catch(fail);
			});
			if (!signal.aborted) void send(op === 'login'
				? { op, apiId, apiHash }
				: { op, apiId, apiHash, session: (input as Whoami).session }).catch(fail);
		});
	} finally {
		active = false;
		if (abort) signal.removeEventListener('abort', abort);
		// The QR library's timer is not cancellable. Reap the dedicated child on every path.
		child.kill('SIGKILL');
		await closed;
	}
}
