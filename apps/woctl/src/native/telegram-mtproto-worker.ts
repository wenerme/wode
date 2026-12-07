import { getTelegramMtprotoIdentity, loginTelegramMtproto } from '@wener/client/telegram/mtproto';
import type { TelegramMtprotoWorkerRequest, TelegramMtprotoWorkerResponse } from './telegram-mtproto-process';

type Prompt = Extract<TelegramMtprotoWorkerResponse, { op: 'qr' | 'password' }>;

if (process.send) {
	process.once('disconnect', () => process.exit(1));
	const send = process.send.bind(process);
	let sequence = 0;
	let started = false;
	const pending = new Map<number, (value: string) => void>();
	const request = (message: Omit<Extract<Prompt, { op: 'qr' }>, 'id'> | { op: 'password' }) => new Promise<string>((resolve) => {
		const id = ++sequence;
		pending.set(id, resolve);
		send({ ...message, id });
	});
	process.on('message', (message: TelegramMtprotoWorkerRequest) => {
		if (message.op === 'answer') {
			pending.get(message.id)?.(message.value ?? '');
			pending.delete(message.id);
			return;
		}
		if (started) return;
		started = true;
		const operation = message.op === 'login'
			? loginTelegramMtproto({ apiId: message.apiId, apiHash: message.apiHash,
				onQr: async (url) => { await request({ op: 'qr', url }); }, password: () => request({ op: 'password' }) })
				.then((result): TelegramMtprotoWorkerResponse => ({ op: 'session', result }))
			: getTelegramMtprotoIdentity(message).then((result): TelegramMtprotoWorkerResponse => ({ op: 'identity', result }));
		void operation.then((result) => send(result), () => send({ op: 'error' }));
	});
}
