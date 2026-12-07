import { describe, expect, it } from 'vitest';
import { fixtureService } from './flows.fixture';
import { feishuCollect, feishuPages, feishuWaitTask } from './index';

const list = (pages: Record<string, { items: string[]; next?: string }>) => (input: Record<string, unknown>) => {
	const page = pages[String(input.pageToken ?? '')]!;
	return { items: page.items, hasMore: page.next !== undefined, ...(page.next ? { pageToken: page.next } : {}) };
};

describe('Feishu paging and waiting without the CLI', () => {
	it('collects pages as one caller and keeps the cursor when the budget runs out', async () => {
		const pages = { '': { items: ['a'], next: 'p2' }, p2: { items: ['b'], next: 'p3' }, p3: { items: ['c'] } };
		const { service, calls } = fixtureService({ listChat: list(pages) });
		const first = await feishuCollect(service, { tool: 'listChat', input: {}, maxPages: 2 });
		expect(first).toEqual({ items: ['a', 'b'], pages: 2, hasMore: true, pageToken: 'p3' });
		expect(new Set(calls.filter((call) => call.tool === 'listChat').map((call) => call.principal))).toEqual(
			new Set(['cli_app:ou_owner']),
		);
		// Read on from the cursor the first read kept.
		const rest = await feishuCollect(service, { tool: 'listChat', input: { pageToken: first.pageToken } });
		expect(rest).toEqual({ items: ['c'], pages: 1, hasMore: false });
	});

	it('yields pages one at a time, and refuses a repeated cursor', async () => {
		const { service } = fixtureService({ listChat: list({ '': { items: ['a'], next: 'p2' }, p2: { items: ['b'] } }) });
		const seen: unknown[] = [];
		for await (const page of feishuPages(service, { tool: 'listChat', input: {} }, { principal: 'cli_app:ou_owner' }))
			seen.push([page.page, page.items, page.hasMore]);
		expect(seen).toEqual([
			[1, ['a'], true],
			[2, ['b'], false],
		]);
		const loop = fixtureService({
			listChat: list({ '': { items: ['a'], next: 'p2' }, p2: { items: ['b'], next: 'p2' } }),
		});
		await expect(feishuCollect(loop.service, { tool: 'listChat', input: {}, label: 'chat list' })).rejects.toThrow(
			'Feishu chat list page 2 returned a page token seen before',
		);
	});

	it('answers unknown with the task ID once a wait runs out, and done when the task finishes', async () => {
		const pending = fixtureService({ getDriveTask: () => ({ status: 'process' }) });
		const waited = await feishuWaitTask(pending.service, { kind: 'drive', id: 'task_1', attempts: 2, intervalMs: 100 });
		expect(waited).toEqual({ status: 'unknown', id: 'task_1', result: { status: 'process' }, checks: 2 });
		expect(
			pending.calls.filter((call) => call.tool === 'getDriveTask').map((call) => [call.input, call.principal]),
		).toEqual([
			[{ taskId: 'task_1' }, 'cli_app:ou_owner'],
			[{ taskId: 'task_1' }, 'cli_app:ou_owner'],
		]);
		let checks = 0;
		const done = fixtureService({ getDriveTask: () => ({ status: ++checks > 1 ? 'success' : 'process' }) });
		expect(await feishuWaitTask(done.service, { kind: 'drive', id: 'task_2', intervalMs: 100 })).toMatchObject({
			status: 'done',
			checks: 2,
		});
	});
});
