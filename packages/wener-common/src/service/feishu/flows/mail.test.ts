import { decodeBase64Url, parseMimeMessage, utf8Encode } from '@wener/client/feishu/mail';
import { describe, expect, it, vi } from 'vitest';
import { feishuByteSource } from './bytes';
import { fixtureService, lost, PROVIDER_USER, providerService, rejected } from './flows.fixture';
import { feishuComposeMail } from './mail';
import { FeishuFlowError, FeishuFlowInputError } from './report';

describe('feishuComposeMail flow', () => {
	it('creates a draft by default (without sending) through an in-process provider as user', async () => {
		const { service, requests } = providerService({
			'GET mail/v1/user_mailboxes/me/profile': () => ({ primary_email_address: 'alice@example.com' }),
			'POST mail/v1/user_mailboxes/me/drafts': () => ({
				draft: { id: 'draft_1', message: { subject: 'Weekly update' } },
			}),
		});

		const result = (await feishuComposeMail(
			service,
			{
				to: ['bob@example.com'],
				cc: ['carol@example.com'],
				subject: 'Weekly update',
				text: 'Hello team',
				html: '<p>Hello <b>team</b></p>',
				attachments: [{ filename: 'note.txt', contentType: 'text/plain', content: utf8Encode('attached') }],
			},
			{ identity: 'user' },
		)) as Record<string, unknown>;

		expect(result).toMatchObject({ sent: false, draftId: 'draft_1' });
		expect(requests.map((r) => r.route)).toEqual([
			'GET mail/v1/user_mailboxes/me/profile',
			'POST mail/v1/user_mailboxes/me/drafts',
		]);
		expect(requests.every((r) => r.auth === PROVIDER_USER)).toBe(true);

		const raw = (requests[1]!.body as { raw: string }).raw;
		const parsed = parseMimeMessage(decodeBase64Url(raw));
		expect(parsed.from).toEqual([{ address: 'alice@example.com' }]);
		expect(parsed.to).toEqual([{ address: 'bob@example.com' }]);
		expect(parsed.cc).toEqual([{ address: 'carol@example.com' }]);
		expect(parsed.subject).toBe('Weekly update');
		expect(parsed.text?.trim()).toBe('Hello team');
		expect(parsed.html?.trim()).toBe('<p>Hello <b>team</b></p>');
		expect(parsed.attachments).toHaveLength(1);
		expect(parsed.attachments[0]?.filename).toBe('note.txt');
		await service.close();
	});

	it('resolves reply headers under the same principal and sends only when send: true', async () => {
		const { service, requests } = providerService({
			'GET mail/v1/user_mailboxes/me/messages/msg_orig': () => ({
				message: {
					message_id: 'msg_orig',
					smtp_message_id: '<orig-1@example.com>',
					references: '<root-0@example.com>',
					subject: 'Contract review',
					head_from: { mail_address: 'partner@example.com', name: 'Partner' },
				},
			}),
			'GET mail/v1/user_mailboxes/me/profile': () => ({ primary_email_address: 'alice@example.com' }),
			'POST mail/v1/user_mailboxes/me/drafts': () => ({ draft: { id: 'draft_reply_1' } }),
			'POST mail/v1/user_mailboxes/me/drafts/draft_reply_1/send': () => ({
				message_id: 'msg_sent_1',
				thread_id: 'th_1',
			}),
		});

		const result = (await feishuComposeMail(
			service,
			{
				replyToMessageId: 'msg_orig',
				text: 'Approved, thanks!',
				send: true,
				sendTime: 1798732800,
			},
			{ identity: 'user' },
		)) as Record<string, unknown>;

		expect(result).toMatchObject({ sent: true, draftId: 'draft_reply_1', message_id: 'msg_sent_1', thread_id: 'th_1' });
		expect(requests.map((r) => r.route)).toEqual([
			'GET mail/v1/user_mailboxes/me/messages/msg_orig',
			'GET mail/v1/user_mailboxes/me/profile',
			'POST mail/v1/user_mailboxes/me/drafts',
			'POST mail/v1/user_mailboxes/me/drafts/draft_reply_1/send',
		]);
		expect(requests.every((r) => r.auth === PROVIDER_USER)).toBe(true);
		expect(requests[3]!.body).toEqual({ send_time: '1798732800' });

		const parsed = parseMimeMessage(decodeBase64Url((requests[2]!.body as { raw: string }).raw));
		expect(parsed.subject).toBe('Re: Contract review');
		expect(parsed.to).toEqual([{ name: 'Partner', address: 'partner@example.com' }]);
		expect(parsed.inReplyTo).toBe('orig-1@example.com');
		expect(parsed.references).toBe('<root-0@example.com> <orig-1@example.com>');
		await service.close();
	});

	it('reports draftId in FeishuFlowError without retrying when send fails or outcome is unknown', async () => {
		for (const [kind, fail] of [
			['rejected', rejected],
			['unknown', lost],
		] as const) {
			const { service, calls } = fixtureService({
				createMailDraft: () => ({ draft: { id: `draft_${kind}` } }),
				sendMailDraft: () => {
					throw fail();
				},
			});

			const error = await feishuComposeMail(
				service,
				{
					from: 'alice@example.com',
					to: ['bob@example.com'],
					subject: 'Important',
					text: 'Body',
					send: true,
				},
				{ identity: 'user' },
			).catch((e: unknown) => e);

			expect(error).toBeInstanceOf(FeishuFlowError);
			const flowErr = error as FeishuFlowError;
			expect(flowErr.report.detail).toMatchObject({ draftId: `draft_${kind}`, sent: false, outcome: kind });
			expect(flowErr.message).toContain(`draft_${kind}`);
			// Exactly one createMailDraft and one sendMailDraft: never re-create or retry send.
			expect(calls.map((c) => c.tool)).toEqual(['whoami', 'createMailDraft', 'sendMailDraft']);
			expect(calls[1]?.principal).toBe('cli_app:ou_owner');
			expect(calls[2]?.principal).toBe('cli_app:ou_owner');
		}
	});

	it('previews dry-run without reading attachment sources, calling reads, or leaking recipients/body', async () => {
		const sourcePort = vi.fn(async () => feishuByteSource(utf8Encode('secret-attachment')));
		const { service, requests } = providerService({});

		const preview = await feishuComposeMail(
			service,
			{
				to: ['secret-recipient@example.com'],
				subject: 'Top Secret Subject',
				text: 'Top Secret Body Content',
				attachments: [{ filename: 'secret.pdf', ref: '@secret.pdf' }],
				send: true,
			},
			{ identity: 'user', dryRun: true, ports: { source: sourcePort } },
		);

		expect(sourcePort).not.toHaveBeenCalled();
		expect(requests).toEqual([]);
		const serialized = JSON.stringify(preview);
		expect(serialized).not.toContain('secret-recipient@example.com');
		expect(serialized).not.toContain('Top Secret Subject');
		expect(serialized).not.toContain('Top Secret Body Content');
		expect(preview).toMatchObject({ dryRun: true, mode: 'draft-and-send' });
		await service.close();
	});

	it('validates recipient addresses, sendTime and total attachment size locally before HTTP', async () => {
		const { service, calls } = fixtureService({});

		await expect(
			feishuComposeMail(service, { from: 'alice@example.com', to: ['not-an-email'], text: 'hi' }),
		).rejects.toBeInstanceOf(FeishuFlowInputError);

		await expect(
			feishuComposeMail(service, {
				from: 'alice@example.com',
				to: ['bob@example.com'],
				text: 'hi',
				sendTime: 1798732800,
			}),
		).rejects.toThrow(/sendTime can only be used/u);

		await expect(
			feishuComposeMail(service, {
				from: 'alice@example.com',
				to: ['bob@example.com'],
				text: 'hi',
				attachments: [{ filename: 'big.bin', content: new Uint8Array(2048) }],
				maxAttachmentBytes: 1024,
			}),
		).rejects.toThrow(/Total attachment size/u);

		expect(calls).toEqual([]);
	});

	it('uses the configured shared mailboxId when resolving profile and explains --from on failure', async () => {
		const shared = 'team@example.com';
		const encodedShared = encodeURIComponent(shared);

		// Profile succeeds for shared mailbox
		const okRun = providerService({
			[`GET mail/v1/user_mailboxes/${encodedShared}/profile`]: () => ({ primary_email_address: shared }),
			[`POST mail/v1/user_mailboxes/${encodedShared}/drafts`]: () => ({ draft: { id: 'draft_shared_1' } }),
		});
		const res = (await feishuComposeMail(
			okRun.service,
			{ mailboxId: shared, to: ['bob@example.com'], subject: 'Shared', text: 'Hi from shared' },
			{ identity: 'user' },
		)) as Record<string, unknown>;
		expect(res).toMatchObject({ sent: false, draftId: 'draft_shared_1' });
		expect(okRun.requests.map((r) => r.route)).toEqual([
			`GET mail/v1/user_mailboxes/${encodedShared}/profile`,
			`POST mail/v1/user_mailboxes/${encodedShared}/drafts`,
		]);
		await okRun.service.close();

		// Profile fails on shared mailbox -> clear FeishuFlowInputError asking for --from (no draft created)
		const failRun = providerService({
			[`GET mail/v1/user_mailboxes/${encodedShared}/profile`]: () =>
				Response.json({ code: 1234001, msg: 'only me supported' }, { status: 400 }),
		});
		await expect(
			feishuComposeMail(
				failRun.service,
				{ mailboxId: shared, to: ['bob@example.com'], subject: 'Shared', text: 'Hi' },
				{ identity: 'user' },
			),
		).rejects.toThrow(/shared mailbox; pass --from explicitly/u);
		expect(failRun.requests.map((r) => r.route)).toEqual([`GET mail/v1/user_mailboxes/${encodedShared}/profile`]);
		await failRun.service.close();

		// Explicit from bypasses profile lookup on shared mailbox
		const explicitRun = providerService({
			[`POST mail/v1/user_mailboxes/${encodedShared}/drafts`]: () => ({ draft: { id: 'draft_shared_2' } }),
		});
		const res2 = (await feishuComposeMail(
			explicitRun.service,
			{ mailboxId: shared, from: shared, to: ['bob@example.com'], subject: 'Shared', text: 'Direct' },
			{ identity: 'user' },
		)) as Record<string, unknown>;
		expect(res2).toMatchObject({ sent: false, draftId: 'draft_shared_2' });
		expect(explicitRun.requests.map((r) => r.route)).toEqual([`POST mail/v1/user_mailboxes/${encodedShared}/drafts`]);
		await explicitRun.service.close();
	});
});
