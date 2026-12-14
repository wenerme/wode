import { describe, expect, it } from 'vitest';
import { fixture, ok, type Route } from './client.fixture';

describe('FeishuDriveApi writes', () => {
	it('sends folder creation, copy, move and delete with the documented paths and bodies', async () => {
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
		const { client } = fixture({
			'POST drive/v1/files/create_folder': record({ token: 'fld_new', url: 'https://x.test/fld_new' }),
			'POST drive/v1/files/doc_1/copy': record({ file: { token: 'doc_2', type: 'docx' } }),
			'POST drive/v1/files/fld_1/move': record({ task_id: 'task_1' }),
			'DELETE drive/v1/files/file_1': record({}),
		});
		await expect(client.drive.createFolder({ parentToken: 'fld_root', name: 'Reports' })).resolves.toMatchObject({
			token: 'fld_new',
		});
		await expect(
			client.drive.copyFile({ fileToken: 'doc_1', type: 'docx', folderToken: 'fld_root', name: 'Copy' }),
		).resolves.toMatchObject({ file: { token: 'doc_2' } });
		await expect(
			client.drive.moveFile({ fileToken: 'fld_1', type: 'folder', folderToken: 'fld_root' }),
		).resolves.toEqual({
			task_id: 'task_1',
		});
		await expect(client.drive.deleteFile({ fileToken: 'file_1', type: 'file' })).resolves.toEqual({});
		expect(seen).toEqual([
			['POST', '/open-apis/drive/v1/files/create_folder', {}, { name: 'Reports', folder_token: 'fld_root' }],
			['POST', '/open-apis/drive/v1/files/doc_1/copy', {}, { name: 'Copy', type: 'docx', folder_token: 'fld_root' }],
			['POST', '/open-apis/drive/v1/files/fld_1/move', {}, { type: 'folder', folder_token: 'fld_root' }],
			['DELETE', '/open-apis/drive/v1/files/file_1', { type: 'file', async: 'true' }, undefined],
		]);
	});

	it('reads the task status at the top level or under result, and rejects responses without the documented field', async () => {
		const { client } = fixture({
			'GET drive/v1/files/task_check': (url) =>
				ok(url.searchParams.get('task_id') === 'nested' ? { result: { status: 'success' } } : { status: 'process' }),
			'POST drive/v1/files/create_folder': () => ok({}),
			'POST drive/v1/files/doc_1/copy': () => ok({ file: 'flat' }),
		});
		await expect(client.drive.checkTask({ taskId: 'flat' })).resolves.toEqual({ status: 'process' });
		await expect(client.drive.checkTask({ taskId: 'nested' })).resolves.toMatchObject({ status: 'success' });
		await expect(client.drive.createFolder({ parentToken: 'fld', name: 'x' })).rejects.toThrow('response is invalid');
		await expect(
			client.drive.copyFile({ fileToken: 'doc_1', type: 'docx', folderToken: 'fld', name: 'x' }),
		).rejects.toThrow('response is invalid');
		await expect(client.drive.checkTask({ taskId: ' ' })).rejects.toThrow('task_id is required');
	});

	it('refuses path IDs that would leave the route, before any request', async () => {
		const { client, fetch } = fixture({});
		for (const bad of ['..', 'a/b', '%2E%2E']) {
			await expect(client.drive.deleteFile({ fileToken: bad, type: 'file' })).rejects.toThrow('is invalid');
			await expect(client.drive.moveFile({ fileToken: bad, type: 'file', folderToken: 'fld' })).rejects.toThrow(
				'is invalid',
			);
		}
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe('FeishuDriveApi document media', () => {
	it('downloads media by token, bounded, through the media route', async () => {
		const { client } = fixture({
			'GET drive/v1/medias/imgTok/download': () =>
				new Response(new Uint8Array([1, 2]), { headers: { 'content-type': 'image/png' } }),
		});
		await expect(client.drive.downloadMedia({ fileToken: 'imgTok' })).resolves.toMatchObject({
			data: new Uint8Array([1, 2]),
			contentType: 'image/png',
		});
		await expect(client.drive.downloadMedia({ fileToken: 'imgTok', maxBytes: 1 })).rejects.toThrow('size limit');
		await expect(client.drive.downloadMedia({ fileToken: '../x' })).rejects.toThrow('file_token is invalid');
	});
});
