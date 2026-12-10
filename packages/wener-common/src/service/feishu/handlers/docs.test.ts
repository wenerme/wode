import { describe, expect, it } from 'vitest';
import { local, ok } from '../provider.fixture';

const token = '01234567-89ab-8cde-8f01-23456789abcd';
const block = { block_id: 'tmp_1', block_type: 2, text: { elements: [] } };

describe('Feishu Docx write handlers (local service)', () => {
	it('creates, converts, reads a block, inserts and deletes with the contract shapes', async () => {
		const { feishu } = local({
			'POST docx/v1/documents': () => ok({ document: { document_id: 'doc_new', revision_id: 1, title: 'T' } }),
			'POST docx/v1/documents/blocks/convert': () => ok({ first_level_block_ids: ['tmp_1'], blocks: [block] }),
			'GET docx/v1/documents/doc_1/blocks/doc_1': () => ok({ block: { block_id: 'doc_1', children: ['b1'] } }),
			'POST docx/v1/documents/doc_1/blocks/doc_1/descendant': () => ok({ document_revision_id: 8, extra: true }),
			'DELETE docx/v1/documents/doc_1/blocks/doc_1/children/batch_delete': () => ok({ document_revision_id: 9 }),
		});
		await expect(feishu.createDocxDocument({ title: 'T' })).resolves.toMatchObject({
			document: { document_id: 'doc_new' },
		});
		await expect(feishu.convertDocxMarkdown({ markdown: '# T' })).resolves.toEqual({
			first_level_block_ids: ['tmp_1'],
			blocks: [block],
		});
		await expect(feishu.getDocxBlock({ documentId: 'doc_1', blockId: 'doc_1', revisionId: 7 })).resolves.toMatchObject({
			block: { children: ['b1'] },
		});
		const target = { documentId: 'doc_1', blockId: 'doc_1', revisionId: 7, clientToken: token };
		await expect(
			feishu.createDocxBlockDescendants({ ...target, childrenId: ['tmp_1'], descendants: [block], index: 0 }),
		).resolves.toEqual({ document_revision_id: 8, extra: true });
		await expect(feishu.deleteDocxBlockChildren({ ...target, startIndex: 0, endIndex: 1 })).resolves.toEqual({
			document_revision_id: 9,
		});
	});

	it('refuses inputs outside the contract before any request', async () => {
		const { feishu, fetch } = local({});
		const target = { documentId: 'doc_1', blockId: 'doc_1' };
		const tooMany = Array.from({ length: 1001 }, (_, index) => ({ block_id: `b${index}`, block_type: 2 }));
		for (const attempt of [
			() => feishu.deleteDocxBlockChildren({ ...target, startIndex: 2, endIndex: 2 }),
			() => feishu.deleteDocxBlockChildren({ ...target, startIndex: 0, endIndex: 1, clientToken: 'not-a-uuid' }),
			() => feishu.createDocxBlockDescendants({ ...target, childrenId: ['b0'], descendants: tooMany }),
			() => feishu.createDocxBlockDescendants({ ...target, childrenId: [], descendants: [block] }),
			() => feishu.convertDocxMarkdown({ markdown: '' }),
		])
			await expect(attempt()).rejects.toThrow('Invalid Feishu service input');
		expect(fetch).not.toHaveBeenCalled();
	});

	it('previews the writes from route templates without content, credentials or requests', async () => {
		const { feishu, fetch, tokens } = local({}, true);
		const target = { documentId: 'doc_private', blockId: 'doc_private', revisionId: 7, clientToken: token };
		await expect(feishu.createDocxDocument({ title: 'private title', dryRun: true })).resolves.toEqual({
			dryRun: true,
			requests: [{ method: 'POST', path: '/open-apis/docx/v1/documents', query: {}, body: { title: '<redacted>' } }],
		});
		await expect(
			feishu.createDocxBlockDescendants({
				...target,
				childrenId: ['tmp_1'],
				descendants: [block],
				index: 3,
				dryRun: true,
			}),
		).resolves.toEqual({
			dryRun: true,
			requests: [
				{
					method: 'POST',
					path: '/open-apis/docx/v1/documents/{document_id}/blocks/{block_id}/descendant',
					query: { document_revision_id: '<redacted>', client_token: '<redacted>' },
					body: { children_id: '<redacted>', descendants: '<redacted>', index: '<redacted>' },
				},
			],
		});
		await expect(
			feishu.deleteDocxBlockChildren({ ...target, startIndex: 0, endIndex: 4, dryRun: true }),
		).resolves.toEqual({
			dryRun: true,
			requests: [
				{
					method: 'DELETE',
					path: '/open-apis/docx/v1/documents/{document_id}/blocks/{block_id}/children/batch_delete',
					query: { document_revision_id: '<redacted>', client_token: '<redacted>' },
					body: { start_index: '<redacted>', end_index: '<redacted>' },
				},
			],
		});
		expect(fetch).not.toHaveBeenCalled();
		expect(tokens()).toBe(0);
	});
});
