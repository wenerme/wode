import { describe, expect, it } from 'vitest';
import { cliContext, command, runCommand, type Seen, TENANT, USER } from './routes.fixture';

const MIN = 'obcnq3b9jl72l83w4f149w9c';
const MTG = '6911188411932033028';
const RSV = '6911188411932033099';
const NOTE = 'note_123';
const yes = { yes: true };
const highRisk = { yes: true, 'confirm-high-risk': true };
const req = ({ method, path, query, body }: Seen) => ({ method, path, query, body });

const page = (key: string) => (seen: Seen) =>
	seen.query.page_token
		? { [key]: [{ id: '2' }], has_more: false, page_token: '' }
		: { [key]: [{ id: '1' }], has_more: true, page_token: 'p2' };

const routes = {
	[`GET minutes/v1/minutes/${MIN}`]: () => ({ minute: { token: MIN, title: 'Sync' } }),
	[`GET minutes/v1/minutes/${MIN}/artifacts`]: () => ({ summary: 'S', transcript: 'T' }),
	[`GET minutes/v1/minutes/${MIN}/statistics`]: () => ({ statistics: { user_view_count: '3' } }),
	[`GET minutes/v1/minutes/${MIN}/media`]: () => ({ download_url: 'https://example.com/a.mp4' }),
	'POST minutes/v1/minutes/search': page('items'),
	'POST minutes/v1/minutes/upload': () => ({ minute_token: MIN, minute_url: 'https://example.com/m' }),
	[`PATCH minutes/v1/minutes/${MIN}`]: () => ({}),
	[`POST minutes/v1/minutes/${MIN}/permissions/apply`]: () => ({}),
	[`PUT minutes/v1/minutes/${MIN}/summary`]: () => ({}),
	[`POST minutes/v1/minutes/${MIN}/todo`]: () => ({}),
	[`PUT minutes/v1/minutes/${MIN}/transcript/speaker`]: () => ({}),
	[`PUT minutes/v1/minutes/${MIN}/transcript/word`]: () => ({}),
	[`GET vc/v1/meetings/${MTG}`]: () => ({ meeting: { id: MTG, topic: 'Standup' } }),
	'POST vc/v1/meetings/search': page('items'),
	[`GET vc/v1/meetings/${MTG}/recording`]: () => ({ recording: { url: 'https://example.com/r' } }),
	'GET vc/v1/bots/user_active_meeting': () => ({ meeting: { id: MTG } }),
	'GET vc/v1/bots/events': page('events'),
	'POST vc/v1/bots/join': () => ({}),
	'POST vc/v1/bots/invite': () => ({}),
	'POST vc/v1/bots/leave': () => ({}),
	'POST vc/v1/bots/end': () => ({}),
	'POST vc/v1/bots/message': () => ({}),
	'POST vc/v1/bots/countdown': () => ({}),
	[`GET vc/v1/reserves/${RSV}`]: () => ({ reserve: { id: RSV } }),
	'POST vc/v1/reserves/apply': () => ({ reserve: { id: RSV } }),
	[`PUT vc/v1/reserves/${RSV}`]: () => ({ reserve: { id: RSV } }),
	[`DELETE vc/v1/reserves/${RSV}`]: () => ({}),
	[`GET vc/v1/notes/${NOTE}`]: () => ({ note: { note_id: NOTE }, note_display_type: 'unified' }),
	[`GET vc/v1/notes/${NOTE}/unified_note_transcript`]: () => ({ content: '# Transcript', has_more: false }),
};

describe('Feishu Minutes, VC and Note commands', () => {
	it('enforces write and high-risk gates before reading @file inputs', async () => {
		const reject = async (
			group: string,
			name: string,
			args: string[],
			options: Record<string, unknown>,
			msg: string,
		) => {
			const ctx = cliContext(args, options as never);
			await expect(Promise.resolve().then(() => command(group, name).prepare(ctx))).rejects.toThrow(msg);
			expect(ctx.readText).not.toHaveBeenCalled();
		};
		await reject('minutes', 'summary', [MIN], { ...yes, summary: '@s.md' }, 'requires --confirm-high-risk');
		await reject('minutes', 'todo', [MIN], { ...yes, items: '@t.json' }, 'requires --confirm-high-risk');
		await reject('vc meeting', 'end', [MTG], yes, 'requires --confirm-high-risk');
		await reject('vc reserve', 'delete', [RSV], yes, 'requires --confirm-high-risk');
		await reject('vc meeting', 'send-message', [MTG], { type: 'text', content: '@msg.txt' }, 'requires --yes');
	});

	it('enforces user-only and bot-only identity restrictions', async () => {
		await expect(
			runCommand('minutes', 'update', [MIN], { ...yes, topic: 'New' }, routes, { identity: 'tenant' }),
		).rejects.toThrow('identity is not supported');
		await expect(runCommand('note', 'transcript', [NOTE], {}, routes, { identity: 'tenant' })).rejects.toThrow(
			'identity is not supported',
		);
		await expect(
			runCommand('vc meeting', 'join', [], { ...yes, 'meeting-no': '123456789' }, routes, { identity: 'user' }),
		).rejects.toThrow('identity is not supported');
		await expect(runCommand('vc meeting', 'end', [MTG], highRisk, routes, { identity: 'user' })).rejects.toThrow(
			'identity is not supported',
		);
	});

	it('sends expected minutes, vc and note requests and handles pagination exit 3', async () => {
		const search = await runCommand(
			'minutes',
			'search',
			[],
			{ query: 'sync', 'page-all': true, 'page-limit': '1' },
			routes,
			{ identity: 'user' },
		);
		expect(search.seen.map((s) => [req(s), s.auth])).toEqual([
			[
				{
					method: 'POST',
					path: 'minutes/v1/minutes/search',
					query: {},
					body: { query: 'sync', sorter: 'create_time_desc' },
				},
				USER,
			],
		]);
		expect(search.result).toMatchObject({ hasMore: true, pageToken: 'p2', pages: 1 });
		expect(command('minutes', 'search').moreResults!(search.result)).toContain('--page-token p2');

		const vcSearch = await runCommand(
			'vc meeting',
			'search',
			[],
			{ query: 'standup', 'participant-id': ['ou_1'], start: '2026-11-01', end: '2026-11-28' },
			routes,
			{ identity: 'tenant' },
		);
		expect(vcSearch.seen.map((s) => [req(s), s.auth])).toEqual([
			[
				{
					method: 'POST',
					path: 'vc/v1/meetings/search',
					query: {},
					body: {
						query: 'standup',
						meeting_filter: {
							participant_ids: ['ou_1'],
							start_time: { start_time: '2026-11-01T00:00:00Z', end_time: '2026-11-28T23:59:59Z' },
						},
					},
				},
				TENANT,
			],
		]);

		const rsvDel = await runCommand('vc reserve', 'delete', [RSV], highRisk, routes, { identity: 'user' });
		expect(rsvDel.seen.map(req)).toEqual([
			{ method: 'DELETE', path: `vc/v1/reserves/${RSV}`, query: {}, body: undefined },
		]);

		const transcript = await runCommand(
			'note',
			'transcript',
			[NOTE],
			{ 'transcript-format': 'plain_text', locale: 'zh_cn' },
			routes,
			{ identity: 'user' },
		);
		expect(transcript.seen.map((s) => [req(s), s.auth])).toEqual([
			[
				{
					method: 'GET',
					path: `vc/v1/notes/${NOTE}/unified_note_transcript`,
					query: { format: 'plain_text', locale: 'zh_cn' },
					body: undefined,
				},
				USER,
			],
		]);
	});
});
