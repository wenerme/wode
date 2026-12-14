import { describe, expect, it } from 'vitest';
import { fixtureService, lost } from './flows.fixture';
import {
	FeishuFlowError,
	feishuByteSource,
	feishuDocxImages,
	feishuPullDocx,
	feishuPushDocx,
	feishuRenderDocx,
	feishuWriteMarkdown,
} from './index';

const text = (id: string, content: string) => ({
	block_id: id,
	block_type: 2,
	text: { elements: [{ text_run: { content } }] },
});
/** A conversion of `count` paragraphs (and the images it lists), as Feishu answers it. */
const converted = (count: number, images: string[] = []) => ({
	first_level_block_ids: [
		...Array.from({ length: count }, (_, index) => `t${index}`),
		...images.map((_, index) => `img${index}`),
	],
	blocks: [
		...Array.from({ length: count }, (_, index) => text(`t${index}`, `p${index}`)),
		...images.map((_, index) => ({ block_id: `img${index}`, block_type: 27, image: { token: '' } })),
	],
	block_id_to_image_urls: images.map((url, index) => ({ block_id: `img${index}`, image_url: url })),
});
/** One batch answer: the next revision and the real IDs of the blocks it wrote. */
const written = (input: Record<string, unknown>) => ({
	document_revision_id: Number(input.revisionId) + 1,
	block_id_relations: (input.descendants as { block_id: string }[]).map((block) => ({
		temporary_block_id: block.block_id,
		block_id: `r_${block.block_id}`,
	})),
});
const document =
	(revision: number, title = 'Plan') =>
	() => ({ document: { revision_id: revision, title } });

describe('Feishu document flows without the CLI', () => {
	it('writes Markdown in batches and reports the batches written when one fails', async () => {
		let batches = 0;
		const { service, calls } = fixtureService({
			convertDocxMarkdown: () => converted(450),
			getDocxDocument: document(5),
			getDocxBlock: () => ({ block: { children: [] } }),
			createDocxBlockDescendants: (input) => {
				if (++batches === 2) throw lost();
				return written(input);
			},
		});
		const failure = (await feishuWriteMarkdown(service, {
			target: { docx: 'doxcnAbc' },
			markdown: '# Plan\n\nBody',
		}).catch((e: unknown) => e)) as FeishuFlowError;
		expect(failure).toBeInstanceOf(FeishuFlowError);
		expect(failure.message).toContain('could not confirm step 2 of 3 (batch 2 of 3)');
		expect(failure.report).toMatchObject({
			status: 'unknown',
			reason: 'wrote batches 1..1 of 3 to document doxcnAbc; rerunning will write the content again',
			detail: { id: 'doxcnAbc', batches: { written: 1, total: 3 }, revision: 6 },
		});
		expect(failure.report.steps.map((step) => step.outcome)).toEqual(['done', 'unknown', 'not-sent']);
		expect(new Set(calls.filter((call) => call.tool !== 'whoami').map((call) => call.principal))).toEqual(
			new Set(['cli_app:ou_owner']),
		);
	});

	it('uploads Markdown images through ports.source into their blocks', async () => {
		const opened: string[] = [];
		const { service, calls } = fixtureService({
			convertDocxMarkdown: () => converted(1, ['chart.png']),
			getDocxDocument: document(5),
			getDocxBlock: () => ({ block: { children: [] } }),
			createDocxBlockDescendants: written,
			uploadDocxImage: () => ({ file_token: 'boxcnImg' }),
			replaceDocxImage: () => ({ document_revision_id: 9 }),
		});
		const result = await feishuWriteMarkdown(
			service,
			{ target: { docx: 'doxcnAbc' }, markdown: 'Body\n\n![](chart.png)' },
			{
				ports: {
					source: async (ref) => {
						opened.push(ref);
						return feishuByteSource(new Uint8Array([1, 2, 3]));
					},
				},
			},
		);
		expect(result).toMatchObject({ documentId: 'doxcnAbc', revision: 9 });
		expect(opened).toEqual(['chart.png', 'chart.png']);
		expect(calls.find((call) => call.tool === 'uploadDocxImage')?.input).toMatchObject({
			documentId: 'doxcnAbc',
			blockId: 'r_img0',
			fileName: 'chart.png',
		});
	});

	it('previews a Markdown write from the Markdown alone', async () => {
		const { service, calls } = fixtureService({});
		const preview = await feishuWriteMarkdown(
			service,
			{ target: { announcement: 'oc_abc' }, markdown: 'Hello', mode: 'overwrite' },
			{ dryRun: true },
		);
		expect(preview).toMatchObject({ dryRun: true, estimated: true, batches: 1 });
		expect(calls.every((call) => call.input.dryRun === true)).toBe(true);
	});

	it('refuses a push from another revision before anything is written (revision CAS)', async () => {
		const { service, calls } = fixtureService({ getDocxDocument: document(8) });
		await expect(
			feishuPushDocx(service, { documentId: 'doxcnAbc', baseRevision: 7, markdown: 'New body' }),
		).rejects.toThrow('The document is at revision 8, but the Markdown was pulled at revision 7');
		expect(calls.map((call) => call.tool)).toEqual(['whoami', 'getDocxDocument']);
	});

	it('refuses to delete blocks Markdown cannot rebuild unless allowed, then pushes', async () => {
		const page = { block_id: 'doxcnAbc', block_type: 1, children: ['old1'] };
		const underlined = {
			block_id: 'old1',
			block_type: 2,
			text: { elements: [{ text_run: { content: 'x', text_element_style: { underline: true } } }] },
		};
		// The revision read before writing, then the latest one the check before deleting reads.
		let reads = 0;
		const handlers = {
			getDocxDocument: () => ({ document: { revision_id: reads++ ? 8 : 7, title: 'Plan' } }),
			listDocxBlocks: () => ({ items: [page, underlined], hasMore: false }),
			convertDocxMarkdown: () => converted(1),
			getDocxBlock: () => ({ block: { children: ['old1', 'r_t0'] } }),
			createDocxBlockDescendants: written,
			deleteDocxBlockChildren: () => ({ document_revision_id: 9 }),
		};
		const refused = fixtureService(handlers);
		await expect(
			feishuPushDocx(refused.service, { documentId: 'doxcnAbc', baseRevision: 7, markdown: 'New body' }),
		).rejects.toThrow('1 block(s) the push would delete hold content Markdown cannot rebuild as it is (underline x1)');
		expect(refused.calls.some((call) => call.tool === 'createDocxBlockDescendants')).toBe(false);
		reads = 0;
		const allowed = fixtureService(handlers);
		const result = await feishuPushDocx(allowed.service, {
			documentId: 'doxcnAbc',
			baseRevision: 7,
			markdown: 'New body',
			allow: { dropElements: true },
		});
		expect(result).toMatchObject({
			documentId: 'doxcnAbc',
			baseRevision: 7,
			revision: 9,
			batches: 1,
			replaced: 1,
			dropped: { commentAnchors: 0, elements: { blocks: 1, kinds: { underline: 1 } } },
		});
	});

	it('pulls and renders a document with its baseline, and streams its images', async () => {
		const blocks = [
			{ block_id: 'doxcnAbc', block_type: 1, children: ['b1', 'b2'] },
			text('b1', 'Hello'),
			{ block_id: 'b2', block_type: 27, image: { token: 'boxcnImg' } },
		];
		const { service } = fixtureService({
			getDocxDocument: document(4),
			listDocxBlocks: () => ({ items: blocks, hasMore: false }),
			downloadDriveMedia: () => ({ data: new Uint8Array([1]), contentType: 'image/png' }),
		});
		const pulled = await feishuPullDocx(service, { ref: 'doxcnAbc', imageUrl: (token) => `assets/${token}.png` });
		expect(pulled).toMatchObject({
			documentId: 'doxcnAbc',
			revision: 4,
			title: 'Plan',
			images: [{ token: 'boxcnImg' }],
		});
		expect(pulled.markdown).toContain('Hello');
		expect(pulled.markdown).toContain('assets/boxcnImg.png');
		expect(pulled.digest).toMatch(/\S/u);
		const rendered = await feishuRenderDocx(service, { documentId: 'doxcnAbc', revision: 4 });
		expect(rendered.markdown).toContain('boxcnImg');
		const names: string[] = [];
		for await (const image of feishuDocxImages(service, rendered.blocks, {
			label: 'docs images',
			option: 'images',
			binding: {},
			done: () => '',
		}))
			names.push(image.name);
		expect(names).toEqual(['boxcnImg.png']);
	});
});
