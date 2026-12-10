import { CliUsageError } from '@wener/common/cli';
import {
	type FeishuArchiveManifest as Manifest,
	type FeishuArchiveMessage as ArchiveMessage,
	parseFeishuArchiveManifest,
	parseFeishuArchiveMessage,
} from './feishu-archive-schema';

export const ARCHIVE_FILE = 'archive.jsonl';
export const ARCHIVE_LIMIT = 32 * 1024 * 1024;
export const MESSAGE_LIMIT = 50_000;
export class FeishuArchiveCapacityError extends CliUsageError {
	constructor(readonly reason: 'message-limit' | 'byte-limit') {
		super(reason === 'message-limit' ? 'Feishu archive message limit exceeded' : 'Feishu archive file exceeds 32 MiB');
	}
}
export type ArchiveFile = typeof ARCHIVE_FILE | 'messages.md' | 'messages.json';
export interface FeishuArchiveDirectory {
	read(name: ArchiveFile): Promise<string | undefined>;
	write(name: ArchiveFile, content: string): Promise<void>;
}
export interface FeishuArchiveHost {
	withDirectory<T>(
		path: string,
		options: { write: boolean; create?: boolean; signal: AbortSignal },
		run: (dir: FeishuArchiveDirectory) => Promise<T>,
	): Promise<T>;
	readImport(path: string, signal: AbortSignal): Promise<string>;
}

function invalid(label: string): never {
	throw new CliUsageError(`Invalid Feishu ${label}`);
}
function parseJson(source: string): unknown {
	try {
		return JSON.parse(source);
	} catch {
		return invalid('archive JSON');
	}
}

function* jsonLines(text: string, offset = 0) {
	while (offset < text.length) {
		const end = text.indexOf('\n', offset);
		const line = (end < 0 ? text.slice(offset) : text.slice(offset, end)).trim();
		if (line) yield parseJson(line);
		if (end < 0) break;
		offset = end + 1;
	}
}

export function parseMessage(input: unknown, chatId: string): ArchiveMessage {
	const message = parseFeishuArchiveMessage(input);
	if (!message || (message.chat_id !== undefined && message.chat_id !== chatId))
		return invalid('archive message or chat ID');
	return message;
}

export function parseArchive(text: string) {
	const end = text.indexOf('\n');
	const manifest = parseFeishuArchiveManifest(parseJson(end < 0 ? text : text.slice(0, end)));
	if (!manifest) return invalid('archive header');
	const messages = new Map<string, ArchiveMessage>();
	for (const row of jsonLines(text, end < 0 ? text.length : end + 1)) {
		const message = parseMessage(row, manifest.chatId);
		if (messages.has(message.message_id) || messages.size >= MESSAGE_LIMIT)
			return invalid('archive record count or duplicate ID');
		messages.set(message.message_id, message);
	}
	return { manifest, messages };
}

export function parseImport(text: string, chatId: string): ArchiveMessage[] {
	const content = text.trim();
	const rows = content.startsWith('[') ? parseJson(content) : undefined;
	if (rows !== undefined && (!Array.isArray(rows) || rows.length > MESSAGE_LIMIT))
		return invalid('import message count');
	const messages: ArchiveMessage[] = [];
	for (const row of Array.isArray(rows) ? rows : jsonLines(content)) {
		if (messages.length >= MESSAGE_LIMIT) return invalid('import message count');
		messages.push(parseMessage(row, chatId));
	}
	if (!messages.length) return invalid('import message count');
	return messages;
}

function snapshotTime(message: ArchiveMessage): bigint | undefined {
	const time = message.update_time ?? message.create_time;
	return time !== undefined && /^\d{1,19}$/u.test(time) ? BigInt(time) : undefined;
}

export function mergeMessages(
	messages: Map<string, ArchiveMessage>,
	incoming: readonly ArchiveMessage[],
): ArchiveMessage[] {
	const changed = new Map<string, ArchiveMessage>();
	for (const message of incoming) {
		const old = messages.get(message.message_id);
		if (old) {
			const previous = snapshotTime(old);
			const next = snapshotTime(message);
			// A missing or malformed clock cannot supersede a snapshot; ties keep the first copy.
			if (next === undefined || (previous !== undefined && next <= previous)) continue;
		}
		if (!old && messages.size >= MESSAGE_LIMIT) throw new FeishuArchiveCapacityError('message-limit');
		messages.set(message.message_id, message);
		changed.set(message.message_id, message);
	}
	return [...changed.values()];
}

export function sortMessages(messages: Map<string, ArchiveMessage>): ArchiveMessage[] {
	return [...messages.values()].sort(
		(a, b) =>
			(Number(a.create_time) || 0) - (Number(b.create_time) || 0) ||
			(a.message_id < b.message_id ? -1 : a.message_id > b.message_id ? 1 : 0),
	);
}

export function serializeArchive(manifest: Manifest, messages: Map<string, ArchiveMessage>): string {
	return `${[manifest, ...sortMessages(messages)].map((row) => JSON.stringify(row)).join('\n')}\n`;
}

export function renderArchive(messages: readonly ArchiveMessage[], format: 'markdown' | 'json'): string {
	if (format === 'json') return `${JSON.stringify(messages, null, 2)}\n`;
	return [
		'# Feishu chat archive\n',
		...messages.map((message) => {
			const time = Number(message.create_time);
			const date = Number.isFinite(time) && Math.abs(time) <= 8.64e15 ? new Date(time).toISOString() : 'Unknown time';
			const body = message.body;
			let text: string | undefined;
			if (
				message.msg_type === 'text' &&
				body &&
				typeof body === 'object' &&
				'content' in body &&
				typeof body.content === 'string'
			) {
				try {
					const content = JSON.parse(body.content);
					if (typeof content?.text === 'string') text = content.text;
				} catch {
					/* Preserve non-JSON bodies in the fallback. */
				}
			}
			// Indented code blocks display arbitrary Feishu text without interpreting Markdown or HTML.
			const display = (text ?? JSON.stringify(body ?? null)).replace(/[\x00-\x08\x0b-\x1f\x7f]/gu, ' ');
			return `## ${date} (${message.message_id})\n\n${display
				.split('\n')
				.map((line) => `    ${line}`)
				.join('\n')}\n`;
		}),
	].join('\n');
}
