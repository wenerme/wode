import { describe, expect, it } from 'vitest';
import { createFeishuServiceToolClient } from '../cli/client';
import { local, ok, remote } from '../provider.fixture';

describe('Feishu drive handlers (local service)', () => {
	it('transports Drive bytes over the wire to a bounded multipart upload', async () => {
		const bytes = new Uint8Array([0, 255, 14]);
		const data = { file_token: 'file_test', future: { version: 1 } };
		const f = remote(
			{
				'POST drive/v1/files/upload_all': async (url, init) => {
					expect(url.search).toBe('');
					const form = init.body as FormData;
					expect([...form.keys()].sort()).toEqual(['file', 'file_name', 'parent_node', 'parent_type', 'size']);
					expect(['file_name', 'parent_node', 'parent_type', 'size'].map((key) => form.get(key))).toEqual([
						'f.bin',
						'fld_test',
						'explorer',
						'3',
					]);
					const file = form.get('file') as File;
					expect(file.name).toBe('f.bin');
					expect(new Uint8Array(await file.arrayBuffer())).toEqual(bytes);
					return ok(data);
				},
			},
			false,
		);
		try {
			const client = await createFeishuServiceToolClient(f.runtime, 'im', { readOnly: false });
			const target = { folderToken: 'fld_test', fileName: 'f.bin' };
			await expect(client.uploadDriveFile({ ...target, file: bytes })).resolves.toEqual(data);
			await expect(f.call('uploadDriveFile', { ...target, fileBase64: 'AA==', byteLength: 3 })).rejects.toThrow();
			await client.close();
		} finally {
			await f.runtime.close();
		}
	});

	it('creates, copies, moves and deletes, and checks tasks, with the shapes the contract declares', async () => {
		const { feishu, fetch } = local(
			{
				'POST drive/v1/files/create_folder': () => ok({ token: 'fld_new', url: 'https://x.test/f' }),
				'POST drive/v1/files/doc_1/copy': () => ok({ file: { token: 'doc_2', type: 'docx' } }),
				'POST drive/v1/files/fld_1/move': () => ok({ task_id: 'task_1' }),
				'DELETE drive/v1/files/file_1': () => ok({}),
				'GET drive/v1/files/task_check': () => ok({ status: 'success', extra: 1 }),
			},
			false,
		);
		await expect(feishu.createDriveFolder({ parentToken: 'fld_root', name: 'Reports' })).resolves.toMatchObject({
			token: 'fld_new',
		});
		await expect(
			feishu.copyDriveFile({ fileToken: 'doc_1', type: 'docx', folderToken: 'fld_root', name: 'Copy' }),
		).resolves.toMatchObject({ file: { token: 'doc_2' } });
		await expect(
			feishu.moveDriveFile({ fileToken: 'fld_1', type: 'folder', folderToken: 'fld_root' }),
		).resolves.toEqual({
			task_id: 'task_1',
		});
		await expect(feishu.deleteDriveFile({ fileToken: 'file_1', type: 'file' })).resolves.toEqual({});
		await expect(feishu.getDriveTask({ taskId: 'task_1' })).resolves.toEqual({ status: 'success', extra: 1 });
		// Types outside the shortcut lists are refused before any request.
		const before = fetch.mock.calls.length;
		await expect(feishu.deleteDriveFile({ fileToken: 'x', type: 'wiki' } as never)).rejects.toThrow(
			'Invalid Feishu service input',
		);
		await expect(
			feishu.copyDriveFile({ fileToken: 'x', type: 'folder', folderToken: 'f', name: 'n' } as never),
		).rejects.toThrow();
		expect(fetch.mock.calls.length).toBe(before);
	});

	it('previews Drive writes from route templates with only the type shown', async () => {
		const { feishu, fetch } = local({}, true);
		await expect(feishu.deleteDriveFile({ fileToken: 'file_private', type: 'folder', dryRun: true })).resolves.toEqual({
			dryRun: true,
			requests: [
				{
					method: 'DELETE',
					path: '/open-apis/drive/v1/files/{file_token}',
					query: { type: 'folder', async: '<redacted>' },
				},
			],
		});
		await expect(
			feishu.moveDriveFile({ fileToken: 'f_private', type: 'docx', folderToken: 'fld_private', dryRun: true }),
		).resolves.toEqual({
			dryRun: true,
			requests: [
				{
					method: 'POST',
					path: '/open-apis/drive/v1/files/{file_token}/move',
					query: {},
					body: { type: 'docx', folder_token: '<redacted>' },
				},
			],
		});
		expect(fetch).not.toHaveBeenCalled();
	});
	it('transports media and export bytes over the wire, and reads import, export and wiki tasks', async () => {
		const f = remote(
			{
				'POST drive/v1/medias/upload_all': async (_, init) => {
					const form = init.body as FormData;
					expect([...form.keys()]).toEqual(['file_name', 'parent_type', 'parent_node', 'size', 'extra', 'file']);
					expect(new Uint8Array(await (form.get('file') as File).arrayBuffer())).toEqual(new Uint8Array([9, 8]));
					return ok({ file_token: 'boxM1' });
				},
				'POST drive/v1/medias/upload_part': () => ok({}),
				'POST drive/v1/import_tasks': () => ok({ ticket: '7001' }),
				'GET drive/v1/import_tasks/7001': () => ok({ result: { job_status: 2, extra: ['x'] } }),
				'POST drive/v1/export_tasks': () => ok({ ticket: '7002' }),
				'GET drive/v1/export_tasks/7002': () => ok({ result: { job_status: 0, file_token: 'boxE', file_size: '3' } }),
				'GET drive/v1/export_tasks/file/boxE/download': () => new Response(new Uint8Array([1, 2, 3])),
				'GET wiki/v2/tasks/t_1': () => ok({ task: { task_id: 't_1', move_result: [{ status: 0 }] } }),
			},
			false,
		);
		try {
			const client = await createFeishuServiceToolClient(f.runtime, 'im', { readOnly: false });
			await expect(
				client.uploadDriveMedia({
					parentType: 'docx_image',
					parentNode: 'doxA',
					extra: '{"drive_route_token":"doxA"}',
					fileName: 'a.png',
					file: new Uint8Array([9, 8]),
				}),
			).resolves.toEqual({ file_token: 'boxM1' });
			await expect(client.uploadDriveMediaPart({ uploadId: 'up', seq: 0, file: new Uint8Array([1]) })).resolves.toEqual(
				{},
			);
			await expect(
				client.createDriveImportTask({ fileToken: 'boxM1', fileExtension: 'md', type: 'docx' }),
			).resolves.toEqual({ ticket: '7001' });
			await expect(client.getDriveImportTask({ ticket: '7001' })).resolves.toEqual({
				result: { job_status: 2, extra: ['x'] },
			});
			await expect(
				client.createDriveExportTask({ token: 'doxA', type: 'docx', fileExtension: 'pdf' }),
			).resolves.toEqual({ ticket: '7002' });
			await expect(client.getDriveExportTask({ ticket: '7002', token: 'doxA' })).resolves.toMatchObject({
				result: { file_token: 'boxE' },
			});
			const file = await client.downloadDriveExport({ fileToken: 'boxE' });
			expect([...file.data]).toEqual([1, 2, 3]);
			await expect(client.getWikiTask({ taskId: 't_1' })).resolves.toMatchObject({ task: { task_id: 't_1' } });
			await client.close();
		} finally {
			await f.runtime.close();
		}
	});

	it('refuses media and task inputs outside the documented shapes before any request', async () => {
		const { feishu, fetch } = local({}, false);
		const file = new Uint8Array([1]);
		for (const input of [
			{ parentType: 'explorer', fileName: 'a', file },
			{ parentType: 'docx_file', fileName: 'a', extra: 'not json', file },
			{ parentType: 'docx_file', fileName: 'a', extra: '[1]', file },
			{ parentType: 'docx_file', parentNode: 'a b', fileName: 'a', file },
			{ parentType: 'docx_file', fileName: 'a/b', file },
		])
			await expect(feishu.uploadDriveMedia(input as never)).rejects.toThrow('Invalid Feishu service input');
		for (const input of [
			{ fileToken: 'boxM1', fileExtension: 'md', type: 'sheet' },
			{ fileToken: 'boxM1', fileExtension: 'exe', type: 'docx' },
		])
			await expect(feishu.createDriveImportTask(input as never)).rejects.toThrow('Invalid Feishu service input');
		for (const input of [
			{ token: 'doxA', type: 'docx', fileExtension: 'xlsx' },
			{ token: 'shtA', type: 'sheet', fileExtension: 'csv' },
			{ token: 'doxA', type: 'docx', fileExtension: 'pdf', subId: 's1' },
			{ token: 'basA', type: 'bitable', fileExtension: 'xlsx', onlySchema: true },
		])
			await expect(feishu.createDriveExportTask(input as never)).rejects.toThrow('Invalid Feishu service input');
		await expect(feishu.getWikiTask({ taskId: 't_1', taskType: 'copy' } as never)).rejects.toThrow(
			'Invalid Feishu service input',
		);
		expect(fetch).not.toHaveBeenCalled();
	});

	it('previews media uploads and import tasks showing only the declared enums', async () => {
		const { feishu, fetch } = local({}, true);
		await expect(
			feishu.prepareDriveMediaUpload({
				parentType: 'ccm_import_open',
				extra: '{"obj_type":"docx","file_extension":"md"}',
				fileName: 'private.md',
				size: 30 * 1024 * 1024,
				dryRun: true,
			}),
		).resolves.toEqual({
			dryRun: true,
			requests: [
				{
					method: 'POST',
					path: '/open-apis/drive/v1/medias/upload_prepare',
					query: {},
					body: {
						file_name: '<redacted>',
						parent_type: 'ccm_import_open',
						parent_node: '<redacted>',
						size: '<redacted>',
						extra: '<redacted>',
					},
				},
			],
		});
		await expect(
			feishu.createDriveImportTask({
				fileToken: 'boxPrivate',
				fileExtension: 'md',
				type: 'docx',
				fileName: 'Private',
				folderToken: 'fldPrivate',
				dryRun: true,
			}),
		).resolves.toEqual({
			dryRun: true,
			requests: [
				{
					method: 'POST',
					path: '/open-apis/drive/v1/import_tasks',
					query: {},
					body: {
						file_extension: 'md',
						file_token: '<redacted>',
						type: 'docx',
						file_name: '<redacted>',
						point: '<redacted>',
					},
				},
			],
		});
		expect(fetch).not.toHaveBeenCalled();
	});
});
