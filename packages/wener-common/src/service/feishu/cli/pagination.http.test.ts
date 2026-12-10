import { describe, expect, it, vi } from 'vitest';
import { serviceCliListOutput } from '../../cli/createServiceCliCommand';
import type { ServiceRuntimeClient } from '../../runtime/types';
import { createFeishuServiceToolClient } from './client';
import { FEISHU_PAGE_LIMIT_DEFAULT } from './command';
import { cliContext, command, routeHarness, runCommand, type Seen } from './routes.fixture';

/** `--page-all`: merged pages, the page budget, JSONL, cancellation and a failing page. */
const pages =
	(count: number, key = 'items') =>
	(seen: Seen) => {
		const index = seen.query.page_token ? Number(seen.query.page_token.slice(1)) : 0;
		const more = index + 1 < count;
		return { [key]: [{ id: `item_${index}` }], has_more: more, ...(more ? { page_token: `p${index + 1}` } : {}) };
	};

describe('Feishu --page-all', () => {
	it('merges every page into items, pages and hasMore', async () => {
		const { result, seen } = await runCommand(
			'chat',
			'list',
			[],
			{ 'page-all': true, 'page-size': '1' },
			{
				'GET im/v1/chats': pages(3),
			},
		);
		expect(result).toEqual({ items: [{ id: 'item_0' }, { id: 'item_1' }, { id: 'item_2' }], pages: 3, hasMore: false });
		expect(seen.map((entry) => entry.query)).toEqual([
			{ page_size: '1' },
			{ page_size: '1', page_token: 'p1' },
			{ page_size: '1', page_token: 'p2' },
		]);
	});

	it('stops at --page-limit and keeps the cursor to continue, starting from --page-token', async () => {
		const routes = { 'GET im/v1/messages': pages(5) };
		const first = await runCommand(
			'message',
			'list',
			[],
			{ chat: 'oc_1', 'page-all': true, 'page-limit': '2' },
			routes,
		);
		expect(first.result).toEqual({
			items: [{ id: 'item_0' }, { id: 'item_1' }],
			pages: 2,
			hasMore: true,
			pageToken: 'p2',
		});
		const next = await runCommand(
			'message',
			'list',
			[],
			{ chat: 'oc_1', 'page-all': true, 'page-token': 'p2' },
			routes,
		);
		expect(next.result).toEqual({
			items: [{ id: 'item_2' }, { id: 'item_3' }, { id: 'item_4' }],
			pages: 3,
			hasMore: false,
		});
		const defaulted = await runCommand(
			'message',
			'list',
			[],
			{ chat: 'oc_1', 'page-all': true },
			{ 'GET im/v1/messages': pages(50) },
		);
		expect(defaulted.result).toMatchObject({ pages: FEISHU_PAGE_LIMIT_DEFAULT, hasMore: true });
	});

	it('follows a cursor on pages that leave has_more out, and still stops on a repeated one', async () => {
		// The last page hands no cursor; the others give one without has_more.
		const loose = (seen: Seen) => {
			const index = seen.query.page_token ? Number(seen.query.page_token.slice(1)) : 0;
			return { items: [{ id: `space_${index}` }], ...(index < 2 ? { page_token: `p${index + 1}` } : {}) };
		};
		const all = await runCommand('wiki', 'spaces', [], { 'page-all': true }, { 'GET wiki/v2/spaces': loose });
		expect(all.result).toEqual({
			items: [{ id: 'space_0' }, { id: 'space_1' }, { id: 'space_2' }],
			pages: 3,
			hasMore: false,
		});
		// One page: it says there is more, and how to read on.
		const one = await runCommand('wiki', 'spaces', [], {}, { 'GET wiki/v2/spaces': loose });
		expect(one.result).toMatchObject({ hasMore: true, pageToken: 'p1' });
		expect(command('wiki', 'spaces').moreResults!(one.result)).toBe(
			'Feishu wiki spaces printed one page and more results remain; read on with --page-token p1, or --page-all',
		);
		// An explicit has_more: false ends the list even with a cursor.
		const ended = await runCommand(
			'wiki',
			'spaces',
			[],
			{ 'page-all': true },
			{
				'GET wiki/v2/spaces': () => ({ items: [{ id: 'only' }], has_more: false, page_token: 'p9' }),
			},
		);
		expect(ended.result).toEqual({ items: [{ id: 'only' }], pages: 1, hasMore: false });
		await expect(
			runCommand(
				'wiki',
				'spaces',
				[],
				{ 'page-all': true },
				{ 'GET wiki/v2/spaces': () => ({ items: [], page_token: 'p1' }) },
			),
		).rejects.toThrow('returned a page token seen before');
	});

	it('says how to read on from a --page-all run stopped at its limit', async () => {
		const { result } = await runCommand(
			'message',
			'list',
			[],
			{ chat: 'oc_1', 'page-all': true, 'page-limit': '2' },
			{ 'GET im/v1/messages': pages(5) },
		);
		expect(command('message', 'list').moreResults!(result)).toBe(
			'Feishu message list stopped at --page-limit after 2 page(s) and more results remain; read on with ' +
				'--page-token p2 --page-all, or a higher --page-limit',
		);
		expect(command('message', 'list').moreResults!({ ...(result as object), hasMore: false })).toBeUndefined();
		// A cursor that is not a plain token is never echoed to stderr: --json shows it.
		for (const pageToken of ['a b', 'p\n\u001b[31mx', "p'q"]) {
			const hint = command('chat', 'list').moreResults!({ items: [], hasMore: true, pageToken });
			expect(hint).toContain('--page-token <pageToken from --json>');
			expect(hint).not.toContain(pageToken);
		}
		// Only list commands that page say it.
		expect(command('calendar', 'events').moreResults).toBeUndefined();
	});

	it('writes one item per JSONL line and pages through Drive folder files', async () => {
		const jsonl = await runCommand(
			'chat',
			'members',
			['oc_1'],
			{ 'page-all': true, output: 'jsonl' },
			{
				'GET im/v1/chats/oc_1/members': pages(2),
			},
		);
		// The shared output layer expands the declared list for jsonl, the same as for a single page.
		const members = command('chat', 'members');
		expect(members.listItems).toBe('items');
		expect(serviceCliListOutput(members, { output: 'jsonl' }, jsonl.result)).toEqual([
			{ id: 'item_0' },
			{ id: 'item_1' },
		]);
		expect(serviceCliListOutput(members, { output: 'json' }, jsonl.result)).toBe(jsonl.result);
		const drive = await runCommand(
			'drive',
			'list',
			[],
			{ folder: 'fld_1', 'page-all': true },
			{
				'GET drive/v1/files': (seen) => {
					const second = seen.query.page_token === 'next';
					return {
						files: [{ token: second ? 'b' : 'a' }],
						has_more: !second,
						...(second ? {} : { next_page_token: 'next' }),
					};
				},
			},
		);
		expect(drive.result).toEqual({ files: [{ token: 'a' }, { token: 'b' }], pages: 2, hasMore: false });
		expect(command('drive', 'list').listItems).toBe('files');
	});

	it('fails as a whole when a later page fails, saying how many pages were read', async () => {
		let calls = 0;
		const test = routeHarness({
			'GET contact/v3/departments/0/children': (seen) =>
				++calls === 2 ? Response.json({ code: 99991400, msg: 'private upstream detail' }) : pages(3)(seen),
		});
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: true });
		const run = await command('contact', 'departments').prepare(cliContext([], { 'page-all': true }));
		const failure = run(client, {});
		await expect(failure).rejects.toThrow(/^Feishu contact departments failed on page 2 after 1 pages: /u);
		await expect(failure).rejects.not.toThrow('private upstream detail');
		await test.runtime.close();
	});

	it('reads every page as the account that read the first one', async () => {
		const test = routeHarness({
			'GET im/v1/chats': (seen) => {
				// The signed-in user changes after the first page.
				if (!seen.query.page_token) current = { ...current, accessToken: 'u-other', openId: 'ou_other' };
				return pages(3)(seen);
			},
		});
		let current = await test.store.load();
		test.store.load.mockImplementation(async () => current);
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: true, identity: 'user' });
		const run = await command('chat', 'list').prepare(cliContext([], { 'page-all': true }, { identity: 'user' }));
		await expect(run(client, {})).rejects.toThrow(
			'Feishu chat list failed on page 2 after 1 pages: Feishu caller does not match the bound principal',
		);
		expect(test.seen.map((entry) => entry.query.page_token)).toEqual([undefined]);
		await test.runtime.close();
	});

	it('fails closed when the runtime cannot bind the account', async () => {
		const test = routeHarness({ 'GET im/v1/chats': pages(2) });
		const runtime: ServiceRuntimeClient = {
			getSchema: async (input, options) => ({
				...(await test.runtime.getSchema(input, options)),
				principalBinding: undefined,
			}),
			call: (input, options) => test.runtime.call(input, options),
		};
		const client = await createFeishuServiceToolClient(runtime, 'im', { readOnly: true });
		const run = await command('chat', 'list').prepare(cliContext([], { 'page-all': true }));
		await expect(run(client, {})).rejects.toThrow('does not support principal binding');
		expect(test.seen).toEqual([]);
		await test.runtime.close();
	});

	it.each([
		[
			'more results without a cursor',
			{ p1: { items: [], has_more: true } },
			{},
			'page 2 reported more results without a page token',
		],
		[
			'a cursor seen two pages earlier',
			{ p2: { items: [], has_more: true, page_token: 'p1' } },
			{},
			'page 3 returned a page token seen before',
		],
		[
			'the starting cursor again',
			{ p1: { items: [], has_more: true, page_token: 'p1' } },
			{ 'page-token': 'p1' },
			'page 1 returned a page token seen before',
		],
	] as const)('fails as a whole on %s', async (_name, overrides, options, message) => {
		const answer = (seen: Seen) =>
			(overrides as Record<string, unknown>)[seen.query.page_token ?? ''] ?? pages(5)(seen);
		await expect(
			runCommand('chat', 'list', [], { 'page-all': true, ...options }, { 'GET im/v1/chats': answer }),
		).rejects.toThrow(`Feishu chat list ${message}`);
	});

	it('stops between pages when cancelled', async () => {
		const controller = new AbortController();
		const routes = {
			'GET im/v1/pins': (seen: Seen) => {
				if (seen.query.page_token === 'p1') controller.abort(new Error('stopped'));
				return pages(5)(seen);
			},
		};
		await expect(
			runCommand('message', 'pins', ['oc_1'], { 'page-all': true }, routes, { signal: controller.signal }),
		).rejects.toThrow('stopped');
	});

	it('is offered on every list command and refused where it does not apply', async () => {
		const lists = [
			['chat', 'list'],
			['chat', 'search'],
			['chat', 'members'],
			['message', 'list'],
			['message', 'search'],
			['message', 'readers'],
			['message', 'reactions'],
			['message', 'pins'],
			['contact', 'users'],
			['contact', 'departments'],
			['drive', 'list'],
			['docs', 'blocks'],
		] as const;
		for (const [group, name] of lists) {
			const options = (command(group, name).options ?? []).map((option) => option.name);
			expect(options, `${group} ${name}`).toEqual(expect.arrayContaining(['page-all', 'page-limit']));
		}
		const rejects = (group: string, name: string, args: string[], options: Record<string, unknown>, message: string) =>
			expect(
				Promise.resolve().then(() => command(group, name).prepare(cliContext(args, options as never))),
			).rejects.toThrow(message);
		await rejects(
			'drive',
			'list',
			[],
			{ query: 'x', 'page-all': true },
			'--page-all does not apply to this mode of feishu drive list',
		);
		await rejects('chat', 'list', [], { 'page-limit': '3' }, '--page-limit requires --page-all');
		await rejects('chat', 'list', [], { 'page-all': true, 'page-limit': '1001' }, 'between 1 and 1000');
		// docs export reads every page itself and has its own bound; the list's --page-all does not apply.
		await rejects(
			'docs',
			'export',
			['doc_1'],
			{ 'page-all': true },
			'--page-all does not apply to this mode of feishu docs export',
		);
		expect(command('message', 'send').options?.some((option) => option.name === 'page-all')).toBe(false);
		vi.restoreAllMocks();
	});
});
