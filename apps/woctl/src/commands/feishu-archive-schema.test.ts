import { describe, expect, it } from 'vitest';
import {
	FEISHU_ARCHIVE_CURSOR_LIMIT,
	isFeishuArchiveChat,
	isFeishuArchiveCursor,
	parseFeishuArchiveManifest,
	parseFeishuArchiveMessage,
} from './feishu-archive-schema';

/** The plain parsers keep the rules the former zod schemas enforced. */
const checkpoint = {
	context: 'local',
	service: 'work',
	domain: 'feishu',
	identity: 'user',
	principal: 'cli_app:ou_user',
	startTime: '100',
	endTime: '200',
	sort: 'asc',
	pageSize: 50,
	fromCursor: false,
	pages: 2,
	seen: ['c1', 'c2'],
	next: 'c2',
	exhausted: false,
};
const manifest = { archive: 'woctl.feishu.chat', version: 1, chatId: 'oc_chat', checkpoint };

describe('Feishu archive parsers', () => {
	it('accepts a valid header with or without a checkpoint', () => {
		expect(parseFeishuArchiveManifest(manifest)).toEqual(manifest);
		expect(parseFeishuArchiveManifest({ archive: 'woctl.feishu.chat', version: 1, chatId: 'oc_chat' })).toEqual({
			archive: 'woctl.feishu.chat',
			version: 1,
			chatId: 'oc_chat',
		});
	});

	it.each([
		['unknown header key', { ...manifest, extra: true }],
		['other archive kind', { ...manifest, archive: 'other' }],
		['other version', { ...manifest, version: 2 }],
		['invalid chat', { ...manifest, chatId: 'ou_user' }],
		['unknown checkpoint key', { ...manifest, checkpoint: { ...checkpoint, extra: 1 } }],
		['invalid domain', { ...manifest, checkpoint: { ...checkpoint, domain: 'other' } }],
		['invalid principal', { ...manifest, checkpoint: { ...checkpoint, principal: 'no-colon' } }],
		['page size above 50', { ...manifest, checkpoint: { ...checkpoint, pageSize: 51 } }],
		[
			'pages above the scan limit',
			{ ...manifest, checkpoint: { ...checkpoint, pages: FEISHU_ARCHIVE_CURSOR_LIMIT + 1 } },
		],
		['repeated cursor', { ...manifest, checkpoint: { ...checkpoint, seen: ['c1', 'c1'], next: 'c1' } }],
		['next is not the last seen cursor', { ...manifest, checkpoint: { ...checkpoint, next: 'c1' } }],
		['exhausted with a next cursor', { ...manifest, checkpoint: { ...checkpoint, exhausted: true } }],
		['start after end', { ...manifest, checkpoint: { ...checkpoint, startTime: '300' } }],
		['non-object', 'header'],
	])('rejects a header with %s', (_, value) => {
		expect(parseFeishuArchiveManifest(value)).toBeUndefined();
	});

	it('accepts service-shaped messages with an om_ ID and keeps unknown fields', () => {
		const message = { message_id: 'om_1', chat_id: 'oc_chat', future: { nested: true } };
		expect(parseFeishuArchiveMessage(message)).toEqual(message);
		expect(parseFeishuArchiveMessage({ message_id: 'ou_1' })).toBeUndefined();
		expect(parseFeishuArchiveMessage({ chat_id: 'oc_chat' })).toBeUndefined();
		expect(parseFeishuArchiveMessage({ message_id: 'om_1', msg_type: 1 })).toBeUndefined();
	});

	it('checks chat IDs and cursors', () => {
		expect([isFeishuArchiveChat('oc_x'), isFeishuArchiveChat('oc_'), isFeishuArchiveChat(1)]).toEqual([
			true,
			false,
			false,
		]);
		expect([isFeishuArchiveCursor('c'), isFeishuArchiveCursor(''), isFeishuArchiveCursor('x'.repeat(2049))]).toEqual([
			true,
			false,
			false,
		]);
	});
});
