import { decodeBase64Url, parseMimeMessage, utf8Encode } from '@wener/client/feishu/mail';
import { describe, expect, it, vi } from 'vitest';
import { byteSource, cliContext, command, runCommand, type Seen, TENANT, USER } from './routes.fixture';

const MAILBOX = 'alice@example.com';
const MSG1 = 'msg_001';
const MSG2 = 'msg_002';
const THREAD1 = 'th_001';
const FOLDER1 = '7620003644728938013';
const LABEL1 = '7620003644728938099';
const RULE1 = '123123123';

const yes = { yes: true };
const highRisk = { yes: true, 'confirm-high-risk': true };
const asUser = { identity: 'user' as const };
const asTenant = { identity: 'tenant' as const };
const request = ({ method, path, query, body }: Seen) => ({ method, path, query, body });

const routes = {
	'GET mail/v1/user_mailboxes/me/profile': () => ({ primary_email_address: MAILBOX }),
	'GET mail/v1/user_mailboxes/me/accessible_mailboxes': () => ({
		accessible_mailboxes: [{ email_address: MAILBOX, email_type: 'USER_PRIMARY' }],
	}),
	'GET mail/v1/user_mailboxes/me/folders': () => ({
		items: [{ id: 'INBOX', name: 'INBOX', parent_folder_id: '0', folder_type: 1, unread_message_count: 3 }],
	}),
	[`GET mail/v1/user_mailboxes/${encodeURIComponent(MAILBOX)}/folders`]: () => ({
		items: [{ id: 'INBOX', name: 'INBOX', parent_folder_id: '0', folder_type: 1 }],
	}),
	'POST mail/v1/user_mailboxes/me/folders': () => ({
		folder: { id: FOLDER1, name: 'Receipts', parent_folder_id: '0', folder_type: 2 },
	}),
	[`PATCH mail/v1/user_mailboxes/me/folders/${FOLDER1}`]: () => ({}),
	[`DELETE mail/v1/user_mailboxes/me/folders/${FOLDER1}`]: () => ({}),
	'GET mail/v1/user_mailboxes/me/labels': () => ({
		items: [{ id: LABEL1, name: 'VIP', background_color: 'red', messages_unread: 1 }],
	}),
	'POST mail/v1/user_mailboxes/me/labels': () => ({
		label: { id: LABEL1, name: 'VIP', background_color: 'red' },
	}),
	[`PATCH mail/v1/user_mailboxes/me/labels/${LABEL1}`]: () => ({
		label: { id: LABEL1, name: 'Urgent', background_color: 'blue' },
	}),
	[`DELETE mail/v1/user_mailboxes/me/labels/${LABEL1}`]: () => ({}),
	'GET mail/v1/user_mailboxes/me/messages': (seen: Seen) =>
		seen.query.page_token === 'p2'
			? { items: [MSG2], has_more: false, page_token: '' }
			: { items: [MSG1], has_more: true, page_token: 'p2' },
	[`GET mail/v1/user_mailboxes/me/messages/${MSG1}`]: () => ({
		message: { message_id: MSG1, thread_id: THREAD1, subject: 'Hello', folder_id: 'INBOX' },
	}),
	'POST mail/v1/user_mailboxes/me/messages/batch_get': () => ({
		messages: [
			{ message_id: MSG1, subject: 'Hello' },
			{ message_id: MSG2, subject: 'World' },
		],
	}),
	'POST mail/v1/user_mailboxes/me/search': () => ({
		items: [{ id: MSG1, meta_data: { title: 'Invoice', thread_id: THREAD1 } }],
		total: 1,
		has_more: false,
	}),
	[`GET mail/v1/user_mailboxes/me/messages/${MSG1}/attachments/download_url`]: () => ({
		download_urls: [{ attachment_id: 'att_1', download_url: 'https://sample.feishu.cn/att_1' }],
		failed_ids: [],
	}),
	'POST mail/v1/user_mailboxes/me/messages/batch_modify': () => ({}),
	'POST mail/v1/user_mailboxes/me/messages/batch_trash': () => ({}),
	'GET mail/v1/user_mailboxes/me/threads': (seen: Seen) =>
		seen.query.page_token === 'tp2'
			? { items: [{ id: 'th_002', body_preview: 'second' }], has_more: false }
			: { items: [{ id: THREAD1, body_preview: 'first' }], has_more: true, page_token: 'tp2' },
	[`GET mail/v1/user_mailboxes/me/threads/${THREAD1}`]: () => ({
		thread: { id: THREAD1, body_preview: 'first', messages: [{ message_id: MSG1 }] },
	}),
	'POST mail/v1/user_mailboxes/me/threads/batch_modify': () => ({}),
	'POST mail/v1/user_mailboxes/me/threads/batch_trash': () => ({}),
	'GET mail/v1/user_mailboxes/me/rules': () => ({
		items: [{ id: RULE1, name: 'News', is_enable: true, ignore_the_rest_of_rules: false }],
	}),
	'POST mail/v1/user_mailboxes/me/rules': () => ({
		rule: { id: RULE1, name: 'News', is_enable: true, ignore_the_rest_of_rules: false },
	}),
	[`PUT mail/v1/user_mailboxes/me/rules/${RULE1}`]: () => ({}),
	[`DELETE mail/v1/user_mailboxes/me/rules/${RULE1}`]: () => ({}),
	'GET mail/v1/user_mailboxes/me/settings/signatures': () => ({
		signatures: [{ id: 'sig_1', name: 'Default', signature_type: 'USER', signature_device: 'PC' }],
		usages: [{ email_address: MAILBOX, send_mail_signature_id: 'sig_1', reply_signature_id: '0' }],
	}),
	'GET mail/v1/user_mailboxes/me/drafts': (seen: Seen) =>
		seen.query.page_token === 'dp2'
			? { items: [{ id: 'draft_2' }], has_more: false }
			: { items: [{ id: 'draft_1' }], has_more: true, page_token: 'dp2' },
	'GET mail/v1/user_mailboxes/me/drafts/draft_1': () => ({
		draft: { id: 'draft_1', message: { subject: 'Draft Subject' } },
	}),
	'POST mail/v1/user_mailboxes/me/drafts': () => ({
		draft: { id: 'draft_1', message: { subject: 'Draft Subject' } },
	}),
	'PUT mail/v1/user_mailboxes/me/drafts/draft_1': () => ({
		draft: { id: 'draft_1', message: { subject: 'Updated Subject' } },
	}),
	'DELETE mail/v1/user_mailboxes/me/drafts/draft_1': () => ({}),
	'POST mail/v1/user_mailboxes/me/drafts/draft_1/send': () => ({
		message_id: 'msg_sent_1',
		thread_id: THREAD1,
	}),
	[`POST mail/v1/user_mailboxes/me/messages/${MSG1}/cancel_scheduled_send`]: () => ({}),
	[`GET mail/v1/user_mailboxes/me/messages/${MSG1}/send_status`]: () => ({
		message_id: MSG1,
		details: [{ recipient: { mail_address: 'bob@example.com' }, status: 1, last_updated_time: 1720000000 }],
	}),
};

describe('Feishu mail read, folder, label, triage, thread, rule and signature commands', () => {
	it('reads profile, accessible mailboxes and signatures as user, and rejects tenant mailbox=me', async () => {
		const prof = await runCommand('mail', 'profile', [], {}, routes, asUser);
		expect(prof.result).toEqual({ primary_email_address: MAILBOX });
		expect(prof.seen[0]?.auth).toBe(USER);

		const mboxes = await runCommand('mail mailbox', 'list', [], {}, routes, asUser);
		expect(mboxes.result).toMatchObject({ accessible_mailboxes: [{ email_address: MAILBOX }] });

		const sigs = await runCommand('mail signature', 'list', [], {}, routes, asUser);
		expect(sigs.result).toMatchObject({ signatures: [{ id: 'sig_1' }] });
		expect(sigs.seen.map(request)).toEqual([
			{ method: 'GET', path: 'mail/v1/user_mailboxes/me/settings/signatures', query: {}, body: undefined },
		]);

		// Tenant identity cannot use mailbox="me", must pass explicit email address.
		await expect(runCommand('mail folder', 'list', [], {}, routes, asTenant)).rejects.toThrow(/requires --as user/u);
		const tenantFolders = await runCommand('mail folder', 'list', [], { mailbox: MAILBOX }, routes, asTenant);
		expect(tenantFolders.result).toMatchObject({ items: [{ id: 'INBOX' }] });
		expect(tenantFolders.seen[0]?.auth).toBe(TENANT);
	});

	it('manages folders and labels with proper write and high-risk gates', async () => {
		const createdFolder = await runCommand('mail folder', 'create', [], { ...yes, name: 'Receipts' }, routes, asUser);
		expect(createdFolder.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: 'mail/v1/user_mailboxes/me/folders',
				query: {},
				body: { name: 'Receipts', parent_folder_id: '0' },
			},
		]);

		await runCommand('mail folder', 'update', [FOLDER1], { ...yes, name: 'Archive2026' }, routes, asUser);

		// Delete folder requires high-risk confirmation
		await expect(command('mail folder', 'delete').prepare(cliContext([FOLDER1], yes, asUser))).rejects.toThrow(
			/--confirm-high-risk/u,
		);
		await runCommand('mail folder', 'delete', [FOLDER1], highRisk, routes, asUser);

		// Labels wrap payload inside { label: { ... } }
		const createdLabel = await runCommand(
			'mail label',
			'create',
			[],
			{ ...yes, name: 'VIP', color: 'red' },
			routes,
			asUser,
		);
		expect(createdLabel.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: 'mail/v1/user_mailboxes/me/labels',
				query: {},
				body: { label: { name: 'VIP', background_color: 'red' } },
			},
		]);
		await runCommand('mail label', 'update', [LABEL1], { ...yes, name: 'Urgent', color: 'blue' }, routes, asUser);
		await expect(command('mail label', 'delete').prepare(cliContext([LABEL1], yes, asUser))).rejects.toThrow(
			/--confirm-high-risk/u,
		);
		await runCommand('mail label', 'delete', [LABEL1], highRisk, routes, asUser);
	});

	it('paginates mail message list and mail thread list with --page-all and exit 3 continuation hint', async () => {
		const allMsgs = await runCommand(
			'mail message',
			'list',
			[],
			{ folder: 'INBOX', 'only-unread': true, 'page-all': true },
			routes,
			asUser,
		);
		expect(allMsgs.result).toMatchObject({ items: [MSG1, MSG2], hasMore: false, pages: 2 });

		const limitedMsgs = await runCommand(
			'mail message',
			'list',
			[],
			{ 'page-all': true, 'page-limit': '1' },
			routes,
			asUser,
		);
		expect(limitedMsgs.result).toMatchObject({ items: [MSG1], hasMore: true, pageToken: 'p2', pages: 1 });
		expect(command('mail message', 'list').moreResults?.(limitedMsgs.result)).toContain('--page-token p2 --page-all');

		const allThreads = await runCommand('mail thread', 'list', [], { 'page-all': true }, routes, asUser);
		expect(allThreads.result).toMatchObject({
			items: [
				{ id: THREAD1, body_preview: 'first' },
				{ id: 'th_002', body_preview: 'second' },
			],
			hasMore: false,
			pages: 2,
		});
	});

	it('gets, batch-gets, searches messages and resolves repeatable attachment download URLs', async () => {
		const single = await runCommand('mail message', 'get', [MSG1], { format: 'full' }, routes, asUser);
		expect(single.result).toMatchObject({ message: { message_id: MSG1, subject: 'Hello' } });

		const batch = await runCommand(
			'mail message',
			'batch-get',
			[],
			{ ...yes, id: [MSG1, MSG2], format: 'metadata' },
			routes,
			asUser,
		);
		expect(batch.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: 'mail/v1/user_mailboxes/me/messages/batch_get',
				query: {},
				body: { message_ids: [MSG1, MSG2], format: 'metadata' },
			},
		]);

		const searched = await runCommand(
			'mail message',
			'search',
			['invoice'],
			{ ...yes, from: ['billing@example.com'], unread: true, 'start-time': '2026-03-01', 'page-size': '10' },
			routes,
			asUser,
		);
		expect(searched.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: 'mail/v1/user_mailboxes/me/search',
				query: { page_size: '10' },
				body: {
					query: 'invoice',
					filter: {
						from: ['billing@example.com'],
						is_unread: true,
						create_time: { start_time: '2026-03-01T00:00:00Z' },
					},
				},
			},
		]);

		// Dry run for search previews without network and redacts values
		const preview = await runCommand(
			'mail message',
			'search',
			['secret-query'],
			{ 'dry-run': true, from: ['secret@example.com'] },
			{},
			asUser,
		);
		expect(preview.seen).toEqual([]);
		expect(JSON.stringify(preview.result)).not.toContain('secret-query');
		expect(JSON.stringify(preview.result)).not.toContain('secret@example.com');

		// Attachment download URLs sends repeatable attachment_ids query params
		const urls = await runCommand(
			'mail message',
			'attachments',
			[MSG1],
			{ 'attachment-id': ['att_1', 'att_2'] },
			routes,
			asUser,
		);
		expect(urls.seen[0]?.path).toBe(`mail/v1/user_mailboxes/me/messages/${MSG1}/attachments/download_url`);
		expect(urls.result).toMatchObject({ download_urls: [{ attachment_id: 'att_1' }] });
	});

	it('modifies and trashes messages and threads, enforcing normalization and high-risk gates', async () => {
		const mod = await runCommand(
			'mail message',
			'modify',
			[],
			{ ...yes, id: [MSG1], read: true, 'add-label': ['flagged'], folder: 'archive' },
			routes,
			asUser,
		);
		expect(mod.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: 'mail/v1/user_mailboxes/me/messages/batch_modify',
				query: {},
				body: {
					message_ids: [MSG1],
					add_label_ids: ['FLAGGED'],
					remove_label_ids: ['UNREAD'],
					add_folder: 'ARCHIVE',
				},
			},
		]);

		// Conflicting --read and --unread or --folder TRASH are refused before HTTP
		await expect(
			command('mail message', 'modify').prepare(
				cliContext([], { ...yes, id: [MSG1], read: true, unread: true }, asUser),
			),
		).rejects.toThrow(/conflicting/u);
		await expect(
			command('mail message', 'modify').prepare(cliContext([], { ...yes, id: [MSG1], folder: 'TRASH' }, asUser)),
		).rejects.toThrow(/trash/iu);

		// Message & thread trash require --confirm-high-risk
		await expect(
			command('mail message', 'trash').prepare(cliContext([], { ...yes, id: [MSG1] }, asUser)),
		).rejects.toThrow(/--confirm-high-risk/u);
		await runCommand('mail message', 'trash', [], { ...highRisk, id: [MSG1] }, routes, asUser);

		await expect(
			command('mail thread', 'trash').prepare(cliContext([], { ...yes, id: [THREAD1] }, asUser)),
		).rejects.toThrow(/--confirm-high-risk/u);
		await runCommand('mail thread', 'trash', [], { ...highRisk, id: [THREAD1] }, routes, asUser);

		const threadMod = await runCommand(
			'mail thread',
			'modify',
			[],
			{ ...yes, id: [THREAD1], unread: true, folder: 'inbox' },
			routes,
			asUser,
		);
		expect(threadMod.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: 'mail/v1/user_mailboxes/me/threads/batch_modify',
				query: {},
				body: { thread_ids: [THREAD1], add_label_ids: ['UNREAD'], add_folder: 'INBOX' },
			},
		]);
	});

	it('enforces high-risk gates on mail rule create, update and delete', async () => {
		const cond = '{"match_type":1,"items":[{"type":1,"operator":1,"input":"news@example.com"}]}';
		const act = '{"items":[{"type":1}]}';

		await expect(
			command('mail rule', 'create').prepare(
				cliContext([], { ...yes, name: 'News', condition: cond, action: act }, asUser),
			),
		).rejects.toThrow(/--confirm-high-risk/u);

		const created = await runCommand(
			'mail rule',
			'create',
			[],
			{ ...highRisk, name: 'News', condition: cond, action: act, 'stop-processing': true },
			routes,
			asUser,
		);
		expect(created.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: 'mail/v1/user_mailboxes/me/rules',
				query: {},
				body: {
					name: 'News',
					condition: { match_type: 1, items: [{ type: 1, operator: 1, input: 'news@example.com' }] },
					action: { items: [{ type: 1 }] },
					is_enable: true,
					ignore_the_rest_of_rules: true,
				},
			},
		]);

		await expect(
			command('mail rule', 'update').prepare(
				cliContext([RULE1], { ...yes, name: 'News2', condition: cond, action: act }, asUser),
			),
		).rejects.toThrow(/--confirm-high-risk/u);

		await runCommand(
			'mail rule',
			'update',
			[RULE1],
			{ ...highRisk, name: 'News2', condition: cond, action: act, enable: 'false' },
			routes,
			asUser,
		);

		await expect(command('mail rule', 'delete').prepare(cliContext([RULE1], yes, asUser))).rejects.toThrow(
			/--confirm-high-risk/u,
		);
		await runCommand('mail rule', 'delete', [RULE1], highRisk, routes, asUser);
	});
});

describe('Feishu mail draft, compose and send commands', () => {
	it('lists, gets, creates, updates, deletes and sends drafts plus send-status and cancel-scheduled', async () => {
		const drafts = await runCommand('mail draft', 'list', [], { 'page-all': true }, routes, asUser);
		expect(drafts.result).toMatchObject({
			items: [{ id: 'draft_1' }, { id: 'draft_2' }],
			hasMore: false,
			pages: 2,
		});

		const got = await runCommand('mail draft', 'get', ['draft_1'], { format: 'raw' }, routes, asUser);
		expect(got.result).toMatchObject({ draft: { id: 'draft_1' } });

		// Create draft from local .eml file
		const emlRaw = utf8Encode('From: alice@example.com\nTo: bob@example.com\nSubject: Hi\n\nBody');
		const readBytes = vi.fn(async () => emlRaw);
		const created = await runCommand('mail draft', 'create', [], { ...yes, 'eml-file': 'msg.eml' }, routes, {
			...asUser,
			context: { readBytes },
		});
		expect(readBytes).toHaveBeenCalledTimes(1);
		expect(created.result).toMatchObject({ draft: { id: 'draft_1' } });

		// Dry-run for draft create --eml-file never reads local file
		const dryReadBytes = vi.fn(async () => emlRaw);
		const dryCreate = await runCommand(
			'mail draft',
			'create',
			[],
			{ 'dry-run': true, 'eml-file': 'secret.eml' },
			{},
			{
				...asUser,
				context: { readBytes: dryReadBytes },
			},
		);
		expect(dryReadBytes).not.toHaveBeenCalled();
		expect(dryCreate.seen).toEqual([]);

		// Update draft with raw base64url
		await runCommand(
			'mail draft',
			'update',
			['draft_1'],
			{ ...yes, raw: 'Q29udGVudC1UeXBlOiB0ZXh0L3BsYWluCg==' },
			routes,
			asUser,
		);

		// Delete & send draft are high-risk-write
		await expect(command('mail draft', 'delete').prepare(cliContext(['draft_1'], yes, asUser))).rejects.toThrow(
			/--confirm-high-risk/u,
		);
		await runCommand('mail draft', 'delete', ['draft_1'], highRisk, routes, asUser);

		await expect(command('mail draft', 'send').prepare(cliContext(['draft_1'], yes, asUser))).rejects.toThrow(
			/--confirm-high-risk/u,
		);
		const sent = await runCommand(
			'mail draft',
			'send',
			['draft_1'],
			{ ...highRisk, 'send-time': '1798732800' },
			routes,
			asUser,
		);
		expect(sent.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: 'mail/v1/user_mailboxes/me/drafts/draft_1/send',
				query: {},
				body: { send_time: '1798732800' },
			},
		]);

		const status = await runCommand('mail message', 'send-status', [MSG1], {}, routes, asUser);
		expect(status.result).toMatchObject({ message_id: MSG1, details: [{ status: 1 }] });

		await runCommand('mail message', 'cancel-scheduled', [MSG1], yes, routes, asUser);
	});

	it('mail send saves draft by default with --yes and escalates to high-risk with --send before reading files', async () => {
		const readText = vi.fn(async (v: string) => v);
		const { openBytes } = byteSource(12);

		// With --send but without --confirm-high-risk, gate fails BEFORE reading body or attachments
		await expect(
			command('mail', 'send').prepare(
				cliContext(
					[],
					{ ...yes, to: ['bob@example.com'], subject: 'Hi', body: '@body.txt', attach: ['file.pdf'], send: true },
					{ ...asUser, readText, openBytes },
				),
			),
		).rejects.toThrow(/--confirm-high-risk/u);
		expect(readText).not.toHaveBeenCalled();
		expect(openBytes).not.toHaveBeenCalled();

		// Default (no --send): --yes suffices and creates a draft only (no send call)
		const draftOnly = await runCommand(
			'mail',
			'send',
			[],
			{ ...yes, to: ['bob@example.com'], subject: 'Draft only', body: 'Hello draft', attach: ['doc.bin'] },
			routes,
			{ ...asUser, context: { openBytes } },
		);
		expect(draftOnly.result).toMatchObject({ sent: false, draftId: 'draft_1' });
		expect(draftOnly.seen.map((s) => `${s.method} ${s.path}`)).toEqual([
			'GET mail/v1/user_mailboxes/me/profile',
			'POST mail/v1/user_mailboxes/me/drafts',
		]);

		// Dry-run does not read body or attachment files and never leaks recipients or body
		const dryReadText = vi.fn(async (v: string) => v);
		const dryOpenBytes = vi.fn();
		const dryRes = await runCommand(
			'mail',
			'send',
			[],
			{
				'dry-run': true,
				to: ['private-target@example.com'],
				subject: 'Private Subject',
				body: 'Private Body Text',
				attach: ['secret.pdf'],
				send: true,
			},
			{},
			{ ...asUser, context: { readText: dryReadText, openBytes: dryOpenBytes } },
		);
		expect(dryReadText).not.toHaveBeenCalled();
		expect(dryOpenBytes).not.toHaveBeenCalled();
		expect(dryRes.seen).toEqual([]);
		const previewJson = JSON.stringify(dryRes.result);
		expect(previewJson).not.toContain('private-target@example.com');
		expect(previewJson).not.toContain('Private Subject');
		expect(previewJson).not.toContain('Private Body Text');

		// Explicit --send with --yes --confirm-high-risk + --reply-to fills reply headers and sends
		const replyRoutes = {
			...routes,
			[`GET mail/v1/user_mailboxes/me/messages/${MSG1}`]: () => ({
				message: {
					message_id: MSG1,
					smtp_message_id: '<orig-smtp@example.com>',
					subject: 'Budget',
					head_from: { mail_address: 'cfo@example.com' },
				},
			}),
		};
		const sent = await runCommand(
			'mail',
			'send',
			[],
			{ ...highRisk, 'reply-to': MSG1, body: 'Looks good!', send: true },
			replyRoutes,
			asUser,
		);
		expect(sent.result).toMatchObject({ sent: true, draftId: 'draft_1', message_id: 'msg_sent_1' });
		expect(sent.seen.map((s) => `${s.method} ${s.path}`)).toEqual([
			`GET mail/v1/user_mailboxes/me/messages/${MSG1}`,
			'GET mail/v1/user_mailboxes/me/profile',
			'POST mail/v1/user_mailboxes/me/drafts',
			'POST mail/v1/user_mailboxes/me/drafts/draft_1/send',
		]);
		const draftEml = parseMimeMessage(decodeBase64Url((sent.seen[2]!.body as { raw: string }).raw));
		expect(draftEml.subject).toBe('Re: Budget');
		expect(draftEml.inReplyTo).toBe('orig-smtp@example.com');
		expect(draftEml.to).toEqual([{ address: 'cfo@example.com' }]);
	});
});
