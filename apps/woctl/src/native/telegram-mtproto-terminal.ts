import { emitKeypressEvents, type Key } from 'node:readline';
import { CliUsageError } from '@wener/common/cli';
import type { TelegramMtprotoAuthPorts } from '../commands/telegram-mtproto';

export function createTelegramMtprotoTerminal(): TelegramMtprotoAuthPorts['terminal'] {
	return {
		isInteractive: () => Boolean(process.stdin.isTTY && process.stderr.isTTY),
		async showQr(url, signal) {
			if (!/^tg:\/\/login\?token=[A-Za-z0-9_-]{1,512}$/u.test(url)) throw new CliUsageError('Invalid Telegram QR login challenge');
			const output = process.stderr;
			if (!process.stdin.isTTY || !output.isTTY) throw new CliUsageError('Telegram QR login requires an interactive terminal on stdin and stderr');
			signal.throwIfAborted();
			const { default: qrcode } = await import('qrcode');
			const qr = await qrcode.toString(url, { type: 'terminal', small: true });
			signal.throwIfAborted();
			output.write(`In Telegram, open Settings > Devices > Link Desktop Device, then scan this code.\n${qr}\n`);
		},
		password: readPassword,
	};
}

async function readPassword(signal: AbortSignal): Promise<string> {
	const input = process.stdin;
	const output = process.stderr;
	if (!input.isTTY || !output.isTTY) throw new CliUsageError('Telegram two-step verification requires a terminal');
	signal.throwIfAborted();
	const wasRaw = input.isRaw;
	const wasFlowing = input.readableFlowing;
	let abort: (() => void) | undefined;
	let keypress: ((text: string | undefined, key: Key) => void) | undefined;
	let end: (() => void) | undefined;
	const characters: string[] = [];
	try {
		input.setRawMode(true);
		emitKeypressEvents(input);
		output.write('Telegram two-step verification password (hidden): ');
		return await new Promise<string>((resolve, reject) => {
			abort = () => reject(signal.reason);
			end = () => reject(new CliUsageError('Telegram password input closed'));
			keypress = (text, key) => {
				if (key.ctrl && (key.name === 'c' || key.name === 'd')) return end!();
				if (key.name === 'return' || key.name === 'enter') return resolve(characters.join(''));
				if (key.name === 'backspace') { characters.pop(); return; }
				if (text && !key.ctrl && !key.meta && !/[\p{Cc}]/u.test(text)) {
					characters.push(...text);
					if (characters.length > 1024) reject(new CliUsageError('Telegram password input is too long'));
				}
			};
			signal.addEventListener('abort', abort, { once: true });
			input.once('end', end);
			input.on('keypress', keypress);
			if (signal.aborted) abort();
			else input.resume();
		});
	} finally {
		if (keypress) input.removeListener('keypress', keypress);
		if (end) input.removeListener('end', end);
		if (abort) signal.removeEventListener('abort', abort);
		input.setRawMode(wasRaw);
		if (!wasFlowing) input.pause();
		characters.fill('');
		output.write('\n');
	}
}
