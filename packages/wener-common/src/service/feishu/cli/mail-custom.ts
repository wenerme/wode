import { encodeBase64Url, FEISHU_MAIL_MAX_EML_BYTES, validateContentId } from '@wener/client/feishu/mail';
import { type ServiceCliInputContext, serviceCliString, serviceCliStrings } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import {
	type FeishuComposeMailAttachmentInput,
	type FeishuComposeMailInlineInput,
	feishuComposeMailPlan,
	feishuComposeMailTools,
} from '../flows/mail';
import { feishuCommand } from './command';
import {
	feishuArg,
	feishuBaseName,
	feishuFileSource,
	feishuOneOf,
	feishuOpenLocalFile,
	feishuReadLocalFile,
	feishuReadText,
} from './input';
import { feishuCliTable } from './output';

const PREVIEW_PLACEHOLDER_RAW = 'Q29udGVudC1UeXBlOiB0ZXh0L3BsYWluCg==';
const MAX_BODY_TEXT_BYTES = 4 * 1024 * 1024;

function guessInlineContentType(filename: string): string {
	const ext = filename.toLowerCase().split('.').pop();
	switch (ext) {
		case 'png':
			return 'image/png';
		case 'jpg':
		case 'jpeg':
			return 'image/jpeg';
		case 'gif':
			return 'image/gif';
		case 'webp':
			return 'image/webp';
		case 'svg':
			return 'image/svg+xml';
		default:
			return 'application/octet-stream';
	}
}

async function resolveRawEmlOption(context: ServiceCliInputContext): Promise<string> {
	const chosen = feishuOneOf(context.options, ['raw', 'eml-file']);
	if (chosen.name === 'raw') {
		return chosen.value.trim();
	}
	if (!chosen.value.trim()) throw new ServiceCliInputError('--eml-file requires a file path');
	// Dry-run previews never read local EML bytes.
	if (context.options['dry-run'] === true) return PREVIEW_PLACEHOLDER_RAW;
	const bytes = await feishuReadLocalFile(
		context,
		feishuFileSource(chosen.value),
		'eml-file',
		FEISHU_MAIL_MAX_EML_BYTES,
	);
	return encodeBase64Url(bytes, true);
}

const mailDraftCreate = feishuCommand('createMailDraft', {
	group: 'mail draft',
	name: 'create',
	description: 'Create a mail draft from a base64url raw EML string (--raw) or a local .eml file (--eml-file)',
	examples: [
		{ command: 'woctl feishu --as user mail draft create --eml-file draft.eml --yes' },
		{ command: 'woctl feishu --as user mail draft create --raw <base64url-eml> --yes' },
	],
	table: feishuCliTable('mailDraft'),
	options: [
		{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
		{ name: 'raw', description: 'Base64url-encoded RFC 2822 EML string (mutually exclusive with --eml-file)' },
		{ name: 'eml-file', description: 'Local .eml file path (or - for stdin); mutually exclusive with --raw' },
	],
	requires: [{ when: ['eml-file'], ports: ['readBytes'] }],
	async input(context) {
		const mailboxId = serviceCliString(context.options, 'mailbox');
		const raw = await resolveRawEmlOption(context);
		return { mailboxId, raw };
	},
});

const mailDraftUpdate = feishuCommand('updateMailDraft', {
	group: 'mail draft',
	name: 'update',
	argument: 'draft-id',
	description: 'Replace an existing mail draft from --raw base64url EML or a local --eml-file',
	examples: [{ command: 'woctl feishu --as user mail draft update <draft-id> --eml-file updated.eml --yes' }],
	table: feishuCliTable('mailDraft'),
	options: [
		{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
		{ name: 'raw', description: 'Base64url-encoded RFC 2822 EML string (mutually exclusive with --eml-file)' },
		{ name: 'eml-file', description: 'Local .eml file path (or - for stdin); mutually exclusive with --raw' },
	],
	requires: [{ when: ['eml-file'], ports: ['readBytes'] }],
	async input(context) {
		const draftId = feishuArg(context.args, 0, 'Draft ID');
		const mailboxId = serviceCliString(context.options, 'mailbox');
		const raw = await resolveRawEmlOption(context);
		return { mailboxId, draftId, raw };
	},
});

function parseInlineOption(raw: string): FeishuComposeMailInlineInput {
	const eq = raw.indexOf('=');
	if (eq <= 0 || eq === raw.length - 1) {
		throw new ServiceCliInputError('--inline must be in the form <cid>=<path>');
	}
	const contentId = raw.slice(0, eq).trim();
	const path = raw.slice(eq + 1).trim();
	try {
		validateContentId(contentId);
	} catch {
		throw new ServiceCliInputError('Invalid --inline Content-ID');
	}
	const filename = feishuBaseName(path);
	if (!filename) throw new ServiceCliInputError('--inline path must name a file');
	return {
		contentId,
		filename,
		contentType: guessInlineContentType(filename),
		ref: feishuFileSource(path),
	};
}

function parseAttachOption(raw: string): FeishuComposeMailAttachmentInput {
	const path = raw.trim();
	const filename = feishuBaseName(path);
	if (!filename) throw new ServiceCliInputError('--attach path must name a file');
	return {
		filename,
		contentType: 'application/octet-stream',
		ref: feishuFileSource(path),
	};
}

const mailSend = feishuCommand(['getMailMessage', 'getMailProfile', 'createMailDraft', 'sendMailDraft'], {
	group: 'mail',
	name: 'send',
	description:
		'Compose an email and save it as a draft by default (returns draftId); pass --send to deliver immediately or at --send-time',
	examples: [
		{
			command: 'woctl feishu --as user mail send --to bob@example.com --subject "Update" --body "Draft text" --yes',
			description: 'Save a draft without sending',
		},
		{
			command:
				'woctl feishu --as user mail send --to bob@example.com --subject "Update" --body "Hello" --attach report.pdf --send --yes --confirm-high-risk',
			description: 'Create a draft with attachment and send it',
		},
		{
			command: 'woctl feishu --as user mail send --reply-to <message-id> --body "Thanks!" --yes',
			description: 'Draft a reply with automatic In-Reply-To and References headers',
		},
	],
	options: [
		{ name: 'mailbox', description: 'Owning mailbox email address or me (default: me)' },
		{ name: 'from', description: 'Sender email address (defaults to mailbox primary address via profile)' },
		{ name: 'to', description: 'Recipient email address (repeatable)', repeatable: true },
		{ name: 'cc', description: 'CC recipient email address (repeatable)', repeatable: true },
		{ name: 'bcc', description: 'BCC recipient email address (repeatable)', repeatable: true },
		{
			name: 'reply-to',
			description: 'Original message ID to reply to (fills In-Reply-To, References and Re: subject)',
		},
		{ name: 'subject', description: 'Email subject (optional with --reply-to)' },
		{ name: 'body', description: 'Plain-text body, @file or - for stdin' },
		{ name: 'html', description: 'HTML body, @file or - for stdin' },
		{ name: 'attach', description: 'Attachment file path (repeatable)', repeatable: true },
		{ name: 'inline', description: 'Inline CID image as <cid>=<path> (repeatable)', repeatable: true },
		{
			name: 'send',
			type: 'boolean',
			description: 'Actually send the created draft (high-risk: requires --yes --confirm-high-risk)',
		},
		{
			name: 'send-time',
			description: 'Scheduled send Unix epoch seconds (10 digits) or ms (13 digits); requires --send',
		},
	],
	requires: [
		{ when: ['attach'], ports: ['openBytes'] },
		{ when: ['inline'], ports: ['openBytes'] },
	],
	select(context) {
		const from = serviceCliString(context.options, 'from');
		const replyToMessageId = serviceCliString(context.options, 'reply-to');
		const send = context.options.send === true;
		return feishuComposeMailTools({ from, replyToMessageId, send });
	},
	adjustRisk: {
		risk: (context) => (context.options.send === true ? 'high-risk-write' : 'write'),
		confirmText:
			'saves a draft with --yes and a writable service; pass --send --yes --confirm-high-risk to actually send the email',
	},
	steps(context) {
		const mailboxId = serviceCliString(context.options, 'mailbox');
		const from = serviceCliString(context.options, 'from');
		const to = serviceCliStrings(context.options, 'to');
		const cc = serviceCliStrings(context.options, 'cc');
		const bcc = serviceCliStrings(context.options, 'bcc');
		const replyToMessageId = serviceCliString(context.options, 'reply-to');
		const subject = serviceCliString(context.options, 'subject');
		const rawBody = serviceCliString(context.options, 'body');
		const rawHtml = serviceCliString(context.options, 'html');
		const send = context.options.send === true;
		const sendTime = serviceCliString(context.options, 'send-time');
		const rawAttachments = serviceCliStrings(context.options, 'attach') ?? [];
		const rawInlines = serviceCliStrings(context.options, 'inline') ?? [];

		if (rawBody === undefined && rawHtml === undefined) {
			throw new ServiceCliInputError('Provide --body and/or --html');
		}
		if (rawInlines.length > 0 && rawHtml === undefined) {
			throw new ServiceCliInputError('--inline requires --html');
		}

		const attachments = rawAttachments.map(parseAttachOption);
		const inlines = rawInlines.map(parseInlineOption);

		return feishuComposeMailPlan(
			{
				mailboxId,
				from,
				to,
				cc,
				bcc,
				replyToMessageId,
				subject,
				attachments,
				inlines,
				send,
				sendTime,
			},
			{
				// Deferred so `--dry-run` never reads body/html files or stdin, nor opens attachment files.
				loadBody: async () => {
					const text =
						rawBody === undefined
							? undefined
							: await feishuReadText(context, rawBody, 'Feishu mail body', MAX_BODY_TEXT_BYTES);
					const html =
						rawHtml === undefined
							? undefined
							: await feishuReadText(context, rawHtml, 'Feishu mail HTML body', MAX_BODY_TEXT_BYTES);
					return { text, html };
				},
				ports: {
					source: (ref) => feishuOpenLocalFile(context, ref, 'attach'),
				},
			},
		);
	},
});

export const feishuMailCustomCommands = {
	mailDraftCreate,
	mailDraftUpdate,
	mailSend,
};
