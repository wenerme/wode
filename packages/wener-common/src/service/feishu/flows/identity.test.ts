import { describe, expect, it } from 'vitest';
import { PROVIDER_USER, type ProviderRequest, providerService } from './flows.fixture';
import {
	feishuBaseColumns,
	feishuByteSource,
	feishuCollect,
	feishuDocxImages,
	feishuEachBaseRecord,
	feishuExportDriveFile,
	feishuImportDriveFile,
	feishuPages,
	feishuPullDocx,
	feishuPushDocx,
	feishuReadBaseRecords,
	feishuReadGrid,
	feishuRenderDocx,
	feishuSendMessage,
	feishuUploadDriveFile,
	feishuWaitTask,
	feishuWriteGrid,
	feishuWriteMarkdown,
} from './index';

/**
 * Every exported flow on an in-process provider (no runtime, no CLI) asked for `identity: 'user'`: each call after the
 * `whoami` that binds the caller must ask for the user too, or the provider's default identity answers and the bound
 * principal no longer matches. Each request must carry the user's token.
 */
const USER = { identity: 'user' } as const;
const DOC = 'doxcnFlowFlowFlowFlowAB';
const MIB = 1024 * 1024;

const asUser = (requests: readonly ProviderRequest[]) => {
	expect(requests.length).toBeGreaterThan(0);
	expect(new Set(requests.map((request) => request.auth))).toEqual(new Set([PROVIDER_USER]));
};
const text = (id: string, content: string) => ({
	block_id: id,
	block_type: 2,
	text: { elements: [{ text_run: { content } }] },
});
/** A document of one paragraph and one image, at `revision`, that a write appends to. */
function docRoutes(revision = 3) {
	const state = { revision, children: ['p1', 'img1'] };
	const blocks = () => [
		{ block_id: DOC, block_type: 1, children: [...state.children] },
		text('p1', 'Hello'),
		{ block_id: 'img1', block_type: 27, image: { token: 'boxcnImageImageImage' } },
	];
	return {
		[`GET docx/v1/documents/${DOC}`]: () => ({
			document: { document_id: DOC, revision_id: state.revision, title: 'Plan' },
		}),
		[`GET docx/v1/documents/${DOC}/blocks`]: () => ({ items: blocks(), has_more: false }),
		[`GET docx/v1/documents/${DOC}/blocks/${DOC}`]: () => ({ block: blocks()[0] }),
		'GET drive/v1/medias/boxcnImageImageImage/download': () =>
			new Response(new Uint8Array([1, 2]), { headers: { 'content-type': 'image/png' } }),
		'POST docx/v1/documents/blocks/convert': () => ({
			first_level_block_ids: ['tmp_0'],
			blocks: [{ ...text('tmp_0', 'New'), parent_id: '' }],
		}),
		[`POST docx/v1/documents/${DOC}/blocks/${DOC}/descendant`]: (request: ProviderRequest) => {
			const ids = (request.body as { children_id: string[] }).children_id;
			state.children.push(...ids.map((id) => `new_${id}`));
			return {
				document_revision_id: ++state.revision,
				block_id_relations: ids.map((id) => ({ temporary_block_id: id, block_id: `new_${id}` })),
			};
		},
		[`DELETE docx/v1/documents/${DOC}/blocks/${DOC}/children/batch_delete`]: (request: ProviderRequest) => {
			const { start_index: start, end_index: end } = request.body as { start_index: number; end_index: number };
			state.children.splice(start, end - start);
			return { document_revision_id: ++state.revision };
		},
	};
}

describe('Feishu flows as the user on an in-process provider', () => {
	it('pages, waits and sends as the user', async () => {
		const { service, requests } = providerService({
			'GET im/v1/chats': (request) =>
				request.query.page_token
					? { items: [{ chat_id: 'oc_2' }], has_more: false }
					: { items: [{ chat_id: 'oc_1' }], has_more: true, page_token: 'p2' },
			'GET drive/v1/files/task_check': () => ({ status: 'success' }),
			'POST im/v1/images': () => ({ image_key: 'img_v3_flow' }),
			'POST im/v1/messages': () => ({ message_id: 'om_1' }),
		});
		expect(await feishuCollect(service, { tool: 'listChat', input: {} }, USER)).toMatchObject({ pages: 2 });
		const pages: number[] = [];
		for await (const page of feishuPages(service, { tool: 'listChat', input: {} }, USER)) pages.push(page.page);
		expect(pages).toEqual([1, 2]);
		expect(await feishuWaitTask(service, { kind: 'drive', id: 'task_1', intervalMs: 100 }, USER)).toMatchObject({
			status: 'done',
		});
		expect(
			await feishuSendMessage(
				service,
				{ target: { chatId: 'oc_1' }, content: { image: { bytes: new Uint8Array([1]), name: 'a.png' } } },
				USER,
			),
		).toMatchObject({ uploaded: { imageKey: 'img_v3_flow' } });
		asUser(requests);
	});

	it('uploads a Drive file in one request and in parts as the user', async () => {
		const { service, requests } = providerService({
			'POST drive/v1/files/upload_all': () => ({ file_token: 'boxcnSmall' }),
			'POST drive/v1/files/upload_prepare': () => ({ upload_id: 'upFlow123456', block_size: 4 * MIB, block_num: 2 }),
			'POST drive/v1/files/upload_part': () => ({}),
			'POST drive/v1/files/upload_finish': () => ({ file_token: 'boxcnLarge' }),
		});
		const target = { folderToken: 'fldcnFlow', fileName: 'a.bin' };
		expect(
			await feishuUploadDriveFile(service, { ...target, source: feishuByteSource(new Uint8Array([1])) }, USER),
		).toMatchObject({ file_token: 'boxcnSmall' });
		expect(
			await feishuUploadDriveFile(
				service,
				{ ...target, source: feishuByteSource(new Uint8Array(5 * MIB)), multipart: true },
				USER,
			),
		).toMatchObject({ file_token: 'boxcnLarge', multipart: { blocks: 2 } });
		asUser(requests);
	});

	it('renders, pulls, writes and pushes a document as the user', async () => {
		const { service, requests } = providerService(docRoutes());
		const rendered = await feishuRenderDocx(service, { documentId: DOC }, USER);
		expect(rendered).toMatchObject({ revision: 3, images: [{ token: 'boxcnImageImageImage' }] });
		const images: string[] = [];
		for await (const image of feishuDocxImages(service, rendered.blocks, {
			label: 'docs images',
			option: 'images',
			binding: { context: { principal: 'cli_flow:ou_flow', identity: 'user' } },
			done: () => '',
		}))
			images.push(image.name);
		expect(images).toEqual(['boxcnImageImageImage.png']);
		expect(await feishuPullDocx(service, { ref: DOC }, USER)).toMatchObject({ documentId: DOC, revision: 3 });
		expect(await feishuWriteMarkdown(service, { target: { docx: DOC }, markdown: 'New' }, USER)).toMatchObject({
			documentId: DOC,
			revision: 4,
		});
		asUser(requests);
		const push = providerService(docRoutes());
		expect(
			await feishuPushDocx(
				push.service,
				{ documentId: DOC, baseRevision: 3, markdown: 'New', allow: { dropElements: true } },
				USER,
			),
		).toMatchObject({ documentId: DOC, revision: 5, replaced: 2 });
		asUser(push.requests);
	});

	it('reads and writes sheet grids and reads Base records as the user', async () => {
		const VALUES = 'sheets/v2/spreadsheets/shtcnFlow/values';
		const { service, requests } = providerService({
			'GET sheets/v3/spreadsheets/shtcnFlow/sheets/query': () => ({
				sheets: [{ sheet_id: 's1', title: 'Q3', grid_properties: { row_count: 1, column_count: 1 } }],
			}),
			[`GET ${VALUES}/s1!A1%3AA1`]: () => ({ valueRange: { range: 's1!A1:A1', values: [['a']] } }),
			'POST sheets/v2/spreadsheets/shtcnFlow/values_append': (request) => ({
				updates: { updatedRange: (request.body as { valueRange: { range: string } }).valueRange.range },
			}),
			'GET bitable/v1/apps/bascnFlow/tables/tblFlow/fields': () => ({
				items: [{ field_id: 'f1', field_name: 'Name', type: 1 }],
				has_more: false,
			}),
			'POST bitable/v1/apps/bascnFlow/tables/tblFlow/records/search': () => ({
				items: [{ record_id: 'r1' }],
				has_more: false,
			}),
		});
		expect(await feishuReadGrid(service, { spreadsheetToken: 'shtcnFlow' }, USER)).toMatchObject({
			sheets: [{ cells: [['a']] }],
		});
		expect(
			await feishuWriteGrid(service, { spreadsheetToken: 'shtcnFlow', sheets: [{ name: 'Q3', rows: [['b']] }] }, USER),
		).toMatchObject({ mode: 'append', sheets: [{ sheetId: 's1' }] });
		const table = { appToken: 'bascnFlow', tableId: 'tblFlow' };
		const ids: unknown[] = [];
		for await (const record of feishuEachBaseRecord(service, table, USER)) ids.push(record.record_id);
		expect(ids).toEqual(['r1']);
		expect(await feishuReadBaseRecords(service, table, USER)).toMatchObject({ pages: 1 });
		const binding = { context: { principal: 'cli_flow:ou_flow', identity: 'user' as const } };
		expect(await feishuBaseColumns(service, { ...table, label: 'base columns' }, binding, undefined)).toMatchObject({
			columns: [{ name: 'Name' }],
		});
		asUser(requests);
	});

	it('imports and exports a Drive file as the user', async () => {
		const { service, requests } = providerService({
			'POST drive/v1/medias/upload_all': () => ({ file_token: 'boxcnMedia' }),
			'POST drive/v1/import_tasks': () => ({ ticket: 'tk1' }),
			'GET drive/v1/import_tasks/tk1': () => ({ result: { job_status: 0, token: 'doxcnNew' } }),
			'POST drive/v1/export_tasks': () => ({ ticket: 'tk2' }),
			'GET drive/v1/export_tasks/tk2': () => ({ result: { job_status: 0, file_token: 'boxcnFile' } }),
			'GET drive/v1/export_tasks/file/boxcnFile/download': () =>
				new Response(new Uint8Array([9]), { headers: { 'content-type': 'application/pdf' } }),
		});
		expect(
			await feishuImportDriveFile(
				service,
				{ source: feishuByteSource(new Uint8Array([1])), fileName: 'a.md', type: 'docx', wait: { intervalMs: 100 } },
				USER,
			),
		).toMatchObject({ status: 'done', token: 'doxcnNew' });
		expect(
			await feishuExportDriveFile(
				service,
				{ token: DOC, type: 'docx', fileExtension: 'pdf', wait: { intervalMs: 100 } },
				USER,
			),
		).toMatchObject({ status: 'done', file: { fileToken: 'boxcnFile', byteLength: 1 } });
		asUser(requests);
	});
});
