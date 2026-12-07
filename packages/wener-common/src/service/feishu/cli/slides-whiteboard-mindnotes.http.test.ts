import { describe, expect, it } from 'vitest';
import { FeishuDecimalStringSchema, FeishuPathIdSchema } from '../spec-runtime';
import { cliContext, command, runCommand, type Seen, TENANT, USER } from './routes.fixture';

const PRES = 'pres_123';
const WB = 'wb_123';
const MN = 'mn_123';
const yes = { yes: true };
const highRisk = { yes: true, 'confirm-high-risk': true };
const req = ({ method, path, query, body }: Seen) => ({ method, path, query, body });

const routes = {
	'POST slides_ai/v1/xml_presentations': () => ({ xml_presentation_id: PRES, slide_ids: ['s1'], revision_id: 1 }),
	[`GET slides_ai/v1/xml_presentations/${PRES}`]: () => ({ xml_presentation: { id: PRES } }),
	[`GET slides_ai/v1/xml_presentations/${PRES}/slide`]: () => ({ slide: { id: 's1' }, revision_id: 1 }),
	[`POST slides_ai/v1/xml_presentations/${PRES}/slide`]: () => ({ slide_id: 's2', revision_id: 2 }),
	[`POST slides_ai/v1/xml_presentations/${PRES}/slide/replace`]: () => ({ revision_id: 3 }),
	[`DELETE slides_ai/v1/xml_presentations/${PRES}/slide`]: () => ({ revision_id: 4 }),
	[`GET slides_ai/v1/xml_presentations/${PRES}/histories`]: (seen: Seen) =>
		seen.query.page_token
			? { entries: [{ id: 'v2' }], has_more: false, page_token: '' }
			: { entries: [{ id: 'v1' }], has_more: true, page_token: 'p2' },
	[`POST slides_ai/v1/xml_presentations/${PRES}/history/revert`]: () => ({ task_id: 't1', status: 'pending' }),
	[`GET slides_ai/v1/xml_presentations/${PRES}/history/revert_status`]: () => ({ status: 'done' }),
	[`POST slides_ai/v1/xml_presentations/${PRES}/slide_images`]: () => ({ slide_images: [], total_count: 0 }),
	'POST slides_ai/v1/slide_image/render': () => ({ slide_image: { url: 'https://example.com/s.png' } }),
	[`GET board/v1/whiteboards/${WB}/nodes`]: () => ({ nodes: [{ id: 'n1' }] }),
	[`POST board/v1/whiteboards/${WB}/nodes`]: () => ({ ids: ['n2'] }),
	[`POST board/v1/whiteboards/${WB}/nodes/plantuml`]: () => ({ node_id: 'n3' }),
	[`POST board/v1/whiteboards/${WB}/export`]: () => ({ svg: '<svg/>' }),
	[`GET mindnote/v1/mindnotes/${MN}/nodes`]: () => ({ nodes: [{ id: 'm1' }] }),
	[`POST mindnote/v1/mindnotes/${MN}/nodes`]: () => ({ ids: ['m2'], client_token: 'ct1' }),
};

describe('Feishu Slides, Whiteboard and Mindnotes commands', () => {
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
		await reject('slides slide', 'create', [PRES], { slide: '@s.json' }, 'requires --yes');
		await reject(
			'slides slide',
			'replace',
			[PRES],
			{ ...yes, 'slide-id': 's1', parts: '@p.json' },
			'requires --confirm-high-risk',
		);
		await reject('slides slide', 'delete', [PRES], { ...yes, 'slide-id': 's1' }, 'requires --confirm-high-risk');
		await reject('slides history', 'revert', [PRES], { ...yes, version: 'v1' }, 'requires --confirm-high-risk');
		await reject('whiteboard node', 'create', [WB], { ...yes, nodes: '@n.json' }, 'requires --confirm-high-risk');
		await reject(
			'whiteboard node',
			'create-diagram',
			[WB],
			{ ...yes, syntax: 'mermaid', source: '@m.mmd' },
			'requires --confirm-high-risk',
		);
		await reject('mindnotes node', 'create', [MN], { nodes: '@m.json' }, 'requires --yes');
	});

	it('rejects dot path segments and oversized or non-finite decimals in spec-runtime schemas', () => {
		expect(FeishuPathIdSchema.safeParse('.').success).toBe(false);
		expect(FeishuPathIdSchema.safeParse('..').success).toBe(false);
		expect(FeishuPathIdSchema.safeParse('pres_123').success).toBe(true);
		expect(FeishuDecimalStringSchema.safeParse('0.5').success).toBe(true);
		expect(FeishuDecimalStringSchema.safeParse('-123.45').success).toBe(true);
		expect(FeishuDecimalStringSchema.safeParse('1'.repeat(33)).success).toBe(false);
		expect(FeishuDecimalStringSchema.safeParse('1'.repeat(310)).success).toBe(false);
	});

	it('sends expected slides requests including high-risk delete/revert and history pagination', async () => {
		const del = await runCommand(
			'slides slide',
			'delete',
			[PRES],
			{ ...highRisk, 'slide-id': 's1', revision: '2' },
			routes,
			{
				identity: 'user',
			},
		);
		expect(del.seen.map((s) => [req(s), s.auth])).toEqual([
			[
				{
					method: 'DELETE',
					path: `slides_ai/v1/xml_presentations/${PRES}/slide`,
					query: { slide_id: 's1', revision_id: '2' },
					body: undefined,
				},
				USER,
			],
		]);

		const rev = await runCommand('slides history', 'revert', [PRES], { ...highRisk, version: 'v1' }, routes, {
			identity: 'tenant',
		});
		expect(rev.seen.map((s) => [req(s), s.auth])).toEqual([
			[
				{
					method: 'POST',
					path: `slides_ai/v1/xml_presentations/${PRES}/history/revert`,
					query: {},
					body: { history_version_id: 'v1' },
				},
				TENANT,
			],
		]);

		const partial = await runCommand(
			'slides history',
			'list',
			[PRES],
			{ 'page-all': true, 'page-limit': '1' },
			routes,
			{ identity: 'user' },
		);
		expect(partial.result).toMatchObject({ hasMore: true, pageToken: 'p2', pages: 1 });
		expect(command('slides history', 'list').moreResults!(partial.result)).toContain('--page-token p2');
	});

	it('sends expected whiteboard and mindnotes requests', async () => {
		const diagram = await runCommand(
			'whiteboard node',
			'create-diagram',
			[WB],
			{
				...highRisk,
				syntax: 'mermaid',
				source: 'graph TD; A-->B',
				overwrite: true,
				'idempotency-key': 'tok_1234567890',
			},
			routes,
			{ identity: 'user' },
		);
		expect(diagram.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `board/v1/whiteboards/${WB}/nodes/plantuml`,
				query: { client_token: 'tok_1234567890' },
				body: { plant_uml_code: 'graph TD; A-->B', syntax_type: 2, diagram_type: 0, parse_mode: 1, overwrite: true },
			},
		]);

		const svg = await runCommand('whiteboard', 'export-svg', [WB], {}, routes, { identity: 'tenant' });
		expect(svg.seen.map(req)).toEqual([
			{ method: 'POST', path: `board/v1/whiteboards/${WB}/export`, query: {}, body: { export_type: 'svg' } },
		]);

		const mn = await runCommand(
			'mindnotes node',
			'create',
			[MN],
			{ ...yes, nodes: '[{"text":"root"}]', 'idempotency-key': 'ct1' },
			routes,
			{ identity: 'user' },
		);
		expect(mn.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `mindnote/v1/mindnotes/${MN}/nodes`,
				query: { user_id_type: 'open_id' },
				body: { nodes: [{ text: 'root' }], client_token: 'ct1' },
			},
		]);
	});
});
