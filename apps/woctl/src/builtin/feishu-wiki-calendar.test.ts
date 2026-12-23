import { type FeishuAuthStore } from '@wener/common/service/feishu';
import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createFeishuHostExtension } from '../commands/feishu-host';
import { createCli } from '../createCli';

/**
 * Wiki and calendar reads through the real woctl registration: links reduced offline, `--page-all` and JSONL from the
 * binding snapshot, `primary` as the calling identity's own calendar, and refusals that come before any request.
 */
const options = { appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}' };
const SPACE = '7034502641455497244';
const NODE = 'wikcnAbCdEfGhIjKlMn';
const DOC = 'doxcnAbCdEfGhIjKlMn';
const events = [{ event_id: 'ev_1_0', summary: 'Sync' }, { event_id: 'ev_2_0' }];

function fixture(readOnly = true) {
	const requests = vi.fn<typeof fetch>(async (request, init) => {
		const url = new URL(String(request));
		if (url.pathname.endsWith('/tenant_access_token/internal')) return Response.json({ code: 0, tenant_access_token: 'fixture-tenant' });
		const route = `${init?.method} ${url.pathname.slice('/open-apis/'.length)}`;
		const index = Number(url.searchParams.get('page_token')?.slice(1) ?? 0);
		const data: Record<string, unknown> = {
			[`GET wiki/v2/spaces/${SPACE}/nodes`]: { items: [{ node_token: `wikNode${index}` }], has_more: index < 1, ...(index < 1 ? { page_token: 'p1' } : {}) },
			'GET wiki/v2/spaces/get_node': { node: { node_token: NODE, space_id: SPACE, obj_type: 'docx', obj_token: DOC, has_child: false } },
			'GET calendar/v4/calendars/primary/events/instance_view': { items: events },
			'GET calendar/v4/calendars/primary': { calendar_id: 'app_primary', type: 'primary' },
			'GET calendar/v4/calendars/primary/events/ev_1_0': { event: { event_id: 'ev_1_0', summary: 'Sync' } },
			'POST calendar/v4/calendars/primary/events': { event: { event_id: 'ev_9_0', summary: 'New' } },
			'POST calendar/v4/calendars/primary/events/ev_9_0/attendees': { attendees: [{ attendee_id: 'user_1' }] },
			'DELETE calendar/v4/calendars/primary/events/ev_9_0': {},
		};
		if (!Object.hasOwn(data, route)) throw new Error(`Unexpected fixture route: ${route}`);
		return Response.json({ code: 0, data: data[route] });
	});
	const store = {
		load: vi.fn(async () => ({ accessToken: 'fixture-user', expiresAt: Date.now() + 60_000, scopes: [] })),
		save: vi.fn(), remove: vi.fn(), async withRefreshLock(_, __, run) { return run(); },
	} satisfies FeishuAuthStore;
	const getEnv = vi.fn((name: string) => (name === 'APP_ID' ? 'cli_fixture' : 'fixture-secret'));
	const cli = createCli({
		config: createMemoryCliConfigStore({ services: [{ name: 'work', type: 'feishu', readOnly, options }] }),
		hostExtensions: [createFeishuHostExtension({ authStore: store })],
		fetch: requests,
		getEnv,
	});
	const stdout: string[] = [];
	const stderr: string[] = [];
	const io = {
		signal: new AbortController().signal,
		stdout: (text: string) => stdout.push(text),
		stderr: (text: string) => stderr.push(text),
	};
	const business = () =>
		requests.mock.calls
			.filter(([url]) => !String(url).includes('/auth/'))
			.map(([url, init]) => {
				const parsed = new URL(String(url));
				return [parsed.pathname, Object.fromEntries(parsed.searchParams), new Headers(init?.headers).get('authorization')];
			});
	const lines = () => stdout.join('').trim().split('\n').map((line) => JSON.parse(line));
	return { cli, io, stdout, stderr, business, lines, requests };
}

it('pages through wiki nodes named by links on a read-only service and writes one node per line', async () => {
	const f = fixture();
	await f.cli.executeLine(
		`feishu wiki nodes https://acme.feishu.cn/wiki/space/${SPACE} --parent https://acme.feishu.cn/wiki/${NODE} --page-all --output jsonl`,
		f.io,
	);
	expect(f.lines()).toEqual([{ node_token: 'wikNode0' }, { node_token: 'wikNode1' }]);
	expect(f.business()).toEqual([
		[`/open-apis/wiki/v2/spaces/${SPACE}/nodes`, { parent_node_token: NODE }, 'Bearer fixture-tenant'],
		[`/open-apis/wiki/v2/spaces/${SPACE}/nodes`, { parent_node_token: NODE, page_token: 'p1' }, 'Bearer fixture-tenant'],
	]);
});

it('never ends a cut-off list silently: output without the cursor says how to read on and exits 3', async () => {
	const nodes = `feishu wiki nodes ${SPACE} --page-all --page-limit 1`;
	const hint =
		'Feishu wiki nodes stopped at --page-limit after 1 page(s) and more results remain; read on with ' +
		'--page-token p1 --page-all, or a higher --page-limit\n';
	for (const output of ['--output jsonl', '', '--output json --format items']) {
		const f = fixture();
		expect(await f.cli.executeLine(`${nodes} ${output}`, f.io)).toEqual({ exitCode: 3 });
		expect(f.stderr.join('')).toBe(hint);
		expect(f.stdout.join('')).toContain('wikNode0');
	}
	// Whole JSON or YAML carries hasMore and the cursor: a normal success, nothing on stderr.
	for (const output of ['--json', '--output yaml']) {
		const f = fixture();
		expect(await f.cli.executeLine(`${nodes} ${output}`, f.io)).toEqual({ exitCode: 0 });
		expect(f.stderr).toEqual([]);
		expect(f.stdout.join('')).toContain('p1');
	}
	// One page without --page-all says so too; a complete list does not.
	const single = fixture();
	expect(await single.cli.executeLine(`feishu wiki nodes ${SPACE} --output jsonl`, single.io)).toEqual({ exitCode: 3 });
	expect(single.stderr.join('')).toBe(
		'Feishu wiki nodes printed one page and more results remain; read on with --page-token p1, or --page-all\n',
	);
	const all = fixture();
	expect(await all.cli.executeLine(`feishu wiki nodes ${SPACE} --page-all --output jsonl`, all.io)).toEqual({ exitCode: 0 });
	expect(all.stderr).toEqual([]);
});

it('looks a wiki node up and suggests the commands for the document it holds', async () => {
	const f = fixture();
	await f.cli.executeLine(`feishu wiki node https://acme.feishu.cn/wiki/${NODE} --json`, f.io);
	expect(JSON.parse(f.stdout.join(''))).toMatchObject({
		node: { obj_type: 'docx', obj_token: DOC },
		next: [`woctl feishu docs get ${DOC}`, `woctl feishu docs export ${DOC} --output value --format markdown`],
	});
});

it("reads the primary calendar of the calling identity, the user's or the app's, one event per line", async () => {
	const f = fixture();
	const range = '--start 2026-11-20T09:00:00+08:00 --end 2026-11-20T18:00:00+08:00';
	await f.cli.executeLine(`feishu --as user calendar events primary ${range} --output jsonl`, f.io);
	expect(f.lines()).toEqual(events);
	const view = ['/open-apis/calendar/v4/calendars/primary/events/instance_view', { start_time: '1795136400', end_time: '1795168800' }];
	expect(f.business()).toEqual([[...view, 'Bearer fixture-user']]);
	// As the bot (auto picks it), `primary` is the app's own primary calendar.
	const bot = fixture();
	await bot.cli.executeLine(`feishu calendar events primary ${range} --output jsonl`, bot.io);
	expect(bot.lines()).toEqual(events);
	expect(bot.business()).toEqual([[...view, 'Bearer fixture-tenant']]);
	// The service passes it through as well, for callers that bypass the typed command.
	bot.stdout.length = 0;
	await bot.cli.executeLine(`service call work getCalendar --input '{"calendarId":"primary"}' --json`, bot.io);
	expect(JSON.parse(bot.stdout.join(''))).toMatchObject({ calendar_id: 'app_primary' });
	const strict = fixture();
	await expect(strict.cli.executeLine(`feishu calendar events primary --start 2026-11-20T09:00:00 --end 2026-11-20T18:00:00Z --as user`, strict.io)).rejects.toThrow(
		'--start must be an RFC 3339 date-time with a UTC offset',
	);
	expect(strict.requests).not.toHaveBeenCalled();
});

it('keeps calendar event <calendar-id> <event-id> next to calendar event create|delete through the real registration', async () => {
	const f = fixture(false);
	// The read keeps its own options; a subcommand refuses them.
	await f.cli.executeLine('feishu calendar event primary ev_1_0 --attendees --json', f.io);
	expect(JSON.parse(f.stdout.join(''))).toEqual({ event: { event_id: 'ev_1_0', summary: 'Sync' } });
	await expect(
		f.cli.executeLine('feishu calendar event create primary --attendees --start 1797300000 --end 1797301200 --yes', f.io),
	).rejects.toThrow('Unknown option');
	// Create with an attendee: two requests as one caller; the attendee is not notified by default.
	const create = fixture(false);
	await create.cli.executeLine(
		'feishu calendar event create primary --summary New --start 2026-12-15T10:00 --end 2026-12-15T10:20 --timezone Asia/Shanghai --attendee ou_a --yes --json',
		create.io,
	);
	expect(JSON.parse(create.stdout.join(''))).toMatchObject({ calendarId: 'primary', eventId: 'ev_9_0' });
	const sent = create.requests.mock.calls.filter(([url]) => !String(url).includes('/auth/')).map(([, init]) => JSON.parse(String(init?.body)));
	expect(sent).toEqual([
		{
			summary: 'New',
			start_time: { timestamp: '1797300000', timezone: 'Asia/Shanghai' },
			end_time: { timestamp: '1797301200', timezone: 'Asia/Shanghai' },
		},
		{ attendees: [{ type: 'user', user_id: 'ou_a' }], need_notification: false },
	]);
	// A read-only service refuses the write before any request; a dry run stays local.
	const readOnly = fixture();
	await expect(readOnly.cli.executeLine('feishu calendar event delete primary ev_9_0 --yes --confirm-high-risk', readOnly.io)).rejects.toThrow(
		'read-only',
	);
	await readOnly.cli.executeLine('feishu calendar event delete primary ev_9_0 --dry-run --json', readOnly.io);
	expect(JSON.parse(readOnly.stdout.join(''))).toEqual({
		dryRun: true,
		requests: [
			{ method: 'DELETE', path: '/open-apis/calendar/v4/calendars/{calendar_id}/events/{event_id}', query: { need_notification: '<redacted>' } },
		],
	});
	expect(readOnly.requests).not.toHaveBeenCalled();
	const del = fixture(false);
	await expect(del.cli.executeLine('feishu calendar event delete primary ev_9_0 --yes', del.io)).rejects.toThrow('--confirm-high-risk');
	await del.cli.executeLine('feishu calendar event delete primary ev_9_0 --yes --confirm-high-risk --json', del.io);
	expect(del.business()).toEqual([['/open-apis/calendar/v4/calendars/primary/events/ev_9_0', { need_notification: 'false' }, 'Bearer fixture-tenant']]);
});
