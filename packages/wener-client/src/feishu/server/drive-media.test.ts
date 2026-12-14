import { describe, expect, it } from 'vitest';
import { fixture, ok } from './client.fixture';
import { FEISHU_DRIVE_UPLOAD_BLOCK, FEISHU_DRIVE_UPLOAD_LIMIT } from './types';

const MIB = 1024 * 1024;

async function form(init: RequestInit) {
	const body = init.body as FormData;
	const entries: Record<string, unknown> = {};
	for (const [key, value] of body.entries() as Iterable<[string, unknown]>)
		entries[key] = value instanceof Blob ? [...new Uint8Array(await value.arrayBuffer())] : value;
	return entries;
}

describe('FeishuDriveApi media, import and export', () => {
	it('uploads media in one request with parent_node and extra only when given', async () => {
		const seen: unknown[] = [];
		const { client } = fixture({
			'POST drive/v1/medias/upload_all': async (_, init) => {
				seen.push(await form(init));
				return ok({ file_token: 'boxM1' });
			},
		});
		await expect(
			client.drive.uploadMedia({
				parentType: 'ccm_import_open',
				extra: '{"obj_type":"docx","file_extension":"md"}',
				fileName: 'a.md',
				file: new Uint8Array([1, 2]),
			}),
		).resolves.toEqual({ file_token: 'boxM1' });
		await client.drive.uploadMedia({
			parentType: 'docx_image',
			parentNode: 'doxA',
			fileName: 'a.png',
			file: new Uint8Array([3]),
		});
		// The Docx image upload keeps its form: parent_node is the block, extra routes to the document.
		await client.drive.uploadDocxImage({
			documentId: 'doxA',
			blockId: 'blkB',
			fileName: 'b.png',
			file: new Uint8Array([4]),
		});
		expect(seen).toEqual([
			{
				file_name: 'a.md',
				parent_type: 'ccm_import_open',
				size: '2',
				extra: '{"obj_type":"docx","file_extension":"md"}',
				file: [1, 2],
			},
			{ file_name: 'a.png', parent_type: 'docx_image', parent_node: 'doxA', size: '1', file: [3] },
			{
				file_name: 'b.png',
				parent_type: 'docx_image',
				parent_node: 'blkB',
				size: '1',
				extra: '{"drive_route_token":"doxA"}',
				file: [4],
			},
		]);
	});

	it('runs the multipart media upload with the same plan checks as files, sending parent_node always', async () => {
		const seen: unknown[] = [];
		const { client, fetch } = fixture({
			'POST drive/v1/medias/upload_prepare': (_, init) => {
				seen.push(JSON.parse(String(init.body)));
				return ok({ upload_id: 'up_1', block_size: FEISHU_DRIVE_UPLOAD_BLOCK, block_num: 6 });
			},
			'POST drive/v1/medias/upload_part': async (_, init) => {
				seen.push(await form(init));
				return ok({});
			},
			'POST drive/v1/medias/upload_finish': (_, init) => {
				seen.push(JSON.parse(String(init.body)));
				return ok({ file_token: 'boxM2' });
			},
		});
		await client.drive.prepareMediaUpload({
			parentType: 'ccm_import_open',
			extra: '{"obj_type":"sheet","file_extension":"xlsx"}',
			fileName: 'a.xlsx',
			size: 21 * MIB,
		});
		await client.drive.uploadMediaPart({ uploadId: 'up_1', seq: 5, file: new Uint8Array([1, 2, 3]) });
		await expect(client.drive.finishMediaUpload({ uploadId: 'up_1', blockNum: 6 })).resolves.toEqual({
			file_token: 'boxM2',
		});
		expect(seen).toEqual([
			{
				file_name: 'a.xlsx',
				parent_type: 'ccm_import_open',
				parent_node: '',
				size: 21 * MIB,
				extra: '{"obj_type":"sheet","file_extension":"xlsx"}',
			},
			{ upload_id: 'up_1', seq: '5', size: '3', file: [1, 2, 3] },
			{ upload_id: 'up_1', block_num: 6 },
		]);
		const bad = fixture({
			'POST drive/v1/medias/upload_prepare': () =>
				ok({ upload_id: 'up', block_size: FEISHU_DRIVE_UPLOAD_BLOCK, block_num: 1 }),
		});
		await expect(
			bad.client.drive.prepareMediaUpload({ parentType: 'docx_file', parentNode: 'd', fileName: 'a', size: 5 * MIB }),
		).rejects.toThrow('response is invalid');
		const before = fetch.mock.calls.length;
		await expect(
			client.drive.uploadMedia({
				parentType: 'docx_file',
				fileName: 'a',
				file: new Uint8Array(FEISHU_DRIVE_UPLOAD_LIMIT + 1),
			}),
		).rejects.toThrow('exceeds size limit');
		await expect(client.drive.prepareMediaUpload({ parentType: 'docx_file', fileName: 'a', size: 0 })).rejects.toThrow(
			'out of range',
		);
		expect(fetch.mock.calls.length).toBe(before);
	});

	it('creates and reads import and export tasks with the documented bodies, and downloads the export', async () => {
		const seen: unknown[] = [];
		const { client } = fixture({
			'POST drive/v1/import_tasks': (_, init) => {
				seen.push(JSON.parse(String(init.body)));
				return ok({ ticket: '7001' });
			},
			'GET drive/v1/import_tasks/7001': () => ok({ result: { ticket: '7001', job_status: 0, token: 'doxNew' } }),
			'POST drive/v1/export_tasks': (_, init) => {
				seen.push(JSON.parse(String(init.body)));
				return ok({ ticket: '7002' });
			},
			'GET drive/v1/export_tasks/7002': (url) => {
				seen.push(Object.fromEntries(url.searchParams));
				return ok({ result: { job_status: 0, file_token: 'boxE', file_size: 3 } });
			},
			'GET drive/v1/export_tasks/file/boxE/download': () =>
				new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'application/pdf' } }),
		});
		await expect(
			client.drive.createImportTask({ fileExtension: 'md', fileToken: 'boxM1', type: 'docx', fileName: 'Notes' }),
		).resolves.toEqual({ ticket: '7001' });
		await expect(client.drive.getImportTask({ ticket: '7001' })).resolves.toMatchObject({
			result: { token: 'doxNew' },
		});
		await expect(client.drive.createExportTask({ token: 'doxA', type: 'docx', fileExtension: 'pdf' })).resolves.toEqual(
			{
				ticket: '7002',
			},
		);
		await client.drive.getExportTask({ ticket: '7002', token: 'doxA' });
		const file = await client.drive.downloadExport({ fileToken: 'boxE', maxBytes: 10 });
		expect([...file.data]).toEqual([1, 2, 3]);
		expect(seen).toEqual([
			{
				file_extension: 'md',
				file_token: 'boxM1',
				type: 'docx',
				file_name: 'Notes',
				point: { mount_type: 1, mount_key: '' },
			},
			{ token: 'doxA', type: 'docx', file_extension: 'pdf' },
			{ token: 'doxA' },
		]);
		await expect(client.drive.getImportTask({ ticket: '../x' })).rejects.toThrow('ticket is invalid');
	});

	it('reads a wiki task with its task_type', async () => {
		const seen: unknown[] = [];
		const { client } = fixture({
			'GET wiki/v2/tasks/t_1': (url) => {
				seen.push(Object.fromEntries(url.searchParams));
				return ok({ task: { task_id: 't_1', move_result: [] } });
			},
		});
		await expect(client.wiki.getTask({ taskId: 't_1', taskType: 'move' })).resolves.toEqual({
			task: { task_id: 't_1', move_result: [] },
		});
		expect(seen).toEqual([{ task_type: 'move' }]);
	});
});
