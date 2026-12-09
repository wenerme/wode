import { emitKeypressEvents, type Key } from 'node:readline';
import { stripVTControlCharacters } from 'node:util';
import type { TelegramMtprotoPasswordPrompt } from '@wener/client/telegram/mtproto';
import { CliUsageError } from '@wener/common/cli';
import { type TelegramMtprotoAuthPorts, TelegramMtprotoInputCancelled } from '../commands/telegram-mtproto';

export function createTelegramMtprotoTerminal(): TelegramMtprotoAuthPorts['terminal'] {
	let frame: { lines: number; columns: number; rows: number } | undefined;
	const clearQr = () => {
		const output = process.stderr;
		if (frame && output.isTTY && output.columns === frame.columns && output.rows === frame.rows)
			output.write(`\x1b[${frame.lines}A\r\x1b[J`);
		frame = undefined;
	};
	return {
		isInteractive: () => Boolean(process.stdin.isTTY && process.stderr.isTTY),
		async showQr(url, expiresAt, signal) {
			if (!/^tg:\/\/login\?token=[A-Za-z0-9_-]{1,512}$/u.test(url))
				throw new CliUsageError('Invalid Telegram QR login challenge');
			const output = process.stderr;
			if (!process.stdin.isTTY || !output.isTTY)
				throw new CliUsageError('Telegram QR login requires an interactive terminal on stdin and stderr');
			signal.throwIfAborted();
			const { default: qrcode } = await import('qrcode');
			const qr = await qrcode.toString(url, { type: 'terminal', small: true });
			signal.throwIfAborted();
			clearQr();
			const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
			const text = `In Telegram: Settings > Devices > Link Desktop Device\nScan the latest code (expires in about ${remaining}s).\n${qr}${qr.endsWith('\n') ? '' : '\n'}`;
			output.write(text);
			const lines = stripVTControlCharacters(text).slice(0, -1).split('\n');
			const { columns, rows } = output;
			if (process.env.TERM !== 'dumb' && lines.length < rows && lines.every((line) => line.length < columns))
				frame = { lines: lines.length, columns, rows };
		},
		clearQr,
		password: (prompt, signal) => {
			clearQr();
			return readPassword(prompt, signal);
		},
	};
}

async function readPassword({ hint, attempt }: TelegramMtprotoPasswordPrompt, signal: AbortSignal): Promise<string> {
	const input = process.stdin;
	const output = process.stderr;
	if (!input.isTTY || !output.isTTY) throw new CliUsageError('Telegram two-step verification requires a terminal');
	signal.throwIfAborted();
	const wasRaw = input.isRaw;
	const wasFlowing = input.readableFlowing;
	let rawChanged = false;
	let prompted = false;
	let abort: (() => void) | undefined;
	let keypress: ((text: string | undefined, key: Key) => void) | undefined;
	let end: (() => void) | undefined;
	const characters: string[] = [];
	try {
		input.setRawMode(true);
		rawChanged = true;
		emitKeypressEvents(input);
		const safeHint = hint
			?.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
			.trim()
			.slice(0, 120);
		if (attempt > 1) output.write('Password not accepted. Try again.\n');
		if (safeHint) output.write(`Password hint: ${safeHint}\n`);
		output.write('Telegram two-step verification password (hidden): ');
		prompted = true;
		return await new Promise<string>((resolve, reject) => {
			abort = () => reject(signal.reason);
			end = () => reject(new CliUsageError('Telegram password input closed'));
			keypress = (text, key) => {
				if (key.ctrl && key.name === 'c') return reject(new TelegramMtprotoInputCancelled());
				if (key.ctrl && key.name === 'd') return end!();
				if (key.name === 'return' || key.name === 'enter') {
					if (characters.length) resolve(characters.join(''));
					return;
				}
				if (key.name === 'backspace') {
					characters.pop();
					return;
				}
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
		if (rawChanged) {
			try {
				input.setRawMode(wasRaw);
			} catch {
				/* The terminal may have closed; preserve the prompt result or error. */
			}
			if (!wasFlowing) input.pause();
		}
		characters.fill('');
		if (prompted) output.write('\n');
	}
}
