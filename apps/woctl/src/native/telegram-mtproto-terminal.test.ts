import { PassThrough } from 'node:stream';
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

function fakePasswordTerminal() {
	const setRawMode = vi.fn<(raw: boolean) => void>();
	const input = Object.assign(new PassThrough(), { isTTY: true, isRaw: false, setRawMode });
	const stdin = Object.getOwnPropertyDescriptor(process, 'stdin')!;
	const output = process.stderr;
	const outputTTY = Object.getOwnPropertyDescriptor(output, 'isTTY');
	Object.defineProperty(process, 'stdin', { configurable: true, value: input });
	Object.defineProperty(output, 'isTTY', { configurable: true, value: true });
	const write = vi.spyOn(output, 'write').mockReturnValue(true);
	return {
		setRawMode,
		write,
		restore() {
			write.mockRestore();
			Object.defineProperty(process, 'stdin', stdin);
			if (outputTTY) Object.defineProperty(output, 'isTTY', outputTTY);
			else Reflect.deleteProperty(output, 'isTTY');
			input.destroy();
		},
	};
}

it('does not restore raw mode or print a newline if enabling raw mode failed', async () => {
	const terminal = fakePasswordTerminal();
	const failure = new Error('Unable to enable raw mode');
	terminal.setRawMode.mockImplementationOnce(() => {
		throw failure;
	});
	try {
		await expect(createTelegramMtprotoTerminal().password({ attempt: 1 }, new AbortController().signal)).rejects.toBe(
			failure,
		);
		expect(terminal.setRawMode).toHaveBeenCalledExactlyOnceWith(true);
		expect(terminal.write).not.toHaveBeenCalled();
	} finally {
		terminal.restore();
	}
});

it('preserves password cancellation and ends the prompt if restoring raw mode fails', async () => {
	const terminal = fakePasswordTerminal();
	terminal.setRawMode.mockImplementation((raw) => {
		if (!raw) throw new Error('Terminal closed');
	});
	try {
		const controller = new AbortController();
		const result = createTelegramMtprotoTerminal().password({ attempt: 1 }, controller.signal);
		const cancelled = new Error('Command cancelled');
		controller.abort(cancelled);
		await expect(result).rejects.toBe(cancelled);
		expect(terminal.setRawMode.mock.calls).toEqual([[true], [false]]);
		expect(terminal.write.mock.calls).toEqual([['Telegram two-step verification password (hidden): '], ['\n']]);
	} finally {
		terminal.restore();
	}
});
