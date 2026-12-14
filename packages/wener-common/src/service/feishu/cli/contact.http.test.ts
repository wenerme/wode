import { describe, expect, it } from 'vitest';
import { cliContext, command, runCommand, type Seen, USER } from './routes.fixture';

/** `user search|me|get` over a fake fetch: requests, identities and pages. */
const hits = (seen: Seen) =>
	seen.query.page_token
		? { items: [{ id: 'ou_2', display_info: 'B' }], has_more: false }
		: {
				items: [{ id: 'ou_1', display_info: 'A', meta_data: { i18n_names: { zh_cn: 'A' } } }],
				has_more: true,
				page_token: 'p2',
			};
const routes = {
	'POST contact/v3/users/search': hits,
	'POST contact/v3/users/basic_batch': (seen: Seen) => ({
		users: (seen.body as { user_ids: string[] }).user_ids.map((id) => ({ user_id: id, name: id.toUpperCase() })),
	}),
	'GET contact/v3/users/ou_1': () => ({ user: { open_id: 'ou_1', name: 'One' } }),
};

describe('Feishu user search, me and get', () => {
	it('searches as the user with a query and filters, following pages with --page-all', async () => {
		const { seen, result } = await runCommand(
			'user',
			'search',
			[' Alice '],
			{ 'has-chatted': true, 'exclude-external': true, user: ['ou_x'], 'page-size': '30', 'page-all': true },
			routes,
			{ identity: 'user' },
		);
		expect(seen.map(({ method, path, query, body, auth }) => ({ method, path, query, body, auth }))).toEqual([
			{
				method: 'POST',
				path: 'contact/v3/users/search',
				query: { page_size: '30' },
				body: { query: 'Alice', filter: { user_ids: ['ou_x'], has_contact: true, exclude_outer_contact: true } },
				auth: USER,
			},
			{
				method: 'POST',
				path: 'contact/v3/users/search',
				query: { page_size: '30', page_token: 'p2' },
				body: { query: 'Alice', filter: { user_ids: ['ou_x'], has_contact: true, exclude_outer_contact: true } },
				auth: USER,
			},
		]);
		expect(result).toMatchObject({ items: [{ id: 'ou_1' }, { id: 'ou_2' }], pages: 2, hasMore: false });
	});

	it('reports more results on one page and refuses an empty search before any request', async () => {
		const { result } = await runCommand('user', 'search', ['Alice'], {}, routes, { identity: 'user' });
		expect(command('user', 'search').moreResults!(result)).toContain('--page-token p2');
		await expect(Promise.resolve().then(() => command('user', 'search').prepare(cliContext([], {})))).rejects.toThrow(
			'Provide a query or at least one filter',
		);
	});

	it.each([
		['search', ['Alice']],
		['me', []],
	])('refuses user %s as the bot before reading credentials', async (name, args) => {
		const ctx = cliContext(args, {}, { identity: 'tenant' });
		await expect(Promise.resolve().then(() => command('user', name).prepare(ctx))).rejects.toThrow(
			`Requested Feishu identity is not supported by user ${name}`,
		);
	});

	it('reads the signed-in user through authen/v1/user_info', async () => {
		const { result } = await runCommand('user', 'me', [], {}, routes, { identity: 'user' });
		// The route fixture answers user_info itself with the bound open_id.
		expect(result).toEqual({ open_id: 'ou_me' });
	});

	it('gets several users through basic_batch as either identity, and one user through users/{id}', async () => {
		for (const identity of ['user', 'tenant'] as const) {
			const { seen, result } = await runCommand('user', 'get', ['ou_a', 'ou_b'], {}, routes, { identity });
			expect(seen.map(({ path, query, body }) => ({ path, query, body }))).toEqual([
				{ path: 'contact/v3/users/basic_batch', query: {}, body: { user_ids: ['ou_a', 'ou_b'] } },
			]);
			expect(result).toEqual({
				users: [
					{ user_id: 'ou_a', name: 'OU_A' },
					{ user_id: 'ou_b', name: 'OU_B' },
				],
			});
			expect(command('user', 'get').table!(result).rows).toEqual([
				['ou_a', 'OU_A'],
				['ou_b', 'OU_B'],
			]);
		}
		const one = await runCommand('user', 'get', ['ou_1'], {}, routes, { identity: 'tenant' });
		expect(one.result).toEqual({ open_id: 'ou_1', name: 'One' });
		const basic = await runCommand('user', 'get', ['ou_1'], { basic: true, 'user-id-type': 'union_id' }, routes);
		expect(basic.seen[0]).toMatchObject({ path: 'contact/v3/users/basic_batch', query: { user_id_type: 'union_id' } });
	});

	it('refuses more than 10 ids or ids with --email', async () => {
		const ids = Array.from({ length: 11 }, (_, index) => `ou_${index}`);
		await expect(Promise.resolve().then(() => command('user', 'get').prepare(cliContext(ids, {})))).rejects.toThrow(
			'Provide at most 10 user ids',
		);
		await expect(
			Promise.resolve().then(() => command('user', 'get').prepare(cliContext(['ou_a', 'ou_b'], { email: 'a@b.c' }))),
		).rejects.toThrow('--email takes no user ids');
	});
});
