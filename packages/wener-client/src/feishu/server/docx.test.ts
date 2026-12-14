import { describe, expect, it } from 'vitest';
import { fixture, ok, type Route } from './client.fixture';

describe('FeishuDocxApi writes', () => {
	it('sends create, convert, block read, descendant insert and range delete with the documented shapes', async () => {
		const seen: unknown[] = [];
		const record =
			(data: unknown): Route =>
			(url, init) => {
				seen.push([
					init.method,
					url.pathname,
					Object.fromEntries(url.searchParams),
					init.body ? JSON.parse(String(init.body)) : undefined,
				]);
				return ok(data);
			};
		const blocks = [{ block_id: 'tmp_1', block_type: 2, text: { elements: [] } }];
		const { client } = fixture({
			'POST docx/v1/documents': record({ document: { document_id: 'doc_new', revision_id: 1 } }),
			'POST docx/v1/documents/blocks/convert': record({ first_level_block_ids: ['tmp_1'], blocks }),
			'GET docx/v1/documents/doc_1/blocks/doc_1': record({ block: { block_id: 'doc_1', children: ['b1'] } }),
			'POST docx/v1/documents/doc_1/blocks/doc_1/descendant': record({ document_revision_id: 8, children: [] }),
			'DELETE docx/v1/documents/doc_1/blocks/doc_1/children/batch_delete': record({ document_revision_id: 9 }),
		});
		const token = '01234567-89ab-8cde-8f01-23456789abcd';
		await expect(client.docx.createDocument({ title: 'T', folderToken: 'fld_1' })).resolves.toMatchObject({
			document: { document_id: 'doc_new' },
		});
		await expect(client.docx.convertMarkdown({ markdown: '# T' })).resolves.toMatchObject({ blocks });
		await expect(client.docx.getBlock({ documentId: 'doc_1', blockId: 'doc_1', revisionId: 7 })).resolves.toMatchObject(
			{
				block: { children: ['b1'] },
			},
		);
		await expect(
			client.docx.createBlockDescendants({
				documentId: 'doc_1',
				blockId: 'doc_1',
				childrenId: ['tmp_1'],
				descendants: blocks,
				index: 1,
				revisionId: 7,
				clientToken: token,
			}),
		).resolves.toMatchObject({ document_revision_id: 8 });
		await expect(
			client.docx.deleteBlockChildren({
				documentId: 'doc_1',
				blockId: 'doc_1',
				startIndex: 0,
				endIndex: 1,
				revisionId: 8,
				clientToken: token,
			}),
		).resolves.toEqual({ document_revision_id: 9 });
		expect(seen).toEqual([
			['POST', '/open-apis/docx/v1/documents', {}, { title: 'T', folder_token: 'fld_1' }],
			['POST', '/open-apis/docx/v1/documents/blocks/convert', {}, { content_type: 'markdown', content: '# T' }],
			['GET', '/open-apis/docx/v1/documents/doc_1/blocks/doc_1', { document_revision_id: '7' }, undefined],
			[
				'POST',
				'/open-apis/docx/v1/documents/doc_1/blocks/doc_1/descendant',
				{ document_revision_id: '7', client_token: token },
				{ children_id: ['tmp_1'], descendants: blocks, index: 1 },
			],
			[
				'DELETE',
				'/open-apis/docx/v1/documents/doc_1/blocks/doc_1/children/batch_delete',
				{ document_revision_id: '8', client_token: token },
				{ start_index: 0, end_index: 1 },
			],
		]);
	});

	it.each([
		['POST docx/v1/documents', { document: {} }, 'create'],
		['POST docx/v1/documents/blocks/convert', { first_level_block_ids: ['a'], blocks: [{ block_id: 'a' }] }, 'convert'],
		['POST docx/v1/documents/doc_1/blocks/doc_1/descendant', { children: [] }, 'insert'],
		['DELETE docx/v1/documents/doc_1/blocks/doc_1/children/batch_delete', { document_revision_id: -1 }, 'delete'],
	] as const)('refuses a response without the fields later steps rely on (%s)', async (route, data, kind) => {
		const { client } = fixture({ [route]: () => ok(data) });
		const target = { documentId: 'doc_1', blockId: 'doc_1' };
		const call = {
			create: () => client.docx.createDocument({ title: 'T' }),
			convert: () => client.docx.convertMarkdown({ markdown: 'x' }),
			insert: () =>
				client.docx.createBlockDescendants({
					...target,
					childrenId: ['a'],
					descendants: [{ block_id: 'a', block_type: 2 }],
				}),
			delete: () => client.docx.deleteBlockChildren({ ...target, startIndex: 0, endIndex: 1 }),
		}[kind];
		await expect(call()).rejects.toThrow('response is invalid');
	});

	it('refuses unsafe document and block IDs before any request', async () => {
		const { client, fetch } = fixture({});
		await expect(
			client.docx.deleteBlockChildren({ documentId: '../x', blockId: 'doc_1', startIndex: 0, endIndex: 1 }),
		).rejects.toThrow();
		await expect(client.docx.getBlock({ documentId: 'doc_1', blockId: 'a%2Fb' })).rejects.toThrow();
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe('Feishu Docx images', () => {
	it('uploads the content of an image block as docx_image media routed to the document, then sets it on the block', async () => {
		const seen: unknown[] = [];
		const { client } = fixture({
			'POST drive/v1/medias/upload_all': (url, init) => {
				const form = init.body as FormData;
				seen.push([
					url.pathname,
					Object.fromEntries(
						[...(form.entries() as Iterable<[string, unknown]>)].map(([key, value]) => [
							key,
							value instanceof Blob ? `<${value.size} bytes>` : value,
						]),
					),
				]);
				return ok({ file_token: 'boxcnMedia1' });
			},
			'PATCH docx/v1/documents/doc_1/blocks/blk_img': (url, init) => {
				seen.push([url.pathname, Object.fromEntries(url.searchParams), JSON.parse(String(init.body))]);
				return ok({ block: { block_id: 'blk_img' }, document_revision_id: 9 });
			},
		});
		await expect(
			client.drive.uploadDocxImage({
				documentId: 'doc_1',
				blockId: 'blk_img',
				fileName: 'chart.png',
				file: new Uint8Array([1, 2, 3]),
			}),
		).resolves.toEqual({ file_token: 'boxcnMedia1' });
		await expect(
			client.docx.replaceImage({ documentId: 'doc_1', blockId: 'blk_img', token: 'boxcnMedia1', revisionId: -1 }),
		).resolves.toMatchObject({ document_revision_id: 9 });
		expect(seen).toEqual([
			[
				'/open-apis/drive/v1/medias/upload_all',
				{
					file_name: 'chart.png',
					parent_type: 'docx_image',
					parent_node: 'blk_img',
					size: '3',
					extra: '{"drive_route_token":"doc_1"}',
					file: '<3 bytes>',
				},
			],
			[
				'/open-apis/docx/v1/documents/doc_1/blocks/blk_img',
				{ document_revision_id: '-1' },
				{ replace_image: { token: 'boxcnMedia1' } },
			],
		]);
	});

	it('refuses an upload without a token in the answer, and a replace without a revision', async () => {
		const { client } = fixture({
			'POST drive/v1/medias/upload_all': () => ok({}),
			'PATCH docx/v1/documents/doc_1/blocks/blk_img': () => ok({ block: {} }),
		});
		await expect(
			client.drive.uploadDocxImage({
				documentId: 'doc_1',
				blockId: 'blk_img',
				fileName: 'a.png',
				file: new Uint8Array([1]),
			}),
		).rejects.toThrow('response is invalid');
		await expect(client.docx.replaceImage({ documentId: 'doc_1', blockId: 'blk_img', token: 'x' })).rejects.toThrow(
			'response is invalid',
		);
	});
});
