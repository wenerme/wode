import { describe, expect, it, vi } from 'vitest';
import type { ServiceCliInputContext } from '../../cli/ServiceCliDefinition';
import { normalizeCliServices } from '../../config';
import { createServiceProviderAdapter } from '../../runtime/createServiceProviderAdapter';
import { createHttpServiceRuntimeClient } from '../../runtime/createHttpServiceRuntimeClient';
import { createServiceRuntime } from '../../runtime/createServiceRuntime';
import type { ServiceRuntimeClient } from '../../runtime/types';
import { ServiceProviderRegistry } from '../../runtime/ServiceProviderRegistry';
import { FeishuServiceProvider } from '../index';
import { createFeishuServiceToolClient } from './client';
import { FeishuCliDefinition } from './commands';
import { feishuMarkdownPost, feishuNormalizeMentions, feishuOptimizeMarkdown } from '../content';

/**
 * `message send|reply|edit` end to end: CLI flow → tool client → runtime → provider → fake fetch. Uploads
 * and the message call are separate service primitives; the CLI composes them.
 */
const env: Record<string, string> = { APP: 'cli_fixture', SECRET: 'fixture-app-secret-value' };
const TENANT = 'Bearer t-fixture-tenant';
const USER = 'Bearer u-fixture-user';
const grant = {
	accessToken: 'u-fixture-user',
	refreshToken: 'r',
	expiresAt: Date.now() + 3_600_000,
	scopes: [],
	openId: 'ou_me',
};
const command = (group: string | undefined, name: string) =>
	FeishuCliDefinition.commands.find((entry) => entry.group === group && entry.name === name)!;
const IMAGE = new Uint8Array([1, 2, 3]);

type Seen = { method: string; path: string; query: Record<string, string>; body: unknown; auth: string };
const responses: Record<string, unknown> = {
	'POST im/v1/images': { image_key: 'img_uploaded' },
	'POST im/v1/files': { file_key: 'file_uploaded' },
	'POST im/v1/messages': { message_id: 'om_new', chat_id: 'oc_1' },
	'POST im/v1/messages/om_1/reply': { message_id: 'om_reply' },
	'PUT im/v1/messages/om_1': { message_id: 'om_1' },
	'GET authen/v1/user_info': { open_id: 'ou_me' },
};

function harness(options: { readOnly?: boolean; fail?: string } = {}) {
	const seen: Seen[] = [];
	const fetch = vi.fn(async (input: unknown, init: RequestInit = {}) => {
		const url = new URL(String(input));
		if (url.pathname.endsWith('/tenant_access_token/internal'))
			return Response.json({ code: 0, tenant_access_token: 't-fixture-tenant', expire: 7200 });
		const key = `${init.method ?? 'GET'} ${url.pathname.replace('/open-apis/', '')}`;
		const body =
			init.body instanceof FormData
				? Object.fromEntries(
						[...init.body.entries()].map(([name, value]: [string, unknown]) => [
							name,
							value instanceof Blob ? `<${value.size} bytes>` : value,
						]),
					)
				: init.body === undefined
					? undefined
					: JSON.parse(String(init.body));
		const auth = new Headers(init.headers).get('authorization') ?? '';
		seen.push({
			method: init.method ?? 'GET',
			path: url.pathname.replace('/open-apis/', ''),
			query: Object.fromEntries(url.searchParams),
			body,
			auth,
		});
		// The upstream message must never reach the CLI error.
		if (key === options.fail) return Response.json({ code: 230002, msg: 'private upstream detail' });
		return Response.json({ code: 0, msg: 'success', data: responses[key] });
	});
	const store = { load: vi.fn(async () => grant), save: vi.fn(), remove: vi.fn(), withRefreshLock: vi.fn() };
	const getEnv = vi.fn((name: string) => env[name]);
	const services = normalizeCliServices([
		{
			name: 'im',
			type: 'feishu',
			readOnly: options.readOnly ?? false,
			options: { appId: '${env.APP}', appSecret: '${env.SECRET}' },
		},
	]);
	const runtime = createServiceRuntime({
		context: { services },
		providers: new ServiceProviderRegistry([createServiceProviderAdapter(FeishuServiceProvider)]),
		fetch: fetch as unknown as typeof globalThis.fetch,
		getEnv,
		providerPorts: { feishu: { auth: { store } } },
	});
	return { runtime, fetch, seen, store, getEnv };
}

function context(
	args: string[],
	options: ServiceCliInputContext['options'],
	extra: Partial<ServiceCliInputContext> = {},
) {
	return {
		args,
		options,
		readText: vi.fn(async (value: string) =>
			value === '@notes.md' ? '# Title\n\nSee ![x](https://e.test/a.png)' : value,
		),
		readBytes: vi.fn(async () => IMAGE),
		...extra,
	} satisfies ServiceCliInputContext;
}

async function run(
	group: string | undefined,
	name: string,
	args: string[],
	options: ServiceCliInputContext['options'],
	setup: { readOnly?: boolean; fail?: string; identity?: 'user' | 'tenant' } = {},
) {
	const test = harness(setup);
	const client = await createFeishuServiceToolClient(test.runtime, 'im', {
		readOnly: setup.readOnly ?? false,
		...(setup.identity ? { identity: setup.identity } : {}),
	});
	const ctx = context(args, options, {
		readOnly: setup.readOnly,
		...(setup.identity ? { identity: setup.identity } : {}),
	});
	try {
		const result = await (await command(group, name).prepare(ctx))(client, {});
		return { ...test, ctx, result };
	} finally {
		await test.runtime.close();
	}
}

const sent = (seen: Seen[]) => seen.filter((entry) => entry.path.startsWith('im/'));

describe('Feishu message send over HTTP', () => {
	it.each([
		[{ chat: 'oc_1' }, 'chat_id', 'oc_1'],
		[{ user: 'on_1', 'user-id-type': 'union_id' }, 'union_id', 'on_1'],
		[{ user: 'ou_1' }, 'open_id', 'ou_1'],
		[{ email: 'team%ops@example.test' }, 'email', 'team%ops@example.test'],
	] as const)('sends to %j with the matching receive_id_type', async (target, type, id) => {
		const { seen } = await run('message', 'send', [], { ...target, text: 'hello', yes: true, uuid: 'dedup-1' });
		expect(sent(seen)).toEqual([
			{
				method: 'POST',
				path: 'im/v1/messages',
				query: { receive_id_type: type },
				body: { receive_id: id, msg_type: 'text', content: '{"text":"hello"}', uuid: 'dedup-1' },
				auth: TENANT,
			},
		]);
	});

	it.each([
		[{ markdown: '@notes.md' }, 'post', feishuMarkdownPost('# Title\n\nSee ![x](https://e.test/a.png)')],
		[{ content: '{"zh_cn":{"content":[]}}', 'msg-type': 'post' }, 'post', '{"zh_cn":{"content":[]}}'],
		[{ content: '{"type":"template"}', 'msg-type': 'interactive' }, 'interactive', '{"type":"template"}'],
		[{ text: 'hi <at id=ou_x></at>' }, 'text', JSON.stringify({ text: 'hi <at user_id="ou_x"></at>' })],
		[{ image: 'img_existing' }, 'image', '{"image_key":"img_existing"}'],
		[{ file: 'file_existing' }, 'file', '{"file_key":"file_existing"}'],
	] as const)('builds the %j content', async (content, msgType, expected) => {
		const { seen, ctx } = await run('message', 'send', [], { chat: 'oc_1', ...content, yes: true });
		expect(sent(seen).map((entry) => entry.body)).toEqual([
			{ receive_id: 'oc_1', msg_type: msgType, content: expected },
		]);
		// Existing keys are sent as they are; nothing is read from disk.
		expect(ctx.readBytes).not.toHaveBeenCalled();
	});

	it('uploads a local image, then sends its key, with the selected bearer for both steps', async () => {
		for (const identity of ['tenant', 'user'] as const) {
			const { seen, ctx, result } = await run(
				'message',
				'send',
				[],
				{ chat: 'oc_1', image: './chart.png', yes: true },
				{ identity },
			);
			expect(ctx.readBytes).toHaveBeenCalledWith('@./chart.png', {
				label: 'Feishu --image',
				maxBytes: 10 * 1024 * 1024,
			});
			expect(sent(seen)).toEqual([
				{
					method: 'POST',
					path: 'im/v1/images',
					query: {},
					body: { image_type: 'message', image: '<3 bytes>' },
					auth: identity === 'user' ? USER : TENANT,
				},
				{
					method: 'POST',
					path: 'im/v1/messages',
					query: { receive_id_type: 'chat_id' },
					body: { receive_id: 'oc_1', msg_type: 'image', content: '{"image_key":"img_uploaded"}' },
					auth: identity === 'user' ? USER : TENANT,
				},
			]);
			expect(result).toMatchObject({ code: 0, data: { message_id: 'om_new' } });
		}
	});

	it('uploads a local file with the type from its extension, then sends the file key', async () => {
		const { seen } = await run('message', 'send', [], {
			chat: 'oc_1',
			file: 'docs/voice.opus',
			duration: '1200',
			yes: true,
		});
		expect(sent(seen).map((entry) => [entry.path, entry.body])).toEqual([
			['im/v1/files', { file_type: 'opus', file_name: 'voice.opus', duration: '1200', file: '<3 bytes>' }],
			['im/v1/messages', { receive_id: 'oc_1', msg_type: 'file', content: '{"file_key":"file_uploaded"}' }],
		]);
		const typed = await run('message', 'send', [], { chat: 'oc_1', file: './data', 'file-type': 'xls', yes: true });
		expect(sent(typed.seen)[0]!.body).toMatchObject({ file_type: 'xls', file_name: 'data' });
	});

	it('reports which step failed and the uploaded key, never the upstream text', async () => {
		const failure = run(
			'message',
			'send',
			[],
			{ chat: 'oc_1', image: './chart.png', yes: true },
			{ fail: 'POST im/v1/messages' },
		);
		await expect(failure).rejects.toThrow(
			/^Feishu message send failed at step 2 of 2 \(sendMessage\) after earlier steps produced image_key img_uploaded: /u,
		);
		await expect(failure).rejects.not.toThrow('private upstream detail');
		// A failed upload stops before the message call.
		const upload = harness({ fail: 'POST im/v1/images' });
		const client = await createFeishuServiceToolClient(upload.runtime, 'im', { readOnly: false });
		const send = await command('message', 'send').prepare(context([], { chat: 'oc_1', image: './a.png', yes: true }));
		await expect(send(client, {})).rejects.toThrow('code=230002');
		expect(sent(upload.seen).map((entry) => entry.path)).toEqual(['im/v1/images']);
		await upload.runtime.close();
	});

	it('previews both steps with a placeholder key, on a read-only service, with no request or credential', async () => {
		const { seen, fetch, getEnv, store, result, ctx } = await run(
			'message',
			'send',
			[],
			{ chat: 'oc_1', image: './chart.png', 'dry-run': true },
			{ readOnly: true },
		);
		expect(result).toEqual({
			dryRun: true,
			requests: [
				{
					method: 'POST',
					path: '/open-apis/im/v1/images',
					query: {},
					body: { image_type: 'message', image: '<3 bytes>' },
				},
				{
					method: 'POST',
					path: '/open-apis/im/v1/messages',
					query: { receive_id_type: 'chat_id' },
					body: { receive_id: '<redacted>', msg_type: 'image', content: '<redacted>' },
					// The content holds the key the upload returns; the preview names that dependency.
					uses: ['image_key from step 1'],
				},
			],
		});
		// The preview reads the local file to check its size, but sends nothing and resolves no credential.
		expect(ctx.readBytes).toHaveBeenCalledTimes(1);
		expect(seen).toEqual([]);
		expect(fetch).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
		expect(store.load).not.toHaveBeenCalled();
	});

	it('gates every step before reading the text, the file or stdin', async () => {
		const rejects = async (
			options: ServiceCliInputContext['options'],
			message: string,
			extra: Partial<ServiceCliInputContext> = {},
		) => {
			const ctx = context([], options, extra);
			await expect(Promise.resolve().then(() => command('message', 'send').prepare(ctx))).rejects.toThrow(message);
			expect(ctx.readText).not.toHaveBeenCalled();
			expect(ctx.readBytes).not.toHaveBeenCalled();
		};
		await rejects({ chat: 'oc_1', image: '-', yes: true }, 'read-only', { readOnly: true });
		await rejects({ chat: 'oc_1', text: '-' }, 'requires --yes');
		await rejects({ chat: 'oc_1', file: './a.pdf' }, 'requires --yes');
		await rejects({ chat: 'oc_1', image: './a.png', text: '-', yes: true }, 'Provide exactly one of');
		await rejects({ chat: 'oc_1', file: '-', yes: true }, 'stdin is not supported');
	});
});

describe('Feishu message reply over HTTP', () => {
	it('uploads, then replies in the thread with the idempotency key', async () => {
		const { seen } = await run(
			'message',
			'reply',
			['om_1'],
			{
				image: './chart.png',
				'reply-in-thread': true,
				uuid: 'dedup-2',
				yes: true,
			},
			{ identity: 'user' },
		);
		expect(sent(seen).map((entry) => [entry.method, entry.path, entry.body, entry.auth])).toEqual([
			['POST', 'im/v1/images', { image_type: 'message', image: '<3 bytes>' }, USER],
			[
				'POST',
				'im/v1/messages/om_1/reply',
				{ msg_type: 'image', content: '{"image_key":"img_uploaded"}', reply_in_thread: true, uuid: 'dedup-2' },
				USER,
			],
		]);
	});

	it('replies with Markdown as a post with one md element', async () => {
		const { seen } = await run('message', 'reply', ['om_1'], { markdown: '## Done\n\n- ok', yes: true });
		expect(sent(seen)[0]!.body).toEqual({ msg_type: 'post', content: feishuMarkdownPost('## Done\n\n- ok') });
	});
});

describe('Feishu message edit over HTTP', () => {
	it.each([
		[{ text: 'Updated' }, 'text', '{"text":"Updated"}'],
		[{ markdown: '**bold**' }, 'post', feishuMarkdownPost('**bold**')],
		[{ content: '{"zh_cn":{"content":[]}}', 'msg-type': 'post' }, 'post', '{"zh_cn":{"content":[]}}'],
	] as const)('replaces the message with %j as the bot', async (content, msgType, expected) => {
		const { seen } = await run('message', 'edit', ['om_1'], { ...content, yes: true });
		expect(sent(seen)).toEqual([
			{
				method: 'PUT',
				path: 'im/v1/messages/om_1',
				query: {},
				body: { msg_type: msgType, content: expected },
				auth: TENANT,
			},
		]);
	});

	it('refuses user identity, unsupported types and media before reading input', async () => {
		const rejects = async (options: ServiceCliInputContext['options'], message: string, identity?: string) => {
			const ctx = context(['om_1'], { yes: true, ...options }, { identity });
			await expect(Promise.resolve().then(() => command('message', 'edit').prepare(ctx))).rejects.toThrow(message);
			expect(ctx.readText).not.toHaveBeenCalled();
		};
		await rejects({ text: '-' }, 'identity is not supported', 'user');
		await rejects({ content: '-', 'msg-type': 'image' }, '--msg-type must be one of text, post');
		// Media are not editable: the host refuses `--image` as an unknown option; without text the edit has no content.
		await rejects({ image: 'img_1' }, 'Provide exactly one of --text, --markdown or --content');
		await rejects({ text: '-', markdown: '-' }, 'Provide exactly one of --text, --markdown or --content');
	});
});

describe('Feishu message content conversion', () => {
	it('follows the lark-cli Markdown style pass', () => {
		expect(feishuOptimizeMarkdown('# A\n## B\ntext')).toBe('#### A\n\n##### B\ntext');
		// As in lark-cli, the H1–H3 check reads the original text, code blocks included; the code itself is kept.
		expect(feishuOptimizeMarkdown('#### keep\n```\n# not a heading\n```')).toBe(
			'##### keep\n```\n# not a heading\n```',
		);
		expect(feishuOptimizeMarkdown('#### keep')).toBe('#### keep');
		expect(feishuOptimizeMarkdown('a\n\n\n\nb ![k](img_ok) ![r](https://e.test/x.png)')).toBe('a\n\nb ![k](img_ok) ');
		expect(JSON.parse(feishuMarkdownPost('x'))).toEqual({ zh_cn: { content: [[{ tag: 'md', text: 'x' }]] } });
		expect(feishuNormalizeMentions('<at open_id="ou_1">A</at><at id=ou_2/>')).toBe(
			'<at user_id="ou_1">A</at><at user_id="ou_2">',
		);
	});
});

describe('Feishu message flows: content, account and results', () => {
	it('previews an upload-then-send in this process without touching a remote runtime', async () => {
		const local = harness({ readOnly: true });
		const bodies: string[] = [];
		const remote = createHttpServiceRuntimeClient({
			baseUrl: 'https://runtime.example.test/api',
			fetch: async (input, init) => {
				bodies.push(String(input));
				const params = { service: 'im' };
				if (new URL(String(input)).pathname.endsWith('/schema'))
					return Response.json(await local.runtime.getSchema({ params }));
				return Response.json(await local.runtime.call({ params, body: JSON.parse(String(init!.body)) }));
			},
		});
		const client = await createFeishuServiceToolClient(remote, 'im', { readOnly: true });
		const opened = bodies.length;
		for (const options of [{ image: './chart.png' }, { file: './report.pdf' }]) {
			const ctx = context([], { chat: 'oc_1', 'dry-run': true, ...options }, { readOnly: true });
			const preview = await (await command('message', 'send').prepare(ctx))(client, {});
			expect(preview).toMatchObject({
				dryRun: true,
				requests: [{ body: { [Object.keys(options)[0]!]: '<3 bytes>' } }, {}],
			});
		}
		// Only the client's own creation read the schema; the previews sent nothing.
		expect(bodies.length).toBe(opened);
		expect(local.fetch).not.toHaveBeenCalled();
		await local.runtime.close();
	});

	it('binds every step to the account that started the flow', async () => {
		const other = { ...grant, accessToken: 'u-other', openId: 'ou_other' };
		const test = harness();
		let current = grant;
		test.store.load.mockImplementation(async () => current);
		// The grant changes once the upload has been sent.
		const fetch = test.fetch.getMockImplementation()!;
		test.fetch.mockImplementation(async (input: unknown, init?: RequestInit) => {
			const response = await fetch(input, init);
			if (String(input).endsWith('/im/v1/images')) current = other;
			return response;
		});
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: false, identity: 'user' });
		const send = await command('message', 'send').prepare(
			context([], { chat: 'oc_1', image: './chart.png', yes: true }, { identity: 'user' }),
		);
		await expect(send(client, {})).rejects.toThrow(
			'failed at step 2 of 2 (sendMessage) after earlier steps produced image_key img_uploaded: Feishu caller does not match the bound principal',
		);
		expect(sent(test.seen).map((entry) => entry.path)).toEqual(['im/v1/images']);
		await test.runtime.close();
	});

	it('fails closed before any step when the runtime cannot bind a principal', async () => {
		const test = harness();
		const runtime: ServiceRuntimeClient = {
			getSchema: async (input, options) => ({
				...(await test.runtime.getSchema(input, options)),
				principalBinding: undefined,
			}),
			call: (input, options) => test.runtime.call(input, options),
		};
		const client = await createFeishuServiceToolClient(runtime, 'im', { readOnly: false });
		const send = await command('message', 'send').prepare(
			context([], { chat: 'oc_1', image: './chart.png', yes: true }),
		);
		await expect(send(client, {})).rejects.toThrow('does not support principal binding');
		expect(sent(test.seen)).toEqual([]);
		await test.runtime.close();
	});

	it('refuses an upload result outside the key format without echoing it', async () => {
		const bad = 'img_ok<script>private';
		const test = harness();
		const fetch = test.fetch.getMockImplementation()!;
		test.fetch.mockImplementation(async (input: unknown, init?: RequestInit) =>
			String(input).endsWith('/im/v1/images')
				? Response.json({ code: 0, data: { image_key: bad } })
				: fetch(input, init),
		);
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: false });
		const send = await command('message', 'send').prepare(
			context([], { chat: 'oc_1', image: './chart.png', yes: true }),
		);
		const failure = send(client, {});
		await expect(failure).rejects.toThrow('Invalid Feishu service response');
		await expect(failure).rejects.not.toThrow('private');
		const paths = test.fetch.mock.calls
			.map(([url]) => new URL(String(url)).pathname)
			.filter((path) => path.includes('/im/'));
		expect(paths).toEqual(['/open-apis/im/v1/images']);
		await test.runtime.close();
	});

	it('returns what each step produced next to the final output', async () => {
		const { result } = await run('message', 'send', [], { chat: 'oc_1', file: './report.pdf', yes: true });
		expect(result).toMatchObject({
			code: 0,
			data: { message_id: 'om_new' },
			steps: [{ tool: 'uploadFile', produced: { file_key: 'file_uploaded' } }, { tool: 'sendMessage' }],
		});
		const single = await run('message', 'send', [], { chat: 'oc_1', text: 'hi', yes: true });
		expect(single.result).not.toHaveProperty('steps');
	});

	it('reports an unreadable local file by its base name only', async () => {
		const ctx = context(
			[],
			{ chat: 'oc_1', image: '/private/tmp/secret-dir/missing.png', yes: true },
			{
				readBytes: vi.fn(async () => {
					throw new Error("ENOENT: no such file or directory, open '/private/tmp/secret-dir/missing.png'");
				}),
			},
		);
		const failure = Promise.resolve().then(() => command('message', 'send').prepare(ctx));
		await expect(failure).rejects.toThrow('Cannot read --image file "missing.png"');
		await expect(failure).rejects.not.toThrow('secret-dir');
	});
});
