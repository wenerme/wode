import { describe, expect, it } from 'vitest';
import { byteSource, runCommand, TENANT, USER } from './routes.fixture';

/** `drive media-upload` (`drive media upload`), `drive task --kind` and `drive export-download` over a fake fetch. */
const MIB = 1024 * 1024;
const routes = {
	'POST drive/v1/medias/upload_all': () => ({ file_token: 'boxM1' }),
	'GET drive/v1/files/task_check': () => ({ status: 'success' }),
	'GET drive/v1/import_tasks/7001': () => ({ result: { job_status: 0, token: 'doxNew', type: 'docx' } }),
	'GET drive/v1/export_tasks/7002': () => ({ result: { job_status: 0, file_token: 'boxE', file_size: 3 } }),
	'GET wiki/v2/tasks/t_1': () => ({ task: { task_id: 't_1', move_result: [] } }),
	'GET drive/v1/export_tasks/file/boxE/download': () =>
		new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'application/pdf' } }),
};

describe('Feishu drive media and tasks over HTTP', () => {
	it('uploads media up to 20 MiB through the ranged port, as bot and as user', async () => {
		for (const identity of ['tenant', 'user'] as const) {
			const file = byteSource(5);
			const { seen, result } = await runCommand(
				'drive',
				'media-upload',
				['./notes.md'],
				{ 'parent-type': 'ccm_import_open', extra: '{"obj_type":"docx","file_extension":"md"}', yes: true },
				routes,
				{ identity, context: { openBytes: file.openBytes } },
			);
			expect(result).toEqual({ file_token: 'boxM1' });
			expect(seen.map((entry) => [entry.method, entry.path, entry.auth])).toEqual([
				['POST', 'drive/v1/medias/upload_all', identity === 'user' ? USER : TENANT],
			]);
			expect(seen[0]!.form).toEqual({
				file_name: 'notes.md',
				parent_type: 'ccm_import_open',
				size: '5',
				extra: '{"obj_type":"docx","file_extension":"md"}',
				file: '<5 bytes>',
			});
			expect(file.close).toHaveBeenCalledTimes(1);
		}
	});

	it('previews on a read-only service from the file size only, showing just the parent type', async () => {
		const file = byteSource(7);
		const { result, fetch, getEnv, store } = await runCommand(
			'drive',
			'media-upload',
			['./private.png'],
			{ 'parent-type': 'docx_image', 'parent-node': 'doxPrivate', 'dry-run': true },
			{},
			{ readOnly: true, context: { openBytes: file.openBytes } },
		);
		expect(result).toEqual({
			dryRun: true,
			requests: [
				{
					method: 'POST',
					path: '/open-apis/drive/v1/medias/upload_all',
					query: {},
					body: {
						file_name: '<redacted>',
						parent_type: 'docx_image',
						parent_node: '<redacted>',
						size: '<redacted>',
						file: '<7 bytes>',
					},
				},
			],
		});
		expect(file.read).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
		expect(store.load).not.toHaveBeenCalled();
	});

	it('refuses before reading: no confirmation, a read-only service, a bad target, empty or more than 2 GiB', async () => {
		const rejects = async (options: Record<string, unknown>, size: number, message: string, readOnly = false) => {
			const file = byteSource(size);
			await expect(
				runCommand('drive', 'media-upload', ['./a.bin'], options as never, routes, {
					readOnly,
					context: { openBytes: file.openBytes },
				}),
			).rejects.toThrow(message);
			expect(file.read).not.toHaveBeenCalled();
			return file;
		};
		await rejects({ 'parent-type': 'docx_file' }, 5, '--yes');
		const gated = await rejects({ 'parent-type': 'docx_file', yes: true }, 5, 'read-only', true);
		expect(gated.openBytes).not.toHaveBeenCalled();
		await rejects({ 'parent-type': 'explorer', yes: true }, 5, '--parent-type');
		await rejects({ 'parent-type': 'docx_file', extra: '[1]', yes: true }, 5, '--extra must be a JSON object');
		await rejects({ 'parent-type': 'docx_file', yes: true }, 2 * 1024 * MIB + 1, 'exceeds 2 GiB');
		await rejects({ 'parent-type': 'docx_file', yes: true, 'dry-run': true }, 2 * 1024 * MIB + 1, 'exceeds 2 GiB');
		await rejects({ 'parent-type': 'docx_file', yes: true }, 0, 'must not be empty');
	});

	// Fourteen 4 MiB parts through FormData; under machine load this exceeds the 5 s default.
	it('uploads media above 20 MiB in parts as one caller, with `drive media upload` and its first name', {
		timeout: 30_000,
	}, async () => {
		const parts = {
			'POST drive/v1/medias/upload_prepare': () => ({ upload_id: 'upMedia1', block_size: 4 * MIB, block_num: 6 }),
			'POST drive/v1/medias/upload_part': () => ({}),
			'POST drive/v1/medias/upload_finish': () => ({ file_token: 'boxBig' }),
		};
		for (const [group, name] of [
			['drive media', 'upload'],
			['drive', 'media-upload'],
		] as const) {
			const file = byteSource(21 * MIB);
			const { seen, result } = await runCommand(
				group,
				name,
				['./big.docx'],
				{ 'parent-type': 'ccm_import_open', extra: '{"obj_type":"docx","file_extension":"docx"}', yes: true },
				parts,
				{ identity: 'user', context: { openBytes: file.openBytes } },
			);
			expect(result).toEqual({ file_token: 'boxBig', multipart: { size: 21 * MIB, blocks: 6 } });
			expect(seen.map((entry) => [entry.path, entry.auth])).toEqual([
				['drive/v1/medias/upload_prepare', USER],
				...Array.from({ length: 6 }, () => ['drive/v1/medias/upload_part', USER]),
				['drive/v1/medias/upload_finish', USER],
			]);
			expect(seen[0]!.body).toEqual({
				file_name: 'big.docx',
				parent_type: 'ccm_import_open',
				parent_node: '',
				size: 21 * MIB,
				extra: '{"obj_type":"docx","file_extension":"docx"}',
			});
		}
	});

	it('reads each task kind from its own route, the move/delete check staying the default', async () => {
		const cases = [
			[{}, ['GET', 'drive/v1/files/task_check', { task_id: 'task_1' }], ['task_1']],
			[{ kind: 'import' }, ['GET', 'drive/v1/import_tasks/7001', {}], ['7001']],
			[{ kind: 'export', token: 'doxA' }, ['GET', 'drive/v1/export_tasks/7002', { token: 'doxA' }], ['7002']],
			[{ kind: 'wiki' }, ['GET', 'wiki/v2/tasks/t_1', { task_type: 'move' }], ['t_1']],
			[
				{ kind: 'wiki', 'task-type': 'delete_node' },
				['GET', 'wiki/v2/tasks/t_1', { task_type: 'delete_node' }],
				['t_1'],
			],
		] as const;
		for (const [options, expected, args] of cases) {
			const { seen } = await runCommand('drive', 'task', [...args], options, routes, { identity: 'user' });
			expect(seen.map((entry) => [entry.method, entry.path, entry.query])).toEqual([expected]);
		}
		for (const [options, message] of [
			[{ kind: 'export' }, '--token is required'],
			[{ kind: 'import', token: 'doxA' }, '--token applies to --kind export only'],
			[{ 'task-type': 'move' }, '--task-type applies to --kind wiki only'],
			[{ kind: 'wiki', 'task-type': 'copy' }, '--task-type'],
			[{ kind: 'other' }, '--kind'],
		] as const)
			await expect(runCommand('drive', 'task', ['7001'], options as never, routes)).rejects.toThrow(message);
	});

	it('downloads an export file as Base64 with --json, or to --out', async () => {
		const { result } = await runCommand('drive', 'export-download', ['boxE'], { json: true }, routes);
		expect(result).toEqual({
			fileToken: 'boxE',
			byteLength: 3,
			contentType: 'application/pdf',
			filename: undefined,
			contentBase64: 'AQID',
		});
		const writeBytes = async (_path: string, data: Uint8Array) => {
			written.push([...data]);
		};
		const written: number[][] = [];
		const out = await runCommand('drive', 'export-download', ['boxE'], { out: './a.pdf' }, routes, {
			context: { writeBytes },
		});
		expect(out.result).toMatchObject({ path: './a.pdf', byteLength: 3 });
		expect(written).toEqual([[1, 2, 3]]);
	});
});
