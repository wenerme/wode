import { TelegramMtprotoError } from '@wener/client/telegram/mtproto';
import { CliUsageError } from '@wener/common/cli';
import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createCli } from '../createCli';
import {
	createTelegramMtprotoCommand,
	type TelegramMtprotoAuthPorts,
	TelegramMtprotoInputCancelled,
} from './telegram-mtproto';

const apiHash = 'f'.repeat(32);
const qr = 'tg://login?token=fixture';
const expires = 1_800_000_000_000;
const identity = { id: '30000000000001', username: 'fixture' };
const session = 'fixture-private-session';

function fixture() {
	const data = new Map<string, string>();
	const secrets = {
		get: vi.fn(async ({ name }: { name: string }) => data.get(name) ?? null),
		create: vi.fn(async ({ name }: { name: string }, value: string) => {
			if (data.has(name)) throw new Error('Item already exists');
			data.set(name, value);
		}),
		delete: vi.fn(async ({ name }: { name: string }) => data.delete(name)),
	};
	const client = {
		login: vi.fn<TelegramMtprotoAuthPorts['client']['login']>(async (input) => {
			await input.onQr(qr, expires);
			await input.password({ attempt: 1 });
			return { session, identity };
		}),
		whoami: vi.fn<TelegramMtprotoAuthPorts['client']['whoami']>(async () => identity),
	};
	const terminal = {
		isInteractive: vi.fn(() => true),
		showQr: vi.fn<TelegramMtprotoAuthPorts['terminal']['showQr']>(async () => {}),
		password: vi.fn(async () => 'fixture-password'),
	};
	const config = createMemoryCliConfigStore({});
	const load = vi.spyOn(config, 'load');
	const save = vi.spyOn(config, 'save');
	const getEnv = vi.fn((name: string) =>
		name === 'TELEGRAM_API_ID' ? '1234' : name === 'TELEGRAM_API_HASH' ? apiHash : undefined,
	);
	const cli = createCli({ config, getEnv, commands: [createTelegramMtprotoCommand({ secrets, client, terminal })] });
	const stdout: string[] = [];
	const stderr: string[] = [];
	const abort = new AbortController();
	const io = {
		signal: abort.signal,
		stdout: (value: string) => stdout.push(value),
		stderr: (value: string) => stderr.push(value),
	};
	return { cli, io, abort, data, client, secrets, terminal, getEnv, load, save, stdout, stderr };
}

it('stores a verified QR login by profile and uses it for whoami without reading the environment again', async () => {
	const f = fixture();
	await f.cli.executeLine('tg auth status --profile work --json', f.io);
	await f.cli.executeLine('tg --profile work auth login --json', f.io);
	await f.cli.executeLine('tg auth status --profile work --json', f.io);
	f.getEnv.mockClear();
	await f.cli.executeLine('tg whoami --profile work --json', f.io);
	expect(f.stdout.map((value) => JSON.parse(value))).toEqual([
		{ profile: 'work', stored: false },
		{ profile: 'work', stored: true, identity },
		{ profile: 'work', stored: true, valid: true },
		identity,
	]);
	expect(f.terminal.showQr).toHaveBeenCalledExactlyOnceWith(qr, expires, expect.any(AbortSignal));
	expect(f.stderr).toEqual([]);
	expect(f.client.login).toHaveBeenCalledOnce();
	expect(f.client.whoami).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ apiId: 1234, apiHash, session }));
	expect(f.secrets.create).toHaveBeenCalledExactlyOnceWith(
		{ service: 'woctl.telegram.mtproto', name: 'work' },
		f.data.get('work'),
		expect.anything(),
	);
	expect(f.getEnv.mock.calls).toEqual([['TELEGRAM_PROXY_URL']]);
	expect(f.load).not.toHaveBeenCalled();
	expect(f.save).not.toHaveBeenCalled();
	for (const secret of [qr, apiHash, session, 'fixture-password'])
		expect([...f.stdout, ...f.stderr].join('')).not.toContain(secret);
});

it('does not touch credentials or connect for help, invalid arguments, or login without a TTY', async () => {
	const f = fixture();
	await f.cli.executeLine('tg auth login --help', f.io);
	await expect(f.cli.executeLine('tg auth login --profile ../invalid', f.io)).rejects.toThrow(
		'Invalid Telegram profile',
	);
	await expect(f.cli.executeLine('tg auth login --timeout 0', f.io)).rejects.toThrow('--timeout');
	f.terminal.isInteractive.mockReturnValue(false);
	await expect(f.cli.executeLine('tg auth login', f.io)).rejects.toThrow('interactive terminal');
	expect(f.getEnv).not.toHaveBeenCalled();
	expect(f.secrets.get).not.toHaveBeenCalled();
	expect(f.client.login).not.toHaveBeenCalled();
});

it('refuses to replace a saved profile and forgets locally only after confirmation', async () => {
	const f = fixture();
	f.data.set('default', 'existing');
	await expect(f.cli.executeLine('tg auth login', f.io)).rejects.toThrow('already exists');
	await expect(f.cli.executeLine('tg auth forget', f.io)).rejects.toThrow('requires --yes');
	expect(f.secrets.delete).not.toHaveBeenCalled();
	await f.cli.executeLine('tg auth forget --yes --json', f.io);
	expect(JSON.parse(f.stdout.at(-1)!)).toEqual({ profile: 'default', removed: true });
	await expect(f.cli.executeLine('tg whoami', f.io)).rejects.toThrow('No Telegram session');
	expect(f.client.login).not.toHaveBeenCalled();
	expect(f.client.whoami).not.toHaveBeenCalled();
});

it('sanitizes login errors, ends authentication prompts, and does not persist after failure or abort', async () => {
	const f = fixture();
	let signal: AbortSignal | undefined;
	f.client.login.mockImplementationOnce(async (input) => {
		signal = input.signal;
		throw new Error(session);
	});
	await expect(f.cli.executeLine('tg auth login', f.io)).rejects.toThrow(/^Telegram QR login failed$/u);
	expect(signal?.aborted).toBe(true);
	f.client.login.mockImplementationOnce(async () => {
		f.abort.abort(new Error('Command cancelled'));
		return { session, identity };
	});
	const cancelled = f.cli.executeLine('tg auth login', f.io);
	await expect(cancelled).rejects.toThrow('Telegram authorized a device, but local session storage was not confirmed');
	await expect(cancelled).rejects.not.toBeInstanceOf(CliUsageError);
	expect(f.abort.signal.aborted).toBe(true);
	expect(f.secrets.create).not.toHaveBeenCalled();
});

it('persists an authorized session returned at the login deadline using only the caller signal', async () => {
	const f = fixture();
	const deadline = new AbortController();
	const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(deadline.signal);
	f.client.login.mockImplementationOnce(async ({ signal }) => {
		deadline.abort(new DOMException('Timed out', 'TimeoutError'));
		expect(signal.aborted).toBe(true);
		return { session, identity };
	});
	try {
		await expect(f.cli.executeLine('tg auth login --timeout 1 --json', f.io)).resolves.toMatchObject({ exitCode: 0 });
		expect(timeout).toHaveBeenCalledWith(1_000);
		expect(f.secrets.create).toHaveBeenCalledExactlyOnceWith(
			{ service: 'woctl.telegram.mtproto', name: 'default' },
			JSON.stringify({ version: 1, apiId: 1234, apiHash, session }),
			{ signal: f.abort.signal },
		);
		expect(f.abort.signal.aborted).toBe(false);
		expect(f.stdout.map((value) => JSON.parse(value))).toEqual([{ profile: 'default', stored: true, identity }]);
		expect(f.stderr).toEqual([]);
	} finally {
		timeout.mockRestore();
	}
});

it.each([
	{
		displayedQr: false,
		message: 'Timed out before a Telegram QR code could be displayed; check network access and proxy settings',
	},
	{ displayedQr: true, message: 'Telegram QR login timed out' },
])('reports a login timeout as a runtime failure (QR displayed: $displayedQr)', async ({ displayedQr, message }) => {
	const f = fixture();
	const deadline = new AbortController();
	const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(deadline.signal);
	f.client.login.mockImplementationOnce(async (input) => {
		if (displayedQr) await input.onQr(qr, expires);
		deadline.abort(new DOMException('Timed out', 'TimeoutError'));
		input.signal.throwIfAborted();
		throw new Error('Expected the login deadline to abort the SDK call');
	});
	try {
		const result = f.cli.executeLine('tg auth login --timeout 1', f.io);
		await expect(result).rejects.toThrow(message);
		await expect(result).rejects.not.toBeInstanceOf(CliUsageError);
		expect(f.abort.signal.aborted).toBe(false);
		expect(f.secrets.create).not.toHaveBeenCalled();
		expect(f.stderr).toEqual(displayedQr ? [expect.stringMatching(/may have authorized a device/u)] : []);
	} finally {
		timeout.mockRestore();
	}
});

it('does not save a malformed session returned after login', async () => {
	const f = fixture();
	f.client.login.mockResolvedValueOnce({ session: ' ', identity });
	const result = f.cli.executeLine('tg auth login', f.io);
	await expect(result).rejects.toThrow(/local session storage was not confirmed.*Settings > Devices/u);
	await expect(result).rejects.not.toBeInstanceOf(CliUsageError);
	expect(f.secrets.create).not.toHaveBeenCalled();
});

it('reports the remote device if saving a completed login fails and does not remove an existing profile', async () => {
	const f = fixture();
	f.secrets.create.mockImplementationOnce(async () => {
		f.data.set('default', 'session-from-another-invocation');
		throw new Error(session);
	});
	const result = f.cli.executeLine('tg auth login', f.io);
	await expect(result).rejects.toThrow(/local session storage was not confirmed.*Settings > Devices/u);
	await expect(result).rejects.not.toBeInstanceOf(CliUsageError);
	expect(f.abort.signal.aborted).toBe(false);
	expect(f.stdout).toEqual([]);
	expect(f.data.get('default')).toBe('session-from-another-invocation');
	expect(f.secrets.delete).not.toHaveBeenCalled();
});

it('warns that a displayed QR may have authorized a device when cancelled before a result', async () => {
	const f = fixture();
	f.client.login.mockImplementationOnce(async (input) => {
		await input.onQr(qr, expires);
		f.abort.abort(new Error('Command cancelled'));
		input.signal.throwIfAborted();
		throw new Error('Expected the login to be cancelled');
	});
	await expect(f.cli.executeLine('tg auth login', f.io)).rejects.toThrow('Command cancelled');
	expect(f.stderr).toEqual([expect.stringMatching(/may have authorized a device.*Settings > Devices/u)]);
	expect(f.secrets.create).not.toHaveBeenCalled();
});

it('status reports an unreadable profile without consulting the network or proxy', async () => {
	const f = fixture();
	f.data.set('default', 'malformed-private-content');
	await f.cli.executeLine('tg auth status --json', f.io);
	expect(JSON.parse(f.stdout.at(-1)!)).toEqual({ profile: 'default', stored: true, valid: false });
	expect(f.client.whoami).not.toHaveBeenCalled();
	expect(f.getEnv).not.toHaveBeenCalled();
	await expect(f.cli.executeLine('tg auth status --proxy direct', f.io)).rejects.toThrow('requires --verify');
});

it('only verifies on request and handles explicit or authenticated environment proxies without printing their values', async () => {
	const f = fixture();
	const proxy = 'socks5://private-user:private-pass@fixture.invalid:1081';
	f.getEnv.mockReturnValueOnce(proxy);
	f.data.set('default', JSON.stringify({ version: 1, apiId: 1234, apiHash, session }));
	await f.cli.executeLine('tg auth status --verify --json --verbose', f.io);
	expect(JSON.parse(f.stdout.at(-1)!)).toEqual({
		profile: 'default',
		stored: true,
		valid: true,
		verified: true,
		identity,
	});
	expect(f.client.whoami).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			proxy: {
				type: 'socks5',
				host: 'fixture.invalid',
				port: 1081,
				username: 'private-user',
				password: 'private-pass',
			},
		}),
	);
	expect([...f.stdout, ...f.stderr].join('')).not.toMatch(/private-user|private-pass|fixture\.invalid/u);
	f.getEnv.mockClear();
	await f.cli.executeLine('tg whoami --proxy direct --json', f.io);
	expect(f.client.whoami).toHaveBeenLastCalledWith(expect.objectContaining({ proxy: undefined }));
	expect(f.getEnv).not.toHaveBeenCalled();
	await expect(f.cli.executeLine(`tg whoami --proxy ${proxy}`, f.io)).rejects.toThrow(/^Invalid Telegram proxy\./u);
	expect(f.client.whoami).toHaveBeenCalledTimes(2);
});

it.each(['literal', 'escaped'] as const)('preserves %s plus signs in a Base64 MTProxy secret', async (encoding) => {
	const f = fixture();
	const secret = Buffer.alloc(16, 0xfb).toString('base64');
	const raw = encoding === 'escaped' ? secret.replaceAll('+', '%2B') : secret;
	f.getEnv.mockReturnValueOnce(`mtproxy://fixture.invalid:443?secret=${raw}`);
	f.data.set('default', JSON.stringify({ version: 1, apiId: 1234, apiHash, session }));
	await f.cli.executeLine('tg whoami --json --verbose', f.io);
	expect(f.client.whoami).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			proxy: { type: 'mtproxy', host: 'fixture.invalid', port: 443, secret },
		}),
	);
	expect([...f.stdout, ...f.stderr].join('')).not.toContain(secret);
});

it.each([
	['HTTP', 'http', 80],
	['HTTPS', 'https', 443],
	['SOCKS5', 'socks5', 1080],
] as const)('accepts the uppercase %s proxy scheme', async (scheme, type, port) => {
	const f = fixture();
	f.data.set('default', JSON.stringify({ version: 1, apiId: 1234, apiHash, session }));
	await f.cli.executeLine(`tg whoami --proxy ${scheme}://fixture.invalid`, f.io);
	expect(f.client.whoami).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			proxy: { type, host: 'fixture.invalid', port },
		}),
	);
});

it.each(['http', 'https'] as const)(
	'rejects a colon in the decoded %s proxy username before reading the session',
	async (scheme) => {
		const f = fixture();
		f.getEnv.mockReturnValueOnce(`${scheme}://fixture%3Auser:fixture-pass@fixture.invalid`);
		const result = f.cli.executeLine('tg whoami', f.io);
		await expect(result).rejects.toThrow(/^Invalid Telegram proxy\./u);
		await expect(result).rejects.toBeInstanceOf(CliUsageError);
		expect(f.secrets.get).not.toHaveBeenCalled();
		expect(f.client.whoami).not.toHaveBeenCalled();
	},
);

it('preserves safe error codes and treats raw-mode cancellation as exit 130', async () => {
	const f = fixture();
	f.client.login.mockRejectedValueOnce(new TelegramMtprotoError('CONNECTION_FAILED'));
	await expect(f.cli.executeLine('tg auth login', f.io)).rejects.toMatchObject({ code: 'CONNECTION_FAILED' });
	f.terminal.password.mockRejectedValueOnce(new TelegramMtprotoInputCancelled());
	await expect(f.cli.executeLine('tg auth login', f.io)).resolves.toMatchObject({ exitCode: 130 });
	expect(f.stderr).toEqual([expect.stringMatching(/may have authorized a device/u), 'Command cancelled']);
	expect(f.secrets.create).not.toHaveBeenCalled();
});
