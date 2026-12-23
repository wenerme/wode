import { describe, expect, it, vi } from 'vitest';
import type { ServiceCliInputContext } from '../../cli/ServiceCliDefinition';
import { normalizeCliServices } from '../../config';
import { createServiceProviderAdapter } from '../../runtime/createServiceProviderAdapter';
import { createServiceRuntime } from '../../runtime/createServiceRuntime';
import { ServiceProviderRegistry } from '../../runtime/ServiceProviderRegistry';
import { mp4, ogg } from '../flows/message.fixture';
import { FeishuServiceProvider } from '../index';
import { createFeishuServiceToolClient } from './client';
import { FeishuCliDefinition } from './commands';

/**
 * P0-1 IM over the registered CLI path (CLI → tool client → runtime → provider → fake fetch): video, audio and post
 * attachments for send, reply and edit; the read flows (single chat by user, thread of a message, reactions, muted
 * chats); share links, bots, read status and the user's own chat settings.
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

type Seen = { route: string; query: Record<string, string>; body: unknown; auth: string };
type Answer = unknown | ((seen: Seen) => unknown);

function harness(answers: Record<string, Answer>, readOnly = false) {
	const seen: Seen[] = [];
	const fetch = vi.fn(async (input: unknown, init: RequestInit = {}) => {
		const url = new URL(String(input));
		if (url.pathname.endsWith('/tenant_access_token/internal'))
			return Response.json({ code: 0, tenant_access_token: 't-fixture-tenant', expire: 7200 });
		const route = `${init.method ?? 'GET'} ${url.pathname.replace('/open-apis/', '')}`;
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
		const entry = {
			route,
			query: Object.fromEntries(url.searchParams),
			body,
			auth: new Headers(init.headers).get('authorization') ?? '',
		};
		if (route !== 'GET authen/v1/user_info') seen.push(entry);
		if (route === 'GET authen/v1/user_info') return Response.json({ code: 0, data: { open_id: 'ou_me' } });
		const answer = answers[route];
		if (answer === undefined) throw new Error(`Unexpected request ${route}`);
		const data = typeof answer === 'function' ? (answer as (seen: Seen) => unknown)(entry) : answer;
		if (data instanceof Response) return data;
		return Response.json({ code: 0, msg: 'success', data });
	});
	const store = { load: vi.fn(async () => grant), save: vi.fn(), remove: vi.fn(), withRefreshLock: vi.fn() };
	const runtime = createServiceRuntime({
		context: {
			services: normalizeCliServices([
				{ name: 'im', type: 'feishu', readOnly, options: { appId: '${env.APP}', appSecret: '${env.SECRET}' } },
			]),
		},
		providers: new ServiceProviderRegistry([createServiceProviderAdapter(FeishuServiceProvider)]),
		fetch: fetch as unknown as typeof globalThis.fetch,
		getEnv: (name) => env[name],
		providerPorts: { feishu: { auth: { store } } },
	});
	return { runtime, fetch, seen, store };
}

function context(
	args: string[],
	options: ServiceCliInputContext['options'],
	extra: Partial<ServiceCliInputContext> = {},
) {
	return {
		args,
		options,
		readText: vi.fn(async (value: string) => value),
		readBytes: vi.fn(async (value: string) =>
			value.endsWith('.mp4') ? mp4(1000, 2000) : value.endsWith('.opus') ? ogg(48_000 * 3) : new Uint8Array([1, 2, 3]),
		),
		progress: vi.fn(),
		...extra,
	} satisfies ServiceCliInputContext;
}

async function run(
	[group, name]: [string | undefined, string],
	args: string[],
	options: ServiceCliInputContext['options'],
	answers: Record<string, Answer>,
	identity?: 'user' | 'tenant',
) {
	const test = harness(answers);
	const client = await createFeishuServiceToolClient(test.runtime, 'im', {
		readOnly: false,
		...(identity ? { identity } : {}),
	});
	const ctx = context(args, options, identity ? { identity } : {});
	try {
		const result = await (await command(group, name).prepare(ctx))(client, {});
		return { ...test, ctx, result };
	} finally {
		await test.runtime.close();
	}
}

/** A command must fail with `message` before it reads any input or touches a client. */
async function rejects(
	[group, name]: [string | undefined, string],
	args: string[],
	options: ServiceCliInputContext['options'],
	message: string,
	identity?: string,
) {
	const ctx = context(args, options, identity ? { identity } : {});
	await expect(Promise.resolve().then(() => command(group, name).prepare(ctx))).rejects.toThrow(message);
	expect(ctx.readText).not.toHaveBeenCalled();
	expect(ctx.readBytes).not.toHaveBeenCalled();
}

const SENT = { message_id: 'om_new', chat_id: 'oc_1' };
const uploads = {
	'POST im/v1/images': { image_key: 'img_v3_cover' },
	'POST im/v1/files': { file_key: 'file_v3_media' },
	'POST im/v1/messages': SENT,
	'POST im/v1/messages/om_1/reply': SENT,
	'PUT im/v1/messages/om_1': { message_id: 'om_1' },
};

describe('Feishu message media and attachments over HTTP', () => {
	it('uploads a local video and its cover, then sends a media message, as one caller', async () => {
		const { seen, result } = await run(
			['message', 'send'],
			[],
			{ chat: 'oc_1', video: './demo.mp4', 'video-cover': './cover.png', yes: true },
			uploads,
		);
		expect(seen.map((entry) => [entry.route, entry.body, entry.auth])).toEqual([
			['POST im/v1/files', { file_type: 'mp4', file_name: 'demo.mp4', duration: '2000', file: '<132 bytes>' }, TENANT],
			['POST im/v1/images', { image_type: 'message', image: '<3 bytes>' }, TENANT],
			[
				'POST im/v1/messages',
				{
					receive_id: 'oc_1',
					msg_type: 'media',
					content: '{"file_key":"file_v3_media","image_key":"img_v3_cover"}',
				},
				TENANT,
			],
		]);
		expect(result).toMatchObject({ code: 0, data: SENT });
	});

	it('previews the two uploads and the send in this process', async () => {
		const ctx = context([], { chat: 'oc_1', video: './demo.mp4', 'video-cover': './cover.png', 'dry-run': true });
		const invoke = await command('message', 'send').prepare(ctx);
		const preview = (await invoke.local!({})) as { requests: { path: string; uses?: string[] }[] };
		expect(preview.requests.map((request) => [request.path, request.uses])).toEqual([
			['/open-apis/im/v1/files', undefined],
			['/open-apis/im/v1/images', undefined],
			['/open-apis/im/v1/messages', ['file_key from step 1', 'image_key from step 2']],
		]);
	});

	it('sends a voice message from a local Opus file or a key, and refuses other audio before reading', async () => {
		const local = await run(['message', 'reply'], ['om_1'], { audio: './voice.opus', yes: true }, uploads, 'user');
		expect(local.seen.map((entry) => [entry.route, entry.body, entry.auth])).toEqual([
			['POST im/v1/files', { file_type: 'opus', file_name: 'voice.opus', duration: '3000', file: '<46 bytes>' }, USER],
			['POST im/v1/messages/om_1/reply', { msg_type: 'audio', content: '{"file_key":"file_v3_media"}' }, USER],
		]);
		const key = await run(['message', 'send'], [], { chat: 'oc_1', audio: 'file_v3_voice', yes: true }, uploads);
		expect(key.seen.map((entry) => entry.route)).toEqual(['POST im/v1/messages']);
		await rejects(['message', 'send'], [], { chat: 'oc_1', audio: './a.mp3', yes: true }, '--audio takes Opus audio');
		await rejects(
			['message', 'send'],
			[],
			{ chat: 'oc_1', video: './a.mov', 'video-cover': 'img_1', yes: true },
			'--video takes an mp4 file',
		);
		// An `.ogg` that is not Opus (Vorbis) is refused once read for the real upload, before any request.
		await expect(
			run(['message', 'send'], [], { chat: 'oc_1', audio: './vorbis.ogg', yes: true }, uploads),
		).rejects.toThrow('A voice message needs Opus audio');
		const preview = await command('message', 'send').prepare(
			context([], { chat: 'oc_1', audio: './vorbis.ogg', 'dry-run': true }),
		);
		expect(await preview.local!({})).toMatchObject({ dryRun: true });
		await rejects(
			['message', 'send'],
			[],
			{ chat: 'oc_1', video: './a.mp4', yes: true },
			'--video needs --video-cover',
		);
		await rejects(
			['message', 'send'],
			[],
			{ chat: 'oc_1', image: 'img_1', 'video-cover': 'img_2', yes: true },
			'--video-cover applies only to --video',
		);
	});

	it('puts attachments in the post attachment zone, alone or with Markdown, and refuses them elsewhere', async () => {
		const md = await run(
			['message', 'send'],
			[],
			{ chat: 'oc_1', markdown: 'See', attachment: ['file_a', 'file_b'], yes: true },
			uploads,
		);
		const body = md.seen[0]!.body as { msg_type: string; content: string };
		expect(body.msg_type).toBe('post');
		expect(JSON.parse(body.content).files).toEqual([{ key: 'file_a' }, { key: 'file_b' }]);
		const alone = await run(['message', 'send'], [], { chat: 'oc_1', attachment: 'file_a', yes: true }, uploads);
		expect(JSON.parse((alone.seen[0]!.body as { content: string }).content)).toEqual({
			zh_cn: { content: [] },
			files: [{ key: 'file_a' }],
		});
		await rejects(
			['message', 'send'],
			[],
			{ chat: 'oc_1', text: 'hi', attachment: 'file_a', yes: true },
			'--attachment applies to a post',
		);
		await rejects(
			['message', 'send'],
			[],
			{ chat: 'oc_1', content: '{}', 'msg-type': 'text', attachment: 'file_a', yes: true },
			'--content needs --msg-type post',
		);
		await rejects(['message', 'send'], [], { chat: 'oc_1', attachment: 'img_a', yes: true }, 'file or folder keys');
	});

	it('edits the attachment zone: sets it with --attachment and clears it with --clear-attachments', async () => {
		const cleared = await run(['message', 'edit'], ['om_1'], { 'clear-attachments': true, yes: true }, uploads);
		expect(cleared.seen.map((entry) => [entry.route, entry.body])).toEqual([
			['PUT im/v1/messages/om_1', { msg_type: 'post', content: '{"zh_cn":{"content":[]},"files":[]}' }],
		]);
		const set = await run(['message', 'edit'], ['om_1'], { markdown: 'New', attachment: 'file_a', yes: true }, uploads);
		expect(JSON.parse((set.seen[0]!.body as { content: string }).content).files).toEqual([{ key: 'file_a' }]);
		await rejects(
			['message', 'edit'],
			['om_1'],
			{ attachment: 'file_a', 'clear-attachments': true, yes: true },
			'--clear-attachments cannot be combined with --attachment',
		);
		await rejects(['message', 'edit'], ['om_1'], { 'clear-attachments': true }, 'requires --yes');
	});

	it('replaces an interactive card with update-card', async () => {
		const { seen } = await run(
			['message', 'update-card'],
			['om_1'],
			{ content: '{"elements":[]}', yes: true },
			{ 'PATCH im/v1/messages/om_1': {} },
		);
		expect(seen.map((entry) => [entry.route, entry.body])).toEqual([
			['PATCH im/v1/messages/om_1', { content: '{"elements":[]}' }],
		]);
	});
});

describe('Feishu message and chat reads over HTTP', () => {
	const reactions = {
		success_msg_reaction_counts: [{ message_id: 'om_1', reaction_count: [{ reaction_type: 'OK', count: '2' }] }],
		success_msg_reaction_details: [{ message_id: 'om_1', message_reaction_items: [{ emoji_type: 'OK' }] }],
		fail_msg_reaction_details: [],
	};

	it('lists the single chat with a user and adds reactions, every request as the user', async () => {
		const { seen, result } = await run(
			['message', 'list'],
			[],
			{ user: 'ou_peer', reactions: true },
			{
				'POST im/v1/chat_p2p/batch_query': { p2p_chats: [{ chat_id: 'oc_p2p', chatter_id1: 'ou_me' }] },
				'GET im/v1/messages': { items: [{ message_id: 'om_1' }, { message_id: 'om_2' }], has_more: false },
				'POST im/v1/messages/reactions/batch_query': reactions,
			},
			'user',
		);
		expect(seen.map((entry) => [entry.route, entry.query, entry.body, entry.auth])).toEqual([
			['POST im/v1/chat_p2p/batch_query', { chatter_id_type: 'open_id' }, { chatter_ids: ['ou_peer'] }, USER],
			['GET im/v1/messages', { container_id_type: 'chat', container_id: 'oc_p2p' }, undefined, USER],
			[
				'POST im/v1/messages/reactions/batch_query',
				{},
				{ queries: [{ message_id: 'om_1' }, { message_id: 'om_2' }] },
				USER,
			],
		]);
		expect(result).toMatchObject({
			chatId: 'oc_p2p',
			hasMore: false,
			items: [{ message_id: 'om_1', reactions: { counts: [{ count: '2' }] } }, { message_id: 'om_2' }],
		});
	});

	it('lists the thread of a message across pages, and keeps the plain list a single request', async () => {
		const { seen, result } = await run(
			['message', 'list'],
			[],
			{ thread: 'om_root', 'page-all': true },
			{
				'GET im/v1/messages/om_root': { items: [{ message_id: 'om_root', thread_id: 'omt_t' }] },
				'GET im/v1/messages': (entry: Seen) =>
					entry.query.page_token
						? { items: [{ message_id: 'om_b' }], has_more: false }
						: { items: [{ message_id: 'om_a' }], has_more: true, page_token: 'p2' },
			},
		);
		expect(seen.map((entry) => [entry.route, entry.query.container_id, entry.query.page_token])).toEqual([
			['GET im/v1/messages/om_root', undefined, undefined],
			['GET im/v1/messages', 'omt_t', undefined],
			['GET im/v1/messages', 'omt_t', 'p2'],
		]);
		expect(result).toEqual({
			items: [{ message_id: 'om_a' }, { message_id: 'om_b' }],
			pages: 2,
			hasMore: false,
			threadId: 'omt_t',
		});
		const plain = await run(
			['message', 'list'],
			[],
			{ thread: 'omt_t' },
			{
				'GET im/v1/messages': { items: [], has_more: false },
			},
		);
		expect(plain.seen).toHaveLength(1);
		expect(plain.result).toEqual({ items: [], has_more: false, hasMore: false });
	});

	it('says how to read on when a page limit stops a list with reactions', async () => {
		const list = command('message', 'list');
		expect(list.listItems).toBe('items');
		expect(list.moreResults?.({ hasMore: true, pageToken: 'p3', pages: 1 })).toContain('--page-token p3 --page-all');
		const { result } = await run(
			['message', 'search'],
			[],
			{ query: 'x', 'page-all': true, 'page-limit': '1', reactions: true },
			{
				'POST im/v1/messages/search': {
					items: [{ meta_data: { message_id: 'om_1' } }],
					has_more: true,
					page_token: 'p2',
				},
				'POST im/v1/messages/reactions/batch_query': reactions,
			},
			'user',
		);
		expect(result).toMatchObject({ pages: 1, hasMore: true, pageToken: 'p2', items: [{ reactions: {} }] });
	});

	it('sends the search filters and refuses an empty search before any request', async () => {
		const { seen } = await run(
			['message', 'search'],
			[],
			{
				chat: 'oc_1',
				sender: ['ou_a'],
				'sender-type': 'user',
				'exclude-sender-type': 'bot',
				'chat-type': 'group',
				'at-me': true,
				'at-user': 'ou_b',
				'attachment-type': 'file',
			},
			{ 'POST im/v1/messages/search': { items: [], has_more: false } },
			'user',
		);
		expect(seen[0]!.body).toEqual({
			query: '',
			filter: {
				chat_ids: ['oc_1'],
				from_ids: ['ou_a'],
				include_attachment_types: ['file'],
				from_types: ['user'],
				exclude_from_types: ['bot'],
				chat_type: 'group',
				is_at_me: true,
				at_chatter_ids: ['ou_b'],
			},
		});
		await rejects(['message', 'search'], [], {}, 'Provide a query or a filter');
		await rejects(
			['message', 'search'],
			[],
			{ query: 'x', 'sender-type': 'bot', 'exclude-sender-type': 'bot' },
			'must differ',
		);
	});

	it('refuses user-only reads as the bot before any credential', async () => {
		await rejects(['message', 'read-status'], [], { 'message-id': 'om_1' }, 'identity is not supported', 'tenant');
		await rejects(['chat', 'list'], [], { 'exclude-muted': true }, 'identity is not supported by chat list', 'tenant');
		await rejects(['chat', 'list'], [], { type: 'p2p' }, 'Only a user can list single chats', 'tenant');
		await rejects(['chat', 'settings'], ['oc_1'], {}, 'identity is not supported', 'tenant');
		await rejects(['chat', 'nickname'], ['oc_1'], {}, 'identity is not supported', 'tenant');
	});

	it('lists chats as the user without muted ones when no identity is given', async () => {
		const { seen, result } = await run(
			['chat', 'list'],
			[],
			{ 'exclude-muted': true, type: ['group', 'p2p'] },
			{
				'GET im/v1/chats': { items: [{ chat_id: 'oc_1' }, { chat_id: 'oc_2' }], has_more: false },
				'POST im/v1/chat_user_setting/batch_query': {
					items: [
						{ chat_id: 'oc_1', is_muted: true },
						{ chat_id: 'oc_2', is_muted: false },
					],
				},
			},
		);
		expect(seen.map((entry) => [entry.route, entry.query.types, entry.body, entry.auth])).toEqual([
			['GET im/v1/chats', 'group,p2p', undefined, USER],
			['POST im/v1/chat_user_setting/batch_query', undefined, { chat_ids: ['oc_1', 'oc_2'] }, USER],
		]);
		expect(result).toMatchObject({ items: [{ chat_id: 'oc_2' }], filter: { filtered: 1, returned: 1 } });
	});

	it('reads read status, bots, user settings and moderation with the documented requests', async () => {
		const status = await run(
			['message', 'read-status'],
			[],
			{ 'message-id': ['om_1', 'om_2'] },
			{ 'POST im/v1/messages/read_status': { items: [{ message_id: 'om_1', is_read: true }] } },
			'user',
		);
		expect(status.seen.map((entry) => [entry.route, entry.body])).toEqual([
			['POST im/v1/messages/read_status', { message_ids: ['om_1', 'om_2'] }],
		]);
		const bots = await run(
			['chat', 'members'],
			['oc_1'],
			{ bots: true },
			{
				'GET im/v1/chats/oc_1/members/bots': { items: [{ bot_id: 'ou_bot', bot_name: 'Bot' }] },
			},
		);
		expect(bots.result).toEqual({ items: [{ bot_id: 'ou_bot', bot_name: 'Bot' }] });
		expect(command('chat', 'members').table?.(bots.result).headers).toEqual(['bot_id', 'bot_name']);
		await rejects(
			['chat', 'members'],
			['oc_1'],
			{ bots: true, 'page-size': '5' },
			'--page-size does not apply to --bots',
		);
		const settings = await run(
			['chat', 'settings'],
			['oc_1', 'oc_2'],
			{},
			{
				'POST im/v1/chat_user_setting/batch_query': { items: [] },
			},
			'user',
		);
		expect(settings.seen[0]!.body).toEqual({ chat_ids: ['oc_1', 'oc_2'] });
		const moderation = await run(
			['chat', 'moderation'],
			['oc_1'],
			{},
			{
				'GET im/v1/chats/oc_1/moderation': {
					items: [],
					moderation_setting: 'all_members',
					has_more: false,
					page_token: '',
				},
			},
		);
		expect(moderation.result).toMatchObject({ moderation_setting: 'all_members', hasMore: false });
	});
});

describe('Feishu chat writes over HTTP', () => {
	it('creates a chat from flags and fetches its share link as the same caller', async () => {
		const { seen, result } = await run(
			['chat', 'create'],
			[],
			{
				name: 'Release',
				user: ['ou_a', 'ou_b'],
				bot: 'cli_bot1',
				owner: 'ou_a',
				topic: true,
				'set-bot-manager': true,
				link: true,
				'link-validity': 'year',
				yes: true,
			},
			{
				'POST im/v1/chats': { chat_id: 'oc_new', name: 'Release' },
				'POST im/v1/chats/oc_new/link': { share_link: 'https://applink.example/x', expire_time: '1' },
			},
		);
		expect(seen.map((entry) => [entry.route, entry.query, entry.body, entry.auth])).toEqual([
			[
				'POST im/v1/chats',
				{ set_bot_manager: 'true' },
				{
					user_id_list: ['ou_a', 'ou_b'],
					bot_id_list: ['cli_bot1'],
					owner_id: 'ou_a',
					chat_mode: 'topic',
					name: 'Release',
				},
				TENANT,
			],
			['POST im/v1/chats/oc_new/link', {}, { validity_period: 'year' }, TENANT],
		]);
		expect(result).toEqual({
			chat_id: 'oc_new',
			name: 'Release',
			link: { share_link: 'https://applink.example/x', expire_time: '1' },
		});
	});

	it('previews the create and the link, and checks the flags before any request', async () => {
		const ctx = context([], { name: 'x', link: true, 'dry-run': true });
		const preview = (await (
			await command('chat', 'create').prepare(ctx)
		).local!({})) as {
			requests: { path: string; uses?: string[] }[];
		};
		expect(preview.requests.map((request) => [request.path, request.uses])).toEqual([
			['/open-apis/im/v1/chats', undefined],
			['/open-apis/im/v1/chats/{chat_id}/link', ['chat_id from step 1']],
		]);
		await rejects(
			['chat', 'create'],
			[],
			{ name: 'x', 'link-validity': 'year', yes: true },
			'--link-validity applies only to --link',
		);
		await rejects(['chat', 'create'], [], { bot: 'ou_x', yes: true }, '--bot takes 1 to 5 app IDs');
		await rejects(['chat', 'create'], [], { type: 'public', name: 'x', yes: true }, 'A public chat needs a name');
		await rejects(['chat', 'create'], [], { user: 'ou_a', yes: true }, 'identity is not supported', 'user');
	});

	it('gets a share link, mutes chats for the user, and gates the high-risk moderation change', async () => {
		const link = await run(
			['chat', 'link'],
			['oc_1'],
			{ validity: 'permanently', yes: true },
			{
				'POST im/v1/chats/oc_1/link': { share_link: 'https://applink.example/x', is_permanent: true },
			},
		);
		expect(link.seen[0]!.body).toEqual({ validity_period: 'permanently' });
		const mute = await run(
			['chat', 'mute'],
			['oc_1', 'oc_2'],
			{ off: true, 'at-all': true, yes: true },
			{
				'POST im/v1/chat_user_setting/batch_update': { invalid_ids: [] },
			},
			'user',
		);
		expect(mute.seen[0]!.body).toEqual({
			chat_settings: [
				{ chat_id: 'oc_1', is_muted: false, is_mute_at_all: false },
				{ chat_id: 'oc_2', is_muted: false, is_mute_at_all: false },
			],
		});
		await rejects(['chat', 'set-moderation'], ['oc_1'], { setting: 'only_owner', yes: true }, '--confirm-high-risk');
		const moderation = await run(
			['chat', 'set-moderation'],
			['oc_1'],
			{ setting: 'moderator_list', add: 'ou_a', yes: true, 'confirm-high-risk': true },
			{ 'PUT im/v1/chats/oc_1/moderation': {} },
		);
		expect(moderation.seen[0]!.body).toEqual({ moderation_setting: 'moderator_list', moderator_added_list: ['ou_a'] });
		await rejects(
			['chat', 'set-moderation'],
			['oc_1'],
			{ setting: 'only_owner', add: 'ou_a', yes: true, 'confirm-high-risk': true },
			'Speakers apply to the moderator_list setting',
		);
	});

	it('reads or changes the own nickname and handles join requests as the user', async () => {
		const read = await run(
			['chat', 'nickname'],
			['oc_1'],
			{},
			{ 'GET im/v1/chats/oc_1/nickname': { nickname: '' } },
			'user',
		);
		expect(read.result).toEqual({ nickname: '' });
		expect(command('chat', 'nickname').mutating).toBeFalsy();
		await rejects(['chat', 'set-nickname'], ['oc_1'], { nickname: 'Ops' }, 'requires --yes', 'user');
		await rejects(
			['chat', 'set-nickname'],
			['oc_1'],
			{ nickname: 'Ops', clear: true, yes: true },
			'exactly one of',
			'user',
		);
		const set = await run(
			['chat', 'set-nickname'],
			['oc_1'],
			{ nickname: 'Ops', yes: true },
			{ 'PUT im/v1/chats/oc_1/nickname': {} },
			'user',
		);
		expect(set.seen[0]!.body).toEqual({ nickname: 'Ops' });
		const cleared = await run(
			['chat', 'set-nickname'],
			['oc_1'],
			{ clear: true, yes: true },
			{ 'DELETE im/v1/chats/oc_1/nickname': {} },
			'user',
		);
		expect(cleared.seen.map((entry) => entry.route)).toEqual(['DELETE im/v1/chats/oc_1/nickname']);
		const handled = await run(
			['chat', 'handle-join-requests'],
			['oc_1'],
			{ approve: 'ou_a', reject: 'ou_b', yes: true },
			{ 'POST im/v1/chats/oc_1/membership_applications/handle': { results: [] } },
			'user',
		);
		expect(handled.seen[0]!.body).toEqual({
			items: [
				{ member_id: 'ou_a', action: 'approve' },
				{ member_id: 'ou_b', action: 'reject' },
			],
		});
		await rejects(['chat', 'handle-join-requests'], ['oc_1'], { yes: true }, 'Provide --approve or --reject', 'user');
	});
});
