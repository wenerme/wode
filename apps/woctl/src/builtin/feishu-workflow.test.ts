import { lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FeishuAuthStore } from '@wener/common/service/feishu';
import { FEISHU_ARCHIVE_CURSOR_LIMIT } from '../commands/feishu-archive-schema';
import { createMemoryCliConfigStore } from 'common/context';
import { afterEach, expect, it, vi } from 'vitest';
import { ARCHIVE_LIMIT, mergeMessages, MESSAGE_LIMIT, parseArchive } from '../commands/feishu-archive';
import type { FeishuEventSourceFactory, FeishuPublicEvent } from '../commands/feishu-event';
import { type CliHost, createCli } from '../createCli';
import { createNativeFeishuArchive } from '../native/feishu-archive';
import { createFeishuHostExtension, type FeishuHostPorts } from '../commands/feishu-host';

const paths: string[] = [];
afterEach(async () => { await Promise.all(paths.splice(0).map((path) => rm(path, { recursive: true, force: true }))); });
const message = (id: string, time: string) => ({ message_id: id, chat_id: 'oc_fixture', msg_type: 'text', create_time: time,
	update_time: time, body: { content: JSON.stringify({ text: `Message ${id}` }) }, app_secret: 'business field', future: { item: 1 } });
const a = message('om_a', '1700000000000');
const b = message('om_b', '1700000001000');

async function fixture(additional: Partial<FeishuHostPorts> = {}, host: Partial<CliHost> = {}) {
	const root = await mkdtemp(join(tmpdir(), 'woctl-feishu-workflow-'));
	paths.push(root);
	const path = join(root, 'archive');
	const config = createMemoryCliConfigStore({ defaults: { feishu: 'work' }, services: ['work', 'other'].map((name) => ({
		name, type: 'feishu', readOnly: true, options: { domain: 'lark', appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}' },
	})) });
	let mode: 'ok' | 'fail' | 'repeat' | 'missing' = 'ok';
	let appId = 'cli_fixture';
	let subjectId: string | undefined = 'ou_fixture';
	let userToken = 'fixture-user';
	let pageOverride: object | undefined;
	let pageHook: (() => void) | undefined;
	const calls: Array<{ query: Record<string, string>; auth: string | null }> = [];
	const fetcher = vi.fn<typeof fetch>(async (input, init) => {
		const url = new URL(String(input));
		expect(url.origin).toBe('https://open.larksuite.com');
		if (url.pathname.endsWith('/tenant_access_token/internal')) return Response.json({ code: 0, tenant_access_token: 'fixture-tenant', expire: 300 });
		if (url.pathname.endsWith('/authen/v1/user_info')) {
			expect(init?.method).toBe('GET');
			expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${userToken}`);
			return Response.json({ code: 0, data: { open_id: subjectId } });
		}
		expect(url.pathname).toBe('/open-apis/im/v1/messages');
		expect(init?.method).toBe('GET');
		calls.push({ query: Object.fromEntries(url.searchParams), auth: new Headers(init?.headers).get('authorization') });
		pageHook?.();
		if (pageOverride) return Response.json({ code: 0, ...pageOverride });
		const second = url.searchParams.get('page_token') === 'cursor+/=';
		if (second && mode === 'fail') return Response.json({ code: 987, msg: 'unsafe remote error' }, { status: 503 });
		if (mode === 'missing') return Response.json({ code: 0, data: { items: [a], has_more: true } });
		return Response.json({ code: 0, data: second && mode !== 'repeat' ? { items: [a, b], has_more: false }
			: { items: [a], has_more: true, page_token: 'cursor+/=' } });
	});
	const store = {
		load: vi.fn(async () => ({ accessToken: userToken, expiresAt: Date.now() + 60_000, scopes: [], ...(subjectId ? { openId: subjectId } : {}) })),
		save: vi.fn(), remove: vi.fn(), async withRefreshLock(_, __, run) { return run(); },
	} satisfies FeishuAuthStore;
	const getEnv = vi.fn((name: string) => name === 'APP_ID' ? appId : 'fixture-secret');
	const ports = { archive: createNativeFeishuArchive(root), authStore: store, ...additional };
	const cli = createCli({ config, getEnv, fetch: fetcher, hostExtensions: [createFeishuHostExtension(ports)], ...host });
	const stdout: string[] = [];
	const stderr: string[] = [];
	const controller = new AbortController();
	const io = { signal: controller.signal, stdout: (s: string) => stdout.push(s), stderr: (s: string) => stderr.push(s) };
	const archive = async () => parseArchive(await readFile(join(path, 'archive.jsonl'), 'utf8'));
	const run = (...args: string[]) => cli.execute(['feishu', ...args], io);
	return { root, path, run, cli, controller, io, stdout, stderr, calls, archive, fetcher, getEnv, store,
		setMode: (next: typeof mode) => { mode = next; }, setApp: (id: string) => { appId = id; },
		setUser: (id: string | undefined, token: string) => { subjectId = id; userToken = token; },
		setPage: (page: object | undefined) => { pageOverride = page; },
		setPageHook: (hook: (() => void) | undefined) => { pageHook = hook; },
	};
}

it('bounds the pull, resumes the same time/sort/identity, deduplicates, and separates JSONL from progress', async () => {
	const f = await fixture({}, { outputDefaults: { format: 'json', compact: true } });
	expect(await f.run('chat', 'pull', 'archive', '--chat', 'oc_fixture', '--as', 'me', '--start', '10', '--end', '20', '--sort', 'desc', '--page-size', '2', '--page-limit', '1', '--redact'))
		.toEqual({ exitCode: 2 });
	expect(f.stdout.map((row) => JSON.parse(row))).toEqual([{ ...a, app_secret: expect.not.stringContaining('business field') }]);
	expect(f.stderr.map((row) => JSON.parse(row))).toContainEqual({ status: 'partial', reason: 'page-limit', pages: 1, hasMore: true, resumable: true });
	expect((await f.archive()).manifest.checkpoint).toMatchObject({ next: 'cursor+/=', exhausted: false, startTime: '10', endTime: '20' });
	f.setUser('ou_fixture', 'fixture-user-renewed');
	expect(await f.run('chat', 'pull', 'archive', '--chat', 'oc_fixture')).toEqual({ exitCode: 0 });
	expect(f.stdout.slice(1).map((row) => JSON.parse(row))).toEqual([b]);
	expect([...(await f.archive()).messages.values()]).toEqual([a, b]);
	expect(f.calls).toEqual([false, true].map((second) => ({ auth: second ? 'Bearer fixture-user-renewed' : 'Bearer fixture-user', query: {
		container_id_type: 'chat', container_id: 'oc_fixture', sort_type: 'ByCreateTimeDesc', page_size: '2', start_time: '10', end_time: '20',
		...(second ? { page_token: 'cursor+/=' } : {}),
	} })));
	expect(f.stderr.join(' ')).not.toContain('cursor+/=');
	expect((await lstat(f.path)).mode & 0o777).toBe(0o700);
	expect((await lstat(join(f.path, 'archive.jsonl'))).mode & 0o777).toBe(0o600);
	expect(await readdir(f.path)).toEqual(['archive.jsonl']);
	const raw = await readFile(join(f.path, 'archive.jsonl'), 'utf8');
	expect(raw).not.toMatch(/fixture-(user|secret|tenant)/u);
	await f.run('chat', 'pull', 'archive', '--chat', 'oc_fixture', '--as', 'me', '--start', '10', '--end', '20');
	expect(f.stdout).toHaveLength(2);
});

it('retains durable messages during API failures, repeated or missing cursors, and cancellation', async () => {
	const f = await fixture();
	const pull = ['chat', 'pull', 'archive', '--chat', 'oc_fixture'];
	f.setMode('fail');
	await expect(f.run(...pull)).rejects.toThrow('code=987');
	expect(f.stderr.at(-1)).toContain('"resumable":true');
	const prior = await f.archive();
	expect(prior.messages.size).toBe(1);
	f.setMode('repeat');
	await expect(f.run(...pull)).rejects.toThrow('repeated page cursor');
	f.setMode('missing');
	await expect(f.run(...pull)).rejects.toThrow('message pagination response is invalid');
	await expect(f.run(...pull, '--end', '100')).rejects.toThrow('differ from the active checkpoint');
	expect(await f.archive()).toEqual(prior);
	f.setMode('ok');
	const controller = new AbortController();
	const cancel = new Error('fixture cancellation');
	// Cancel immediately after the next durable output, before another page can be started.
	await expect(f.cli.execute(['feishu', 'chat', 'pull', 'cancelled', '--chat', 'oc_fixture'], {
		...f.io, signal: controller.signal, stdout: () => controller.abort(cancel),
	})).rejects.toThrow('fixture cancellation');
	expect(parseArchive(await readFile(join(f.root, 'cancelled', 'archive.jsonl'), 'utf8')).manifest.checkpoint).toMatchObject({ pages: 1, exhausted: false });
	expect(await f.run(...pull)).toEqual({ exitCode: 0 });
	expect((await f.archive()).messages.size).toBe(2);
});

it('rejects cross-principal pulls before sending a message request, including restarts and exhausted scans', async () => {
	const f = await fixture();
	const pull = ['chat', 'pull', 'archive', '--chat', 'oc_fixture'];
	await f.run(...pull, '--as', 'me', '--page-limit', '1');
	const prior = await f.archive();
	expect(prior.manifest.checkpoint?.principal).toBe('cli_fixture:ou_fixture');
	const fetches = f.fetcher.mock.calls.length;
	await expect(f.run(...pull, '--service', 'other', '--restart')).rejects.toThrow('another connection or identity');
	expect(f.fetcher).toHaveBeenCalledTimes(fetches);
	f.setUser('ou_other', 'fixture-user-other');
	await expect(f.run(...pull)).rejects.toThrow('another principal');
	await expect(f.run(...pull, '--restart')).rejects.toThrow('another principal');
	await expect(f.run(...pull, '--restart', '--as', 'tenant')).rejects.toThrow('another connection or identity');
	// A grant without a recorded open_id cannot be bound: the fix is a new sign-in, not a new archive.
	f.setUser(undefined, 'fixture-user-unverified');
	await expect(f.run(...pull)).rejects.toThrow('run woctl feishu auth login again');
	expect(JSON.parse(f.stderr.at(-1)!)).toMatchObject({ reason: 'unbound-user-grant', resumable: true });
	expect(f.stderr.join(' ')).not.toMatch(/ou_|cli_fixture/u);
	// A new archive cannot adopt a caller whose identity cannot be verified.
	await expect(f.run('chat', 'pull', 'unverified', '--chat', 'oc_fixture', '--as', 'me')).rejects.toThrow('could not verify the archive principal');
	expect(f.calls).toHaveLength(1);
	expect(await f.archive()).toEqual(prior);
	f.setUser('ou_fixture', 'fixture-user-renewed');
	await expect(f.run(...pull)).resolves.toEqual({ exitCode: 0 });
	const exhausted = await f.archive();
	f.setApp('cli_other');
	await expect(f.run(...pull)).rejects.toThrow('another principal');
	expect(f.calls).toHaveLength(2);
	expect(await f.archive()).toEqual(exhausted);
});

it('leaves unbound archives available offline but refuses to adopt them on pull', async () => {
	const f = await fixture();
	const pull = ['chat', 'pull', 'archive', '--chat', 'oc_fixture'];
	await f.run(...pull, '--page-limit', '1');
	const { manifest } = await f.archive();
	delete manifest.checkpoint!.principal;
	await writeFile(join(f.path, 'archive.jsonl'), `${JSON.stringify(manifest)}\n${JSON.stringify(a)}\n`);
	const calls = f.fetcher.mock.calls.length;
	await expect(f.run(...pull, '--restart')).rejects.toThrow('new archive directory');
	await expect(f.run('chat', 'render', 'archive')).resolves.toEqual({ exitCode: 0 });
	expect(f.fetcher).toHaveBeenCalledTimes(calls);
});

it('keeps the last page at the hard scan limit and reports that the scan cannot resume', async () => {
	const f = await fixture();
	const pull = ['chat', 'pull', 'archive', '--chat', 'oc_fixture', '--page-limit', '1'];
	await f.run(...pull);
	const { manifest } = await f.archive();
	manifest.checkpoint!.pages = FEISHU_ARCHIVE_CURSOR_LIMIT - 1;
	await writeFile(join(f.path, 'archive.jsonl'), `${JSON.stringify(manifest)}\n${JSON.stringify(a)}\n`);
	f.setPage({ data: { items: [b], has_more: true, page_token: 'fixture-next' } });
	await expect(f.run(...pull)).resolves.toEqual({ exitCode: 1 });
	expect(JSON.parse(f.stderr.at(-1)!)).toMatchObject({ reason: 'scan-limit', resumable: false, hasMore: true });
	const saved = await f.archive();
	expect(saved.manifest.checkpoint).toMatchObject({ pages: FEISHU_ARCHIVE_CURSOR_LIMIT, next: 'fixture-next', exhausted: false });
	expect([...saved.messages.keys()]).toEqual(['om_a', 'om_b']);
	const count = f.fetcher.mock.calls.length;
	await expect(f.run(...pull)).resolves.toEqual({ exitCode: 1 });
	expect(f.fetcher).toHaveBeenCalledTimes(count);
	expect(JSON.parse(f.stderr.at(-1)!)).toMatchObject({ reason: 'scan-limit', resumable: false });
});

it.each(['message-limit', 'byte-limit'] as const)('does not advance the checkpoint at the archive %s', async (reason) => {
	const f = await fixture();
	const pull = ['chat', 'pull', 'archive', '--chat', 'oc_fixture', '--page-limit', '1'];
	await f.run(...pull);
	const { manifest } = await f.archive();
	const header = `${JSON.stringify(manifest)}\n`;
	const prior = reason === 'message-limit'
		? header + Array.from({ length: MESSAGE_LIMIT }, (_, i) => JSON.stringify({ message_id: `om_saved${i}` })).join('\n') + '\n'
		: (() => {
			const row = { ...a, padding: '' };
			row.padding = 'x'.repeat(ARCHIVE_LIMIT - Buffer.byteLength(header + JSON.stringify(row) + '\n') - 32);
			return header + JSON.stringify(row) + '\n';
		})();
	const path = join(f.path, 'archive.jsonl');
	await writeFile(path, prior);
	await expect(f.run(...pull)).resolves.toEqual({ exitCode: 1 });
	expect(JSON.parse(f.stderr.at(-1)!)).toMatchObject({ reason, resumable: false, pages: 1 });
	expect(f.stdout).toHaveLength(1);
	expect((await readFile(path, 'utf8')) === prior).toBe(true);
	expect(await readdir(f.path)).toEqual(['archive.jsonl']);
});

it('does not write or advance a checkpoint on malformed success pages', async () => {
	const f = await fixture();
	const pull = ['chat', 'pull', 'archive', '--chat', 'oc_fixture'];
	f.setPage({ data: { items: [a] } });
	await expect(f.run(...pull)).rejects.toThrow('message pagination response is invalid');
	expect(await readdir(f.path)).toEqual([]);
	expect(f.stdout).toEqual([]);
	f.setPage(undefined);
	await f.run(...pull, '--page-limit', '1');
	const prior = await f.archive();
	const path = join(f.path, 'archive.jsonl');
	const raw = await readFile(path, 'utf8');
	f.setPage({ data: { items: {}, has_more: false } });
	await expect(f.run(...pull)).rejects.toThrow('message pagination response is invalid');
	await expect(f.run(...pull, '--restart')).rejects.toThrow('message pagination response is invalid');
	expect(await readFile(path, 'utf8')).toBe(raw);
	f.setPage({ data: { has_more: false } });
	await expect(f.run(...pull)).resolves.toEqual({ exitCode: 0 });
	expect((await f.archive()).messages).toEqual(prior.messages);
});

it('merges snapshots only when the incoming effective clock is strictly stronger', () => {
	const original = { ...a, update_time: undefined, create_time: '1700000000000' };
	const messages = new Map([[original.message_id, original]]);
	const snapshot = (update_time?: string, create_time?: string) => ({ ...original, update_time, create_time, deleted: true });
	expect(mergeMessages(messages, [snapshot('1699999999999'), snapshot(undefined, '1700000000000'), snapshot(),
		snapshot('1e99', '1700000000002'), snapshot('')])).toEqual([]);
	expect(messages.get(original.message_id)).toBe(original);
	const newer = snapshot(undefined, '1700000000001');
	expect(mergeMessages(messages, [newer])).toEqual([newer]);
	const unknown = { ...b, update_time: 'invalid' };
	expect(mergeMessages(messages, [unknown, { ...unknown, deleted: true }])).toEqual([unknown]);
	expect(mergeMessages(messages, [b])).toEqual([b]);
});

it('imports and renders offline, checks without writes, and will not replace unsafe files', async () => {
	const load = vi.fn(async () => { throw new Error('Unexpected configuration lookup'); });
	const f = await fixture({}, { config: { load, save: vi.fn() } });
	await f.run('chat', 'render', '--help');
	await f.run('chat', 'import', '--help');
	await f.run('event', 'types', '--json');
	expect(JSON.parse(f.stdout.at(-1)!)).toContainEqual(expect.objectContaining({ type: 'im.message.receive_v1' }));
	const source = join(f.root, 'input.jsonl');
	await writeFile(source, `${JSON.stringify(b)}\n${JSON.stringify(a)}\n${JSON.stringify(a)}\n`);
	const runImport = (...args: string[]) => f.run('chat', 'import', 'archive', source, '--chat', 'oc_fixture', ...args);
	await runImport('--check');
	expect(await readdir(f.root)).toEqual(['input.jsonl']);
	await runImport();
	await runImport();
	expect([...(await f.archive()).messages.keys()]).toEqual(['om_a', 'om_b']);
	expect(await f.run('chat', 'render', 'archive', '--check')).toEqual({ exitCode: 1 });
	expect(await readdir(f.path)).toEqual(['archive.jsonl']);
	await f.run('chat', 'render', 'archive');
	const rendered = join(f.path, 'messages.md');
	const snapshot = await lstat(rendered);
	expect(await readFile(rendered, 'utf8')).toContain('Message om_a');
	expect(await f.run('chat', 'render', 'archive', '--check')).toEqual({ exitCode: 0 });
	expect((await lstat(rendered)).mtimeMs).toBe(snapshot.mtimeMs);
	await symlink(source, join(f.path, 'messages.json'));
	await expect(f.run('chat', 'render', 'archive', '--render-format', 'json')).rejects.toThrow('safely');
	await writeFile(source, JSON.stringify([{ ...a, chat_id: 'oc_another' }]));
	await expect(runImport('--check')).rejects.toThrow('Invalid Feishu archive message');
	expect(load).not.toHaveBeenCalled();
	expect(f.fetcher).not.toHaveBeenCalled();
	expect(f.getEnv).not.toHaveBeenCalled();
});

it('rejects unsafe pull destinations before any API call', async () => {
	const f = await fixture();
	await mkdir(join(f.root, 'private'), { mode: 0o700 });
	await symlink(join(f.root, 'private'), f.path);
	const pull = (dir: string) => f.run('chat', 'pull', dir, '--chat', 'oc_fixture');
	await expect(pull('.')).rejects.toThrow('dedicated directory');
	await expect(pull('archive')).rejects.toThrow('not a symlink');
	await writeFile(join(f.root, 'private', 'unrelated'), 'keep');
	await expect(pull('private')).rejects.toThrow('non-empty directory');
	expect(f.fetcher).not.toHaveBeenCalled();
	expect(f.getEnv).not.toHaveBeenCalled();
});

it('filters event JSONL, reconnects and closes each event source without leaking transport data', async () => {
	const close = vi.fn(async () => {});
	const filtered = { type: 'im.chat.updated_v1', data: {} };
	const event = { type: 'im.message.receive_v1', id: 'event_id', data: { body: 'raw' }, websocketUrl: 'wss://fixture.test/socket?token=secret' };
	const factory = vi.fn<FeishuEventSourceFactory>()
		.mockResolvedValueOnce({ close, read: vi.fn().mockResolvedValueOnce(filtered).mockRejectedValueOnce(new Error('wss://fixture.test/?token=secret')) })
		.mockResolvedValueOnce({ close, read: vi.fn(async () => event) });
	const f = await fixture({ eventSource: factory });
	await f.run('event', 'listen', '--type', 'im.message.receive_v1', '--limit', '1', '--reconnect-delay', '10');
	expect(factory).toHaveBeenCalledTimes(2);
	expect(factory).toHaveBeenCalledWith({ context: expect.any(String), service: 'work', domain: 'lark', signal: f.controller.signal });
	expect(close).toHaveBeenCalledTimes(2);
	expect(f.stdout.map((row) => JSON.parse(row))).toEqual([{ type: event.type, id: event.id, data: event.data }]);
	expect(f.stderr.join(' ')).toContain('reconnecting');
	expect([...f.stdout, ...f.stderr].join(' ')).not.toMatch(/wss:|token=|secret/u);
	expect(f.getEnv).not.toHaveBeenCalled();
});

it('closes a pending reader on cancellation and stops reconnecting when cancelled during backoff', async () => {
	const close = vi.fn(async () => {});
	let ready!: () => void;
	const reading = new Promise<void>((resolve) => { ready = resolve; });
	const f = await fixture({ eventSource: async () => ({ close, read: () => {
		ready();
		return new Promise<FeishuPublicEvent | undefined>(() => {});
	} }) });
	const error = new Error('stop fixture');
	const pending = f.run('event', 'listen');
	await reading;
	f.controller.abort(error);
	await expect(pending).rejects.toBe(error);
	expect(close).toHaveBeenCalledOnce();
	const factory = vi.fn<FeishuEventSourceFactory>(async () => ({ close, read: async () => undefined }));
	const g = await fixture({ eventSource: factory });
	await expect(g.cli.execute(['feishu', 'event', 'listen', '--reconnect-delay', '10000'], {
		...g.io, stderr: (line) => { if (line.includes('reconnecting')) queueMicrotask(() => g.controller.abort(error)); },
	})).rejects.toBe(error);
	expect(factory).toHaveBeenCalledOnce();
	const broken = await fixture({ eventSource: async () => ({ close, read: async () => { throw new Error('private URL/token'); } }) });
	const brokenRun = broken.cli.execute(['feishu', 'event', 'listen', '--reconnect-delay', '10000'], {
		...broken.io, stderr: (line) => { if (line.includes('reconnecting')) queueMicrotask(() => broken.controller.abort(error)); },
	});
	await expect(brokenRun).rejects.toThrow('Feishu event source failed');
	await expect(brokenRun).rejects.not.toThrow('private URL/token');
	const missing = await fixture();
	await expect(missing.run('event', 'listen')).rejects.toThrow('no default WebSocket transport');
});

it('stops at --limit and reports a cleanup failure instead of reconnecting', async () => {
	const event = { type: 'im.message.receive_v1', id: 'event_one', data: { body: 'raw' } };
	const close = vi.fn(async () => { throw new Error('private socket detail'); });
	const factory = vi.fn<FeishuEventSourceFactory>(async () => ({ close, read: vi.fn(async () => event) }));
	const f = await fixture({ eventSource: factory });
	const run = f.run('event', 'listen', '--limit', '2', '--reconnect-delay', '10');
	await expect(run).rejects.toThrow('Feishu event source could not close');
	await expect(run).rejects.not.toThrow('private socket detail');
	expect(factory).toHaveBeenCalledOnce();
	expect(close).toHaveBeenCalledOnce();
	expect(f.stdout).toHaveLength(2);
	expect(f.stderr.join(' ')).not.toContain('reconnecting');
});

it('binds every page to the archive principal and refuses a grant swapped in mid-pull (A/B/A)', async () => {
	const f = await fixture();
	f.setPageHook(() => f.setUser('ou_other', 'fixture-user-other'));
	const pull = ['chat', 'pull', 'archive', '--chat', 'oc_fixture', '--as', 'me', '--page-limit', '3'];
	await expect(f.run(...pull)).rejects.toThrow('another principal');
	// The first page ran as A; the second attempt loaded B's grant and was refused before any request.
	expect(f.calls.map(({ auth }) => auth)).toEqual(['Bearer fixture-user']);
	const saved = await f.archive();
	expect(saved.manifest.checkpoint).toMatchObject({ principal: 'cli_fixture:ou_fixture', pages: 1, next: 'cursor+/=' });
	expect([...saved.messages.keys()]).toEqual(['om_a']);
	expect(JSON.parse(f.stderr.at(-1)!)).toMatchObject({ reason: 'principal-mismatch', resumable: false });
	// Back to A: the archive resumes under the same binding.
	f.setPageHook(undefined);
	f.setUser('ou_fixture', 'fixture-user');
	await expect(f.run('chat', 'pull', 'archive', '--chat', 'oc_fixture')).resolves.toEqual({ exitCode: 0 });
	expect(f.calls.map(({ auth }) => auth)).toEqual(['Bearer fixture-user', 'Bearer fixture-user']);
});

it('treats --as auto like an omitted identity when resuming a user archive', async () => {
	const f = await fixture();
	const pull = ['chat', 'pull', 'archive', '--chat', 'oc_fixture', '--page-limit', '1'];
	await expect(f.run(...pull, '--as', 'me')).resolves.toEqual({ exitCode: 2 });
	await expect(f.run(...pull, '--as', 'auto')).resolves.toEqual({ exitCode: 0 });
	expect((await f.archive()).manifest.checkpoint).toMatchObject({ identity: 'user', principal: 'cli_fixture:ou_fixture', exhausted: true });
	expect(f.calls.map(({ auth }) => auth)).toEqual(['Bearer fixture-user', 'Bearer fixture-user']);
	// An explicit other identity is still refused.
	await expect(f.run(...pull, '--as', 'tenant', '--restart')).rejects.toThrow('another connection or identity');
});

it('binds tenant archives to the configured app and refuses another app before sending', async () => {
	const f = await fixture();
	const pull = ['chat', 'pull', 'archive', '--chat', 'oc_fixture', '--as', 'bot', '--page-limit', '1'];
	await expect(f.run(...pull)).resolves.toEqual({ exitCode: 2 });
	const prior = await f.archive();
	expect(prior.manifest.checkpoint).toMatchObject({ identity: 'tenant', principal: 'cli_fixture:cli_fixture' });
	f.setApp('cli_other');
	const fetches = f.fetcher.mock.calls.length;
	await expect(f.run(...pull)).rejects.toThrow('another principal');
	expect(f.fetcher).toHaveBeenCalledTimes(fetches);
	expect(await f.archive()).toEqual(prior);
});
