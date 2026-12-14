import { type CliOptions, CliUsageError } from '@wener/common/cli';
import { redact } from '@wener/common/redact';
import { ServiceCliRedactOption } from '@wener/common/service/cli';
import { optionNumber, optionStrings, writeCommandOutput } from '../command-utils';
import type { CliExecution, WoctlCommand } from '../createCli';
import { parseFeishuHostIdentity } from './feishu-identity';

const eventTypes = [
	['im.message.receive_v1', 'Message received'],
	['im.message.message_read_v1', 'Message read'],
	['im.message.recalled_v1', 'Message recalled'],
	['im.message.reaction.created_v1', 'Reaction added'],
	['im.message.reaction.deleted_v1', 'Reaction removed'],
	['im.chat.updated_v1', 'Chat updated'],
	['im.chat.disbanded_v1', 'Chat disbanded'],
	['im.chat.member.bot.added_v1', 'Bot added to chat'],
	['im.chat.member.bot.deleted_v1', 'Bot removed from chat'],
	['im.chat.member.user.added_v1', 'User added to chat'],
	['im.chat.member.user.withdrawn_v1', 'User invite withdrawn from chat'],
	['im.chat.member.user.deleted_v1', 'User removed from chat'],
	['contact.user.created_v3', 'User created'],
	['contact.user.updated_v3', 'User updated'],
	['contact.user.deleted_v3', 'User deleted'],
	['contact.department.created_v3', 'Department created'],
	['contact.department.updated_v3', 'Department updated'],
	['contact.department.deleted_v3', 'Department deleted'],
	['calendar.calendar.changed_v4', 'Calendar changed'],
	['calendar.calendar.acl.created_v4', 'Calendar ACL created'],
	['calendar.calendar.acl.deleted_v4', 'Calendar ACL deleted'],
	['calendar.calendar.event.changed_v4', 'Calendar event changed'],
	['task.task.updated_v1', 'Task updated'],
	['task.task.update_tenant_v1', 'Task updated (tenant)'],
	['task.task.update_user_access_v2', 'Task user access updated'],
	['task.task.comment_updated_v1', 'Task comment updated'],
	['drive.file.title_updated_v1', 'Drive file title updated'],
	['drive.file.edit_v1', 'Drive file edited'],
	['drive.file.permission_member_added_v1', 'Drive collaborator added'],
	['drive.file.permission_member_removed_v1', 'Drive collaborator removed'],
	['drive.file.trashed_v1', 'Drive file trashed'],
	['drive.file.deleted_v1', 'Drive file deleted'],
	['drive.notice.comment_add_v1', 'Drive comment added'],
	['board.whiteboard.updated_v1', 'Whiteboard updated'],
	['approval.instance.status_v4', 'Approval status changed (legacy)'],
	['approval.instance.status_changed_v4', 'Approval instance status changed'],
	['approval.task.status_changed_v4', 'Approval task status changed'],
	['mail.user_mailbox.event.message_received_v1', 'Mailbox message received'],
	['mail.message.receive_v1', 'Mail message received'],
	['minutes.minute.generated_v1', 'Minutes generated'],
	['vc.meeting.participant_meeting_started_v1', 'Meeting started for participant'],
	['vc.meeting.participant_meeting_joined_v1', 'Participant joined meeting'],
	['vc.meeting.participant_meeting_ended_v1', 'Meeting ended for participant'],
	['vc.note.generated_v1', 'Meeting note generated'],
	['vc.recording.recording_started_v1', 'Recording started'],
	['vc.recording.recording_ended_v1', 'Recording ended'],
	['vc.recording.recording_transcript_generated_v1', 'Recording transcript generated'],
	['application.bot.menu_v6', 'Bot menu item clicked'],
	['application.application.visibility.added_v6', 'Application visibility added'],
	['card.action.trigger', 'Card action triggered'],
] as const;
const typePattern = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*){1,12}$/u;

export interface FeishuPublicEvent {
	type: string;
	id?: string;
	/** Business event only. The adapter must not put headers, auth frames or URL/query data here. */
	data: Record<string, unknown>;
}

export interface FeishuEventSource {
	read(signal: AbortSignal): Promise<FeishuPublicEvent | undefined>;
	/** Idempotent; releases its transport, reader and pending reads. */
	close(): Promise<void>;
}

type Connection = { context: string; service: string; domain: 'feishu' | 'lark' };
/** Native composition port. Only the adapter owns endpoint discovery, credentials and WS handshake. */
export type FeishuEventSourceFactory = (connection: Connection & { signal: AbortSignal }) => Promise<FeishuEventSource>;

function abortable<T>(signal: AbortSignal, work: Promise<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		const cancel = () => reject(signal.reason);
		if (signal.aborted) cancel();
		else signal.addEventListener('abort', cancel, { once: true });
		work
			.then(resolve, reject)
			.finally(() => signal.removeEventListener('abort', cancel))
			.catch(() => undefined);
	});
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
	signal.throwIfAborted();
	return new Promise((resolve, reject) => {
		const cancel = () => {
			clearTimeout(timer);
			reject(signal.reason);
		};
		const timer = setTimeout(() => {
			signal.removeEventListener('abort', cancel);
			resolve();
		}, ms);
		signal.addEventListener('abort', cancel, { once: true });
	});
}

async function listen(
	context: CliExecution,
	options: CliOptions,
	connection: Connection,
	factory: FeishuEventSourceFactory,
) {
	const exactTypes = new Set(
		optionStrings(options, 'type').flatMap((value) => value.split(',').map((item) => item.trim())),
	);
	if (exactTypes.size > 100 || [...exactTypes].some((type) => type.length > 128 || !typePattern.test(type)))
		throw new CliUsageError('Invalid --type event filter');
	const limit = optionNumber(options, 'limit', { integer: true, min: 1, max: 100_000 });
	const retries = optionNumber(options, 'reconnect', { integer: true, min: 0, max: 10 }) ?? 3;
	const delay = optionNumber(options, 'reconnect-delay', { integer: true, min: 10, max: 30_000 }) ?? 250;
	const signal = context.signal;
	const status = (value: object) => {
		if (options.quiet !== true) context.stderr?.(JSON.stringify(value));
	};
	let emitted = 0;
	for (let attempt = 0; ; attempt++) {
		signal.throwIfAborted();
		let source: FeishuEventSource | undefined;
		let failed: Error | undefined;
		let failedCode: number | undefined;
		let fatal = false;
		let finished = false;
		let cancelled = false;
		try {
			const opening = factory({ ...connection, signal });
			try {
				source = await abortable(signal, opening);
			} catch (error) {
				if (signal.aborted) void opening.then((late) => late.close()).catch(() => undefined);
				throw error;
			}
			status({ status: 'connected', attempt: attempt + 1 });
			while (!finished) {
				signal.throwIfAborted();
				const item = await abortable(signal, source.read(signal));
				signal.throwIfAborted();
				if (!item) break;
				if (
					typeof item.type !== 'string' ||
					item.type.length > 128 ||
					!typePattern.test(item.type) ||
					!item.data ||
					typeof item.data !== 'object' ||
					Array.isArray(item.data)
				) {
					throw new Error('Invalid event');
				}
				if (exactTypes.size && !exactTypes.has(item.type)) continue;
				const id = typeof item.id === 'string' && /^[A-Za-z0-9_-]{1,128}$/u.test(item.id) ? item.id : undefined;
				const event = { type: item.type, ...(id ? { id } : {}), data: item.data };
				const line = JSON.stringify(options.redact === true ? redact(event) : event);
				if (line.length > 1024 * 1024) throw new Error('Event too large');
				context.stdout(line);
				finished = limit !== undefined && ++emitted >= limit;
			}
		} catch (error) {
			if (signal.aborted && error === signal.reason) cancelled = true;
			else {
				// Never echo raw error messages (which may carry transport details); only structured numeric codes pass.
				const record = error !== null && typeof error === 'object' ? (error as { code?: unknown; retryable?: unknown }) : undefined;
				failedCode = typeof record?.code === 'number' && Number.isSafeInteger(record.code) ? record.code : undefined;
				fatal = record?.retryable === false;
				failed = new CliUsageError(
					failedCode !== undefined ? `Feishu event source failed (code=${failedCode})` : 'Feishu event source failed',
				);
			}
		} finally {
			try {
				await source?.close();
			} catch {
				failed ??= new CliUsageError('Feishu event source could not close');
			}
		}
		// An abort that arrives during cleanup must not hide an earlier transport failure.
		if (signal.aborted && failed) throw failed;
		if (cancelled || signal.aborted) {
			status({ status: 'stopped' });
			signal.throwIfAborted();
		}
		// The limit is final: a cleanup failure is reported, never answered with another connection.
		if (finished) {
			status({ status: 'stopped', reason: 'limit' });
			if (failed) throw failed;
			return;
		}
		if (fatal && failed) {
			status({ status: 'stopped', reason: 'fatal', ...(failedCode !== undefined ? { code: failedCode } : {}) });
			throw failed;
		}
		if (attempt >= retries) {
			status({ status: 'stopped', reason: 'reconnect-limit' });
			throw failed ?? new CliUsageError('Feishu event source disconnected; reconnect limit reached');
		}
		status({ status: 'reconnecting', attempt: attempt + 1, reason: failed ? 'source-failed' : 'disconnected' });
		try {
			await wait(Math.min(delay * 2 ** attempt, 30_000), signal);
		} catch (error) {
			throw failed ?? error;
		}
	}
}

export function createFeishuEventCommand(
	select: (context: CliExecution, options: CliOptions) => Connection,
	source: FeishuEventSourceFactory | undefined,
): WoctlCommand {
	return {
		name: 'event',
		description: 'Discover Feishu events and listen in the foreground with a native event source',
		commands: [
			{
				offline: true,
				name: 'types',
				description: 'List known Feishu event types without contacting Feishu',
				run({ options }, context) {
					writeCommandOutput(
						eventTypes.map(([type, description]) => ({ type, description })),
						options,
						context,
					);
				},
			},
			{
				name: 'listen',
				output: 'fixed',
				description: 'Listen for Feishu events as JSONL over the native WebSocket event source (bot identity only)',
				options: [
					{ name: 'type', repeatable: true, description: 'Exact event type filter (repeatable or comma-separated)' },
					{ name: 'limit', description: 'Stop after this many matching events' },
					{ name: 'reconnect', description: 'Maximum reopens after disconnect (default 3)' },
					{ name: 'reconnect-delay', description: 'Initial reconnect delay in milliseconds (default 250)' },
					{ name: 'quiet', type: 'boolean', description: 'Suppress listener progress on stderr' },
					ServiceCliRedactOption,
				],
				async run({ options }, context) {
					if (parseFeishuHostIdentity(options) === 'user')
						throw new CliUsageError('Feishu events use an app-level source, not a user identity');
					if (!source || context.host.runtime)
						throw new CliUsageError(
							'Feishu event listen requires an injected native event source; no default WebSocket transport is available',
						);
					if (
						options['output-file'] !== undefined ||
						options.format !== undefined ||
						(options.output !== undefined && options.output !== 'jsonl')
					)
						throw new CliUsageError(
							'Feishu event listen writes JSONL to stdout; no output projection or file override is supported',
						);
					await listen(context, options, select(context, options), source);
				},
			},
		],
	};
}
