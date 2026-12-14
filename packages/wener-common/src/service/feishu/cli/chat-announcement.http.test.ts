import { describe, expect, it } from 'vitest';
import { feishuDocxClientToken } from '../docx-blocks';
import { createFeishuServiceToolClient } from './client';
import { type Answer, cliContext, command, routeHarness, runCommand, type Seen, TENANT } from './routes.fixture';

/** `chat update-announcement` end to end: CLI → tool client → runtime → provider → fake fetch. */
const CHAT = 'oc_0123456789abcdef0123456789abcdef';
const BASE = `docx/v1/chats/${CHAT}/announcement`;
const CREATE = `POST ${BASE}/blocks/page_1/children`;
const DELETE = `DELETE ${BASE}/blocks/page_1/children/batch_delete`;
const flat = (count: number) => ({
	first_level_block_ids: Array.from({ length: count }, (_, index) => `tmp_${index}`),
	blocks: Array.from({ length: count }, (_, index) => ({
		block_id: `tmp_${index}`,
		block_type: 2,
		parent_id: '',
		children: [],
		text: { elements: [{ text_run: { content: `line ${index}` } }] },
	})),
});

/**
 * An announcement at revision 4 whose page block `page_1` holds `old_1`, `old_2`, listed over two pages. Each create
 * appends `new_N` at the requested index and bumps the revision. `latestRevision` overrides the revision reads after
 * the first.
 */
function announcement(options: { blocks?: number; latestRevision?: () => number; failCreate?: number } = {}) {
	const state = { revision: 4, children: ['old_1', 'old_2'], created: 0, creates: 0, metaReads: 0 };
	// Feishu answers a repeated client_token from its cache, without writing again.
	const replies = new Map<string, unknown>();
	const routes: Record<string, Answer> = {
		'POST docx/v1/documents/blocks/convert': () => flat(options.blocks ?? 3),
		[`GET ${BASE}`]: () => ({
			announcement_type: 'docx',
			revision_id: state.metaReads++ ? (options.latestRevision?.() ?? state.revision) : state.revision,
		}),
		[`GET ${BASE}/blocks`]: (seen) =>
			seen.query.page_token === 'more'
				? { items: [{ block_id: 'old_2', block_type: 2 }], has_more: false }
				: {
						items: [{ block_id: 'page_1', block_type: 1, children: [...state.children] }],
						has_more: true,
						page_token: 'more',
					},
		[CREATE]: (seen) => {
			const token = seen.query.client_token;
			if (token && replies.has(token)) return replies.get(token);
			if (++state.creates === options.failCreate)
				return Response.json({ code: 1770001, msg: 'upstream text' }, { status: 400 });
			const { children, index } = seen.body as { children: unknown[]; index: number };
			// The API takes an index from 0 to the current number of children.
			if (index > state.children.length)
				return Response.json({ code: 1770002, msg: 'index out of range' }, { status: 400 });
			const ids = children.map(() => `new_${state.created++}`);
			state.children.splice(index, 0, ...ids);
			const reply = { revision_id: ++state.revision, children: ids.map((block_id) => ({ block_id, block_type: 2 })) };
			if (token) replies.set(token, reply);
			return reply;
		},
		[DELETE]: (seen) => {
			const { start_index, end_index } = seen.body as { start_index: number; end_index: number };
			state.children.splice(start_index, end_index - start_index);
			return { revision_id: ++state.revision };
		},
	};
	return { routes, state };
}
const writes = (seen: readonly Seen[]) =>
	seen.filter((entry) => entry.method !== 'GET' && !entry.path.endsWith('/convert'));
const highRisk = { yes: true, 'confirm-high-risk': true };

async function attempt(options: Record<string, unknown>, routes: Record<string, Answer>) {
	const test = routeHarness(routes);
	try {
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: false });
		const run = await command('chat', 'update-announcement').prepare(cliContext([CHAT], options as never));
		return { seen: test.seen, result: await run(client, {}), error: undefined };
	} catch (error) {
		return { seen: test.seen, error: error as Error };
	} finally {
		await test.runtime.close();
	}
}

describe('Feishu chat update-announcement', () => {
	it('appends flat blocks after the existing ones, at the revision it read, in batches of 50', async () => {
		const { routes, state } = announcement({ blocks: 60 });
		const { seen, result } = await runCommand(
			'chat',
			'update-announcement',
			[CHAT],
			{ markdown: 'x', yes: true },
			routes,
		);
		const created = writes(seen);
		expect(created.map((entry) => [entry.path, entry.query, (entry.body as { index: number }).index])).toEqual([
			[`${BASE}/blocks/page_1/children`, { revision_id: '4' }, 2],
			[`${BASE}/blocks/page_1/children`, { revision_id: '5' }, 52],
		]);
		const first = created[0]!.body as { children: Record<string, unknown>[] };
		expect(first.children).toHaveLength(50);
		// The API assigns IDs and takes no nesting: neither goes in the request.
		expect(first.children.every((block) => !('block_id' in block) && !('children' in block))).toBe(true);
		expect(created.every((entry) => entry.auth === TENANT)).toBe(true);
		expect(state.children).toHaveLength(62);
		expect(result).toMatchObject({
			revision_id: 6,
			steps: [{ produced: { revision: '5' } }, { produced: { revision: '6' } }],
		});
		// The page block came from the listing, read at the revision before writing, over both pages.
		expect(seen.filter((entry) => entry.path === `${BASE}/blocks`).map((entry) => entry.query)).toEqual([
			{ page_size: '500', revision_id: '4' },
			{ page_size: '500', revision_id: '4', page_token: 'more' },
		]);
	});

	it('overwrites by writing first and deleting the old blocks only after the latest layout checks out', async () => {
		const { routes, state } = announcement();
		const { seen } = await runCommand(
			'chat',
			'update-announcement',
			[CHAT],
			{ markdown: 'x', mode: 'overwrite', ...highRisk },
			routes,
		);
		expect(writes(seen).map((entry) => `${entry.method} ${entry.query.revision_id}`)).toEqual(['POST 4', 'DELETE 5']);
		expect(writes(seen)[1]!.body).toEqual({ start_index: 0, end_index: 2 });
		expect(state.children).toEqual(['new_0', 'new_1', 'new_2']);
	});

	it('deletes nothing when someone else edited after the new blocks were written', async () => {
		const { routes, state } = announcement({ latestRevision: () => 9 });
		const { seen, error } = await attempt({ markdown: 'x', mode: 'overwrite', ...highRisk }, routes);
		expect(writes(seen).map((entry) => entry.method)).toEqual(['POST']);
		expect(error?.message).toBe(
			'Feishu chat update-announcement failed at step 2 of 2 (delete the previous blocks): the announcement changed ' +
				`after the new blocks were written, so nothing was deleted; wrote batches 1..1 of 1 to announcement ${CHAT}; the ` +
				'new content is in place and the 2 previous block(s) were kept, so the announcement needs manual cleanup (3 new ' +
				'top-level block(s))',
		);
		expect(state.children).toEqual(['old_1', 'old_2', 'new_0', 'new_1', 'new_2']);
	});

	it('reports a partial append, never upstream text, and keys each batch for a rerun', async () => {
		const { routes } = announcement({ blocks: 60, failCreate: 2 });
		const { seen, error } = await attempt({ markdown: 'x', yes: true, 'idempotency-key': 'k1' }, routes);
		expect(error?.message).toMatch(
			new RegExp(
				`^Feishu chat update-announcement failed at step 2 of 2 \\(batch 2 of 2\\): .+; wrote batches 1\\.\\.1 of 2 to ` +
					`announcement ${CHAT}; rerunning with the same --idempotency-key skips the batches already written$`,
				'u',
			),
		);
		expect(error?.message).not.toContain('upstream text');
		expect(writes(seen).map((entry) => entry.query.client_token)).toEqual([
			await feishuDocxClientToken({ documentId: CHAT, key: 'k1', batch: 1 }),
			await feishuDocxClientToken({ documentId: CHAT, key: 'k1', batch: 2 }),
		]);
	});

	it('resumes a rerun with the same key after the batches already written, counting a replayed batch once', async () => {
		const { routes, state } = announcement({ blocks: 60, failCreate: 2 });
		const options = { markdown: 'x', yes: true, 'idempotency-key': 'k1' };
		expect((await attempt(options, routes)).error).toBeDefined();
		expect(state.children).toHaveLength(52);
		const rerun = await attempt(options, routes);
		expect(rerun.error).toBeUndefined();
		// Batch 1 is answered from the cache with blocks already there; batch 2 goes after them, not past the end.
		expect(writes(rerun.seen).map((entry) => (entry.body as { index: number }).index)).toEqual([52, 52]);
		expect(state.children).toHaveLength(62);
		expect(state.children.slice(52)).toEqual(Array.from({ length: 10 }, (_, index) => `new_${50 + index}`));
	});

	it.each([
		[
			'nested content',
			{
				'POST docx/v1/documents/blocks/convert': () => ({
					first_level_block_ids: ['tmp_0'],
					blocks: [
						{ block_id: 'tmp_0', block_type: 12, children: ['tmp_1'] },
						{ block_id: 'tmp_1', block_type: 12, children: [] },
					],
				}),
			},
			'The Markdown converted to nested blocks',
		],
		[
			'a legacy announcement',
			{ [`GET ${BASE}`]: () => ({ announcement_type: 'doc', revision_id: 1 }) },
			'The chat has a legacy (non-docx) announcement',
		],
		[
			'a repeated page token',
			{ [`GET ${BASE}/blocks`]: () => ({ items: [], has_more: true, page_token: 'loop' }) },
			'returned a page token seen before',
		],
		[
			'no page block',
			{ [`GET ${BASE}/blocks`]: () => ({ items: [{ block_id: 'b', block_type: 2 }], has_more: false }) },
			'The announcement has no page block',
		],
	])('writes nothing for %s', async (_name, override, message) => {
		const { routes } = announcement();
		const { seen, error } = await attempt({ markdown: 'x', yes: true }, { ...routes, ...override });
		expect(error?.message).toContain(message);
		expect(writes(seen)).toEqual([]);
	});

	it.each([
		[{ markdown: 'x' }, 'requires --yes'],
		[{ markdown: 'x', mode: 'overwrite', yes: true }, 'is a high-risk write and requires --confirm-high-risk'],
		[
			{ markdown: '![a](https://x.test/a.png)', yes: true },
			'A chat announcement cannot upload Markdown images (1); remove them',
		],
	] as const)('refuses %j before any request', async (options, message) => {
		const test = routeHarness({});
		await expect(
			Promise.resolve().then(() =>
				command('chat', 'update-announcement').prepare(cliContext([CHAT], options as never)),
			),
		).rejects.toThrow(message);
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});

	it('takes a chat link and previews locally, reading nothing', async () => {
		const run = await command('chat', 'update-announcement').prepare(
			cliContext(
				[`https://applink.feishu.cn/client/chat/open?openChatId=${CHAT}`],
				{ markdown: '# a\n\nb', mode: 'overwrite', 'dry-run': true },
				{ readOnly: true, serviceConfig: { domain: 'feishu' } },
			),
		);
		const preview = (await run.local!({})) as { dryRun: boolean; estimated: boolean; requests: { path: string }[] };
		expect(preview).toMatchObject({ dryRun: true, estimated: true, batches: 1 });
		expect(preview.requests.map((request) => request.path)).toEqual([
			'/open-apis/docx/v1/chats/{chat_id}/announcement/blocks/{block_id}/children',
			'/open-apis/docx/v1/chats/{chat_id}/announcement/blocks/{block_id}/children/batch_delete',
		]);
	});
});
