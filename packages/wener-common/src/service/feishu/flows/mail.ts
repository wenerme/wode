import {
	buildEmlBase64Url,
	FEISHU_MAIL_MAX_ATTACHMENTS_BYTES,
	FEISHU_MAIL_MAX_EML_BYTES,
	type MailAddress,
	type MailEmlAttachment,
	type MailEmlInlinePart,
	parseMailAddress,
	validateContentId,
	validateMailAddress,
	validateMailHeaderValue,
} from '@wener/client/feishu/mail';
import { FeishuServiceError, FeishuServiceErrorCodes } from '../errors';
import type { FeishuOperationName } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import { FeishuEpochSecondsSchema, FeishuMailEntityIdSchema, FeishuMailMailboxIdSchema } from '../spec-runtime';
import { type FeishuFlowOptions, feishuAsRecord } from './bind';
import { type FeishuByteSource, feishuReadBytes, feishuSameBytes } from './bytes';
import { type FeishuPlan, type FeishuStep, feishuRunPlan, feishuStep } from './plan';
import { FeishuFlowInputError, feishuParseFlowInput } from './report';

/**
 * Multi-step mail compose flow (`feishuComposeMail`): validates recipients, headers and attachment size limits
 * upfront, optionally reads the replied-to message and sender profile under one bound principal, builds a
 * Lark-compatible RFC 2822 EML, creates a draft, and ONLY sends when `send: true` is explicitly requested.
 *
 * If draft creation succeeds and sending fails or has an unknown outcome, `FeishuFlowError` carries `draftId`
 * in `report.detail` without ever re-creating the draft or blindly retrying delivery.
 */

export type FeishuComposeMailAttachmentInput =
	| { filename: string; contentType?: string; content: Uint8Array; ref?: never }
	| { filename: string; contentType?: string; ref: string; content?: never };

export type FeishuComposeMailInlineInput =
	| { filename: string; contentType?: string; contentId: string; content: Uint8Array; ref?: never }
	| { filename: string; contentType?: string; contentId: string; ref: string; content?: never };

export interface FeishuComposeMailInput {
	/** Owning mailbox (`"me"` default, or explicit email address). */
	mailboxId?: string;
	/** Sender address; when omitted, fetched from `getMailProfile` under the same principal. */
	from?: string | MailAddress;
	to?: readonly (string | MailAddress)[];
	cc?: readonly (string | MailAddress)[];
	bcc?: readonly (string | MailAddress)[];
	replyTo?: readonly (string | MailAddress)[];
	/** Original message ID to reply to; fetches metadata under the same principal to fill threading headers. */
	replyToMessageId?: string;
	subject?: string;
	text?: string;
	html?: string;
	attachments?: readonly FeishuComposeMailAttachmentInput[];
	inlines?: readonly FeishuComposeMailInlineInput[];
	/** Default `false` (save draft only). Only sends when explicitly `true`. */
	send?: boolean;
	/** Optional scheduled send time (Unix epoch seconds or ms), only allowed when `send: true`. */
	sendTime?: string | number;
	/** Allow saving a draft without recipients (ignored when `send: true`). */
	allowNoRecipients?: boolean;
	maxAttachmentBytes?: number;
	maxEmlBytes?: number;
}

export interface FeishuComposeMailResult {
	sent: boolean;
	draftId: string;
	draft?: Record<string, unknown>;
	message_id?: string;
	thread_id?: string;
	[key: string]: unknown;
}

/** Fixed ASCII placeholder base64url EML used strictly for dry-run previews (contains no user values). */
const PREVIEW_PLACEHOLDER_RAW = 'Q29udGVudC1UeXBlOiB0ZXh0L3BsYWluCg==';
const READ_PROFILE_ROUTE = {
	method: 'GET',
	path: '/open-apis/mail/v1/user_mailboxes/{user_mailbox_id}/profile',
} as const;
const READ_MESSAGE_ROUTE = {
	method: 'GET',
	path: '/open-apis/mail/v1/user_mailboxes/{user_mailbox_id}/messages/{message_id}',
} as const;

function parseAddressEntry(entry: string | MailAddress, label: string): MailAddress {
	try {
		return typeof entry === 'string' ? parseMailAddress(entry) : validateMailAddress(entry, label);
	} catch (error) {
		throw new FeishuFlowInputError(error instanceof Error ? error.message : `Invalid ${label}`);
	}
}

function parseAddressList(entries: readonly (string | MailAddress)[] | undefined, label: string): MailAddress[] {
	if (!entries?.length) return [];
	return entries.map((entry) => parseAddressEntry(entry, label));
}

function buildReplySubject(origSubject: string): string {
	const trimmed = origSubject.trim();
	if (!trimmed) return 'Re:';
	return /^re\s*:/iu.test(trimmed) ? trimmed : `Re: ${trimmed}`;
}

function buildReferencesHeader(origRefs: string | undefined, smtpMessageId: string): string {
	const cleanedId = smtpMessageId.trim().replace(/^</u, '').replace(/>$/u, '');
	const token = `<${cleanedId}>`;
	const existing = (origRefs ?? '').trim().split(/\s+/u).filter(Boolean);
	if (!existing.includes(token)) existing.push(token);
	return existing.join(' ');
}

function extractReplyRecipient(msg: Record<string, unknown>): MailAddress | undefined {
	const replyTo = typeof msg.reply_to === 'string' ? msg.reply_to.trim() : '';
	if (replyTo) {
		try {
			return parseMailAddress(replyTo);
		} catch {
			// Fall back to head_from when reply_to is non-standard.
		}
	}
	const headFrom = feishuAsRecord(msg.head_from);
	const mailAddr = typeof headFrom.mail_address === 'string' ? headFrom.mail_address.trim() : '';
	if (!mailAddr) return undefined;
	const name = typeof headFrom.name === 'string' && headFrom.name.trim() ? headFrom.name.trim() : undefined;
	try {
		return validateMailAddress({ ...(name ? { name } : {}), address: mailAddr }, 'reply recipient');
	} catch {
		return undefined;
	}
}

async function readRefBytes(
	ref: string,
	remainingBudget: number,
	maxAttachmentBytes: number,
	sourcePort: NonNullable<FeishuFlowOptions['ports']>['source'],
	signal?: AbortSignal,
): Promise<Uint8Array> {
	if (!sourcePort) {
		throw new FeishuFlowInputError('Host does not support reading attachment files');
	}
	let source: FeishuByteSource | undefined;
	try {
		source = await sourcePort(ref, { signal });
		if (source.size > remainingBudget) {
			throw new FeishuFlowInputError(`Total attachment size exceeds maximum limit of ${maxAttachmentBytes} bytes`);
		}
		const bytes = await feishuReadBytes(source, signal);
		if (bytes.byteLength !== source.size) {
			throw new FeishuFlowInputError('Attachment file changed while reading');
		}
		if (source.stat) {
			const after = await source.stat({ signal });
			if (!feishuSameBytes(source, after)) {
				throw new FeishuFlowInputError('Attachment file changed while reading');
			}
		}
		return bytes;
	} finally {
		await source?.close?.();
	}
}

/** Operations a compose invocation may call, in order, for gate checks before reading files or credentials. */
export function feishuComposeMailTools(
	input: Pick<FeishuComposeMailInput, 'from' | 'replyToMessageId' | 'send'>,
): readonly [FeishuOperationName, ...FeishuOperationName[]] {
	const tools: FeishuOperationName[] = [];
	if (input.replyToMessageId !== undefined) tools.push('getMailMessage');
	if (input.from === undefined) tools.push('getMailProfile');
	tools.push('createMailDraft');
	if (input.send === true) tools.push('sendMailDraft');
	return tools as unknown as readonly [FeishuOperationName, ...FeishuOperationName[]];
}

export interface FeishuComposeMailPlanHooks {
	/** Deferred body loader used by CLI (`--body-file`/`--html-file`) so `--dry-run` never reads local files. */
	loadBody?: () => Promise<{ text?: string; html?: string }>;
	ports?: FeishuFlowOptions['ports'];
	signal?: AbortSignal;
}

/**
 * Validate compose inputs upfront and build a {@link FeishuPlan}.
 * Dry-run previews never call upstream reads, `loadBody`, or `ports.source` and never expose recipients or body.
 */
export function feishuComposeMailPlan(
	input: FeishuComposeMailInput,
	hooks: FeishuComposeMailPlanHooks = {},
): FeishuPlan {
	const mailboxId = feishuParseFlowInput(FeishuMailMailboxIdSchema, input.mailboxId);
	const from = input.from === undefined ? undefined : parseAddressEntry(input.from, 'From address');
	const to = parseAddressList(input.to, 'To address');
	const cc = parseAddressList(input.cc, 'Cc address');
	const bcc = parseAddressList(input.bcc, 'Bcc address');
	const replyTo = parseAddressList(input.replyTo, 'Reply-To address');
	const replyToMessageId =
		input.replyToMessageId === undefined
			? undefined
			: feishuParseFlowInput(FeishuMailEntityIdSchema, input.replyToMessageId);
	const send = input.send === true;
	const sendTime =
		input.sendTime === undefined ? undefined : feishuParseFlowInput(FeishuEpochSecondsSchema, input.sendTime);
	if (sendTime !== undefined && !send) {
		throw new FeishuFlowInputError('sendTime can only be used when send is true');
	}

	if (input.subject !== undefined) {
		try {
			validateMailHeaderValue(input.subject, 'Subject');
		} catch (error) {
			throw new FeishuFlowInputError(error instanceof Error ? error.message : 'Invalid Subject');
		}
	}

	const maxAttachmentBytes = input.maxAttachmentBytes ?? FEISHU_MAIL_MAX_ATTACHMENTS_BYTES;
	const maxEmlBytes = input.maxEmlBytes ?? FEISHU_MAIL_MAX_EML_BYTES;
	if (!Number.isSafeInteger(maxAttachmentBytes) || maxAttachmentBytes < 1) {
		throw new FeishuFlowInputError('maxAttachmentBytes must be a positive integer');
	}
	if (!Number.isSafeInteger(maxEmlBytes) || maxEmlBytes < 1024) {
		throw new FeishuFlowInputError('maxEmlBytes must be at least 1024');
	}

	const attachments = input.attachments ?? [];
	const inlines = input.inlines ?? [];
	let knownAttachmentBytes = 0;
	for (const att of attachments) {
		try {
			validateMailHeaderValue(att.filename, 'attachment filename');
			if (att.contentType) validateMailHeaderValue(att.contentType, 'attachment contentType');
		} catch (error) {
			throw new FeishuFlowInputError(error instanceof Error ? error.message : 'Invalid attachment metadata');
		}
		if (att.content) knownAttachmentBytes += att.content.byteLength;
	}
	for (const il of inlines) {
		try {
			validateMailHeaderValue(il.filename, 'inline filename');
			if (il.contentType) validateMailHeaderValue(il.contentType, 'inline contentType');
			validateContentId(il.contentId);
		} catch (error) {
			throw new FeishuFlowInputError(error instanceof Error ? error.message : 'Invalid inline part metadata');
		}
		if (il.content) knownAttachmentBytes += il.content.byteLength;
	}
	if (knownAttachmentBytes > maxAttachmentBytes) {
		throw new FeishuFlowInputError(
			`Total attachment size (${knownAttachmentBytes} bytes) exceeds maximum limit of ${maxAttachmentBytes} bytes`,
		);
	}

	const hasRecipients = to.length + cc.length + bcc.length > 0;
	if (send && !hasRecipients && !replyToMessageId) {
		throw new FeishuFlowInputError('At least one recipient (to, cc or bcc) or replyToMessageId is required to send');
	}
	if (!send && !input.allowNoRecipients && !hasRecipients && !replyToMessageId) {
		throw new FeishuFlowInputError('At least one recipient (to, cc or bcc) or replyToMessageId is required');
	}

	const hasBodySource = input.text !== undefined || input.html !== undefined || hooks.loadBody !== undefined;
	if (!hasBodySource) {
		throw new FeishuFlowInputError('Provide a text or HTML body');
	}

	const createStepFor = (raw: string): FeishuStep =>
		feishuStep({
			tool: 'createMailDraft',
			label: 'create draft',
			input: () => ({ mailboxId, raw }),
			produces: {
				name: 'draft_id',
				format: FeishuMailEntityIdSchema,
				placeholder: 'draft_preview',
				read: (output) => feishuAsRecord(feishuAsRecord(output).draft).id,
			},
		});

	const sendStep = (): FeishuStep =>
		feishuStep({
			tool: 'sendMailDraft',
			label: 'send draft',
			uses: ['draft_id'],
			input: ({ draft_id }) => ({
				mailboxId,
				draftId: draft_id!,
				...(sendTime === undefined ? {} : { sendTime }),
			}),
		});

	return {
		async build(read) {
			let resolvedFrom = from;
			let resolvedSubject = input.subject;
			let resolvedTo = [...to];
			let inReplyTo: string | undefined;
			let references: string | undefined;

			if (replyToMessageId) {
				const origResp = await read('getMailMessage', {
					mailboxId,
					messageId: replyToMessageId,
					format: 'metadata',
				});
				const origMsg = feishuAsRecord(feishuAsRecord(origResp).message);
				const smtpId = typeof origMsg.smtp_message_id === 'string' ? origMsg.smtp_message_id.trim() : '';
				if (smtpId) {
					inReplyTo = smtpId;
					references = buildReferencesHeader(
						typeof origMsg.references === 'string' ? origMsg.references : undefined,
						smtpId,
					);
				}
				if (resolvedSubject === undefined && typeof origMsg.subject === 'string') {
					resolvedSubject = buildReplySubject(origMsg.subject);
				}
				if (resolvedTo.length === 0 && cc.length === 0 && bcc.length === 0) {
					const replyTarget = extractReplyRecipient(origMsg);
					if (!replyTarget) {
						throw new FeishuFlowInputError(
							'Could not derive reply recipient from the original message; pass --to explicitly',
						);
					}
					resolvedTo = [replyTarget];
				}
			}

			if (!resolvedFrom) {
				let profile: Record<string, unknown>;
				try {
					profile = feishuAsRecord(await read('getMailProfile', { mailboxId }));
				} catch (error) {
					if (
						mailboxId !== 'me' &&
						error instanceof FeishuServiceError &&
						error.code === FeishuServiceErrorCodes.OperationFailed
					) {
						throw new FeishuFlowInputError(
							'Could not resolve sender address from profile for shared mailbox; pass --from explicitly',
						);
					}
					throw error;
				}
				const primary = typeof profile.primary_email_address === 'string' ? profile.primary_email_address.trim() : '';
				if (!primary) {
					throw new FeishuFlowInputError(
						mailboxId !== 'me'
							? 'Mailbox profile returned no primary email address for shared mailbox; pass --from explicitly'
							: 'Feishu Mail profile returned no primary email address; pass --from explicitly or verify mailbox activation',
					);
				}
				resolvedFrom = parseAddressEntry(primary, 'From address');
			}

			const loadedBody = hooks.loadBody ? await hooks.loadBody() : {};
			const text = input.text ?? loadedBody.text;
			const html = input.html ?? loadedBody.html;
			if (!text && !html) {
				throw new FeishuFlowInputError('Email body must not be empty');
			}

			// Resolve attachment & inline bytes with cumulative size enforcement.
			let remainingBudget = maxAttachmentBytes - knownAttachmentBytes;
			const resolvedAttachments: MailEmlAttachment[] = [];
			for (const att of attachments) {
				if (att.content) {
					resolvedAttachments.push({
						filename: att.filename,
						...(att.contentType ? { contentType: att.contentType } : {}),
						content: att.content,
					});
				} else {
					const bytes = await readRefBytes(
						att.ref,
						remainingBudget,
						maxAttachmentBytes,
						hooks.ports?.source,
						hooks.signal,
					);
					remainingBudget -= bytes.byteLength;
					resolvedAttachments.push({
						filename: att.filename,
						...(att.contentType ? { contentType: att.contentType } : {}),
						content: bytes,
					});
				}
			}

			const resolvedInlines: MailEmlInlinePart[] = [];
			for (const il of inlines) {
				if (il.content) {
					resolvedInlines.push({
						filename: il.filename,
						...(il.contentType ? { contentType: il.contentType } : {}),
						contentId: il.contentId,
						content: il.content,
					});
				} else {
					const bytes = await readRefBytes(
						il.ref,
						remainingBudget,
						maxAttachmentBytes,
						hooks.ports?.source,
						hooks.signal,
					);
					remainingBudget -= bytes.byteLength;
					resolvedInlines.push({
						filename: il.filename,
						...(il.contentType ? { contentType: il.contentType } : {}),
						contentId: il.contentId,
						content: bytes,
					});
				}
			}

			let rawEml: string;
			try {
				rawEml = buildEmlBase64Url({
					from: resolvedFrom,
					to: resolvedTo,
					cc,
					bcc,
					replyTo,
					subject: resolvedSubject ?? '',
					...(inReplyTo ? { inReplyTo, lmsReplyToMessageId: replyToMessageId } : {}),
					...(references ? { references } : {}),
					...(text !== undefined ? { text } : {}),
					...(html !== undefined ? { html } : {}),
					attachments: resolvedAttachments,
					inlines: resolvedInlines,
					allowNoRecipients: !send && input.allowNoRecipients === true,
					maxAttachmentBytes,
					maxEmlBytes,
				});
			} catch (error) {
				throw new FeishuFlowInputError(error instanceof Error ? error.message : 'Failed to build EML');
			}

			const steps: FeishuStep[] = [createStepFor(rawEml)];
			if (send) steps.push(sendStep());
			return steps;
		},
		preview() {
			const reads: { method: 'GET'; path: string }[] = [];
			if (replyToMessageId) reads.push(READ_MESSAGE_ROUTE);
			if (!from) reads.push(READ_PROFILE_ROUTE);
			const steps: FeishuStep[] = [createStepFor(PREVIEW_PLACEHOLDER_RAW)];
			if (send) steps.push(sendStep());
			return {
				steps,
				info: {
					...(reads.length ? { reads } : {}),
					mode: send ? 'draft-and-send' : 'draft-only',
					note: send
						? 'Builds EML locally, creates a draft, and sends it; attachments and body content are not read or shown in dry-run'
						: 'Builds EML locally and saves a draft only (pass --send to deliver); attachments and body content are not read or shown in dry-run',
				},
			};
		},
		progress(completed, values, outcome) {
			if (completed >= 1 && values.draft_id) {
				if (outcome === 'unknown') {
					return `Draft ${values.draft_id} was created, but the send outcome is unknown; verify delivery before sending draft ${values.draft_id} again`;
				}
				return `Draft ${values.draft_id} was created, but sending failed (${outcome}); do not re-create the draft—inspect or send draft ${values.draft_id} explicitly`;
			}
			return '';
		},
		detail(completed, values, outcome) {
			if (completed >= 1 && values.draft_id) {
				return { draftId: values.draft_id, sent: false, outcome };
			}
			return {};
		},
		result(done) {
			const out = feishuAsRecord(done.output);
			const draftId = done.values.draft_id ?? '';
			return {
				sent: send,
				draftId,
				...out,
			} satisfies FeishuComposeMailResult;
		},
	};
}

/**
 * Compose a Feishu email as a draft (default) or send it (`send: true`).
 * Runs every read and write bound to one caller principal.
 */
export async function feishuComposeMail(
	service: IFeishuService,
	input: FeishuComposeMailInput,
	options: FeishuFlowOptions = {},
): Promise<unknown> {
	const plan = feishuComposeMailPlan(input, { ports: options.ports, signal: options.signal });
	return feishuRunPlan(service, 'mail send', plan, feishuComposeMailTools(input), options);
}
