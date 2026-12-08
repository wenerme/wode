import { expect, it, vi } from 'vitest';
import { createTelegramMtprotoTerminal } from './telegram-mtproto-terminal';

const render = vi.hoisted(() => vi.fn(async () => 'Fixture QR'));
vi.mock('qrcode', () => ({ default: { toString: render } }));

it('renders a QR challenge only into the checked stderr terminal', async () => {
	const input = process.stdin;
	const output = process.stderr;
	const inputTTY = Object.getOwnPropertyDescriptor(input, 'isTTY');
	const outputTTY = Object.getOwnPropertyDescriptor(output, 'isTTY');
	const write = vi.spyOn(output, 'write').mockReturnValue(true);
	try {
		Object.defineProperty(input, 'isTTY', { configurable: true, value: true });
		Object.defineProperty(output, 'isTTY', { configurable: true, value: false });
		const terminal = createTelegramMtprotoTerminal();
		const url = 'tg://login?token=fixture';
		const { signal } = new AbortController();
		await expect(terminal.showQr(url, Date.now() + 30_000, signal)).rejects.toThrow('interactive terminal');
		expect(render).not.toHaveBeenCalled();
		expect(write).not.toHaveBeenCalled();

		Object.defineProperty(output, 'isTTY', { configurable: true, value: true });
		await terminal.showQr(url, Date.now() + 30_000, signal);
		expect(render).toHaveBeenCalledExactlyOnceWith(url, { type: 'terminal', small: true });
		expect(write).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('Fixture QR'));
		for (const [text] of write.mock.calls) expect(text).not.toContain(url);
	} finally {
		write.mockRestore();
		if (inputTTY) Object.defineProperty(input, 'isTTY', inputTTY);
		else Reflect.deleteProperty(input, 'isTTY');
		if (outputTTY) Object.defineProperty(output, 'isTTY', outputTTY);
		else Reflect.deleteProperty(output, 'isTTY');
	}
});
