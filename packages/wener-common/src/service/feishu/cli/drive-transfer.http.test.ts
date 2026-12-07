import { describe, expect, it, vi } from 'vitest';
import { CliUsageError } from '../../../cli/CliCommand';
import { byteSource, cliContext, command, runCommand, TENANT, USER } from './routes.fixture';

/** `drive export` and `drive import` over a fake fetch: the flow's requests, the local file, waiting and refusals. */
const MIB = 1024 * 1024;
const DOC = 'doxcnExportExport1';

/** Run with a fake clock that skips every poll backoff (the HTTP fixtures answer at once). */
async function fast<T>(run: () => Promise<T>): Promise<T> {
	vi.useFakeTimers();
	try {
		let settled = false;
		const pending = run().finally(() => {
			settled = true;
		});
		pending.catch(() => undefined);
		for (let step = 0; step < 2000 && !settled; step++) await vi.advanceTimersByTimeAsync(500);
		return await pending;
	} finally {
		vi.useRealTimers();
	}
}
const exportRoutes = (status = 0) => ({
	'POST drive/v1/export_tasks': () => ({ ticket: 'tk1' }),
	'GET drive/v1/export_tasks/tk1': () => ({
		result: status ? { job_status: status } : { job_status: 0, file_token: 'boxE', file_name: 'plan', file_size: 3 },
	}),
	'GET drive/v1/export_tasks/file/boxE/download': () =>
		new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'application/pdf' } }),
});

describe('Feishu drive export', () => {
	it('creates the task, waits, downloads and writes one new file, as bot and as user', async () => {
		await fast(async () => {
			for (const identity of ['tenant', 'user'] as const) {
				const writeBytes = vi.fn(
					async (_path: string, _data: Uint8Array, _options?: { existing?: string }) => undefined,
				);
				const { seen, result } = await runCommand(
					'drive',
					'export',
					[`https://acme.feishu.cn/docx/${DOC}`],
					{ extension: 'pdf', out: 'plan.pdf' },
					exportRoutes(),
					{ identity, context: { writeBytes } },
				);
				expect(result).toEqual({
					path: 'plan.pdf',
					ticket: 'tk1',
					fileToken: 'boxE',
					fileName: 'plan',
					contentType: 'application/pdf',
					bytes: 3,
					checks: 1,
				});
				expect(seen.map((entry) => [entry.method, entry.path, entry.query, entry.body])).toEqual([
					['POST', 'drive/v1/export_tasks', {}, { token: DOC, type: 'docx', file_extension: 'pdf' }],
					['GET', 'drive/v1/export_tasks/tk1', { token: DOC }, undefined],
					['GET', 'drive/v1/export_tasks/file/boxE/download', {}, undefined],
				]);
				expect(new Set(seen.map((entry) => entry.auth))).toEqual(new Set([identity === 'user' ? USER : TENANT]));
				expect(
					writeBytes.mock.calls.map(([path, data, options]) => [
						path,
						[...(data as Uint8Array)],
						(options as { existing: string }).existing,
					]),
				).toEqual([['plan.pdf', [1, 2, 3], 'refuse']]);
			}
		});
	});

	it('takes a sheet link with its sheet as the CSV sub-id, and replaces --out with --overwrite', async () => {
		await fast(async () => {
			const writeBytes = vi.fn(async (_path: string, _data: Uint8Array, _options?: { existing?: string }) => undefined);
			const { seen } = await runCommand(
				'drive',
				'export',
				['https://acme.feishu.cn/sheets/shtcnSheetSheet1?sheet=0b1c2d'],
				{ extension: 'csv', out: 'q3.csv', overwrite: true },
				exportRoutes(),
				{ context: { writeBytes } },
			);
			expect(seen[0]!.body).toEqual({
				token: 'shtcnSheetSheet1',
				type: 'sheet',
				file_extension: 'csv',
				sub_id: '0b1c2d',
			});
			expect((writeBytes.mock.calls[0]![2] as { existing: string }).existing).toBe('replace');
		});
	});

	// Thirty status reads through the runtime; the fake clock skips the backoff, the budget covers a loaded machine.
	it('writes nothing when the task does not finish, and names the commands to check and download later', {
		timeout: 30_000,
	}, async () => {
		await fast(async () => {
			const writeBytes = vi.fn(async (_path: string, _data: Uint8Array, _options?: { existing?: string }) => undefined);
			await expect(
				runCommand('drive', 'export', [DOC], { type: 'docx', extension: 'pdf', out: 'a.pdf' }, exportRoutes(2), {
					context: { writeBytes },
				}),
			).rejects.toThrow(
				`Feishu drive export task tk1 did not finish in time; nothing was written. Check it first with: woctl feishu drive task tk1 --kind export --token ${DOC}; once done, download its file_token with woctl feishu drive export-download <file_token> --out <file>`,
			);
			expect(writeBytes).not.toHaveBeenCalled();
		});
	});

	it('names the export-download command when the finished file cannot be downloaded, writing nothing', async () => {
		await fast(async () => {
			const writeBytes = vi.fn(async () => undefined);
			await expect(
				runCommand(
					'drive',
					'export',
					[DOC],
					{ type: 'docx', extension: 'pdf', out: 'a.pdf' },
					{
						...exportRoutes(),
						'GET drive/v1/export_tasks/file/boxE/download': () =>
							Response.json({ code: 1069914, msg: 'upstream text' }, { status: 404 }),
					},
					{ context: { writeBytes } },
				),
			).rejects.toThrow(
				/^Feishu drive export task tk1 finished but its file boxE could not be downloaded: .+; download it with: woctl feishu drive export-download boxE --out a\.pdf$/u,
			);
			expect(writeBytes).not.toHaveBeenCalled();
		});
	});

	it('reports a refused write with its remedy', async () => {
		await fast(async () => {
			const writeBytes = vi.fn(async () => {
				throw new CliUsageError('Output file already exists');
			});
			await expect(
				runCommand('drive', 'export', [DOC], { type: 'docx', extension: 'pdf', out: 'a.pdf' }, exportRoutes(), {
					context: { writeBytes },
				}),
			).rejects.toThrow('Cannot write --out: Output file already exists; pass --overwrite to replace it');
		});
	});

	it.each([
		[[DOC], { extension: 'pdf', out: 'a.pdf' }, '--type is required for a document token'],
		[[DOC], { type: 'docx', out: 'a.pdf' }, '--extension is required'],
		[[DOC], { type: 'docx', extension: 'md', out: 'a.md' }, 'woctl feishu docs export <document>'],
		[[DOC], { type: 'docx', extension: 'xlsx', out: 'a.xlsx' }, 'docx cannot be exported as it'],
		[[DOC], { type: 'docx', extension: 'pdf' }, '--out is required'],
		[
			['shtcnSheetSheet1'],
			{ type: 'sheet', extension: 'csv', out: 'a.csv' },
			'subId is required for, and only used by, CSV',
		],
		[
			[`https://acme.feishu.cn/docx/${DOC}`],
			{ type: 'sheet', extension: 'pdf', out: 'a.pdf' },
			'--type sheet does not match',
		],
		[[DOC], { type: 'docx', extension: 'pdf', out: 'a.pdf', 'dry-run': true }, '--dry-run does not apply'],
	] as const)('refuses %j %j before any request', async (args, options, message) => {
		const writeBytes = vi.fn();
		await expect(
			Promise.resolve().then(() =>
				command('drive', 'export').prepare(cliContext([...args], options as never, { writeBytes })),
			),
		).rejects.toThrow(message);
		expect(writeBytes).not.toHaveBeenCalled();
	});
});

const importRoutes = {
	'POST drive/v1/medias/upload_all': () => ({ file_token: 'boxMedia' }),
	'POST drive/v1/import_tasks': () => ({ ticket: 'tk9' }),
	'GET drive/v1/import_tasks/tk9': () => ({ result: { job_status: 0, token: 'doxNew', url: 'https://x/docx/doxNew' } }),
};

describe('Feishu drive import', () => {
	it('uploads to the import mount point and creates the task, returning the ticket and a command to check it', async () => {
		const file = byteSource(5);
		const { seen, result } = await runCommand(
			'drive',
			'import',
			['./notes.md'],
			{ type: 'docx', folder: 'fldcnFolderFolder1', name: 'Notes', yes: true },
			importRoutes,
			{ identity: 'user', context: { openBytes: file.openBytes } },
		);
		expect(result).toEqual({
			status: 'started',
			id: 'tk9',
			checks: 0,
			fileToken: 'boxMedia',
			ticket: 'tk9',
			next: 'woctl feishu drive task tk9 --kind import --as user',
		});
		expect(seen.map((entry) => [entry.path, entry.form ?? entry.body, entry.auth])).toEqual([
			[
				'drive/v1/medias/upload_all',
				{
					file_name: 'notes.md',
					parent_type: 'ccm_import_open',
					size: '5',
					extra: '{"obj_type":"docx","file_extension":"md"}',
					file: '<5 bytes>',
				},
				USER,
			],
			[
				'drive/v1/import_tasks',
				{
					file_extension: 'md',
					file_token: 'boxMedia',
					type: 'docx',
					file_name: 'Notes',
					point: { mount_type: 1, mount_key: 'fldcnFolderFolder1' },
				},
				USER,
			],
		]);
		expect(file.close).toHaveBeenCalled();
	});

	it('waits for the new document with --wait', async () => {
		await fast(async () => {
			const { result, seen } = await runCommand(
				'drive',
				'import',
				['./q3.csv'],
				{ type: 'sheet', yes: true, wait: true },
				importRoutes,
				{ context: { openBytes: byteSource(5).openBytes } },
			);
			expect(result).toMatchObject({ status: 'done', token: 'doxNew', url: 'https://x/docx/doxNew', ticket: 'tk9' });
			expect(seen.map((entry) => entry.path)).toEqual([
				'drive/v1/medias/upload_all',
				'drive/v1/import_tasks',
				'drive/v1/import_tasks/tk9',
			]);
		});
	});

	// Six 4 MiB parts through the wire projection; the budget covers a loaded machine.
	it('uploads a source above 20 MiB in media parts before the task', { timeout: 30_000 }, async () => {
		const { seen } = await runCommand(
			'drive',
			'import',
			['./big.docx'],
			{ type: 'docx', yes: true },
			{
				'POST drive/v1/medias/upload_prepare': () => ({ upload_id: 'upImp123', block_size: 4 * MIB, block_num: 6 }),
				'POST drive/v1/medias/upload_part': () => ({}),
				'POST drive/v1/medias/upload_finish': () => ({ file_token: 'boxMedia' }),
				'POST drive/v1/import_tasks': () => ({ ticket: 'tk9' }),
			},
			{ context: { openBytes: byteSource(21 * MIB).openBytes } },
		);
		expect(seen.map((entry) => entry.path).filter((path) => !path.endsWith('upload_part'))).toEqual([
			'drive/v1/medias/upload_prepare',
			'drive/v1/medias/upload_finish',
			'drive/v1/import_tasks',
		]);
		expect(seen[0]!.body).toMatchObject({ parent_type: 'ccm_import_open', parent_node: '', size: 21 * MIB });
	});

	it('previews on a read-only service from the size alone, with no request or credential', async () => {
		const file = byteSource(7);
		const { result, fetch, getEnv } = await runCommand(
			'drive',
			'import',
			['./private.md'],
			{ type: 'docx', name: 'private-name', 'dry-run': true },
			{},
			{ readOnly: true, context: { openBytes: file.openBytes } },
		);
		expect(result).toMatchObject({
			dryRun: true,
			requests: [
				{ path: '/open-apis/drive/v1/medias/upload_all', body: { parent_type: 'ccm_import_open', file: '<7 bytes>' } },
				{ path: '/open-apis/drive/v1/import_tasks', body: { type: 'docx' }, uses: ['file_token from step 1'] },
			],
		});
		expect(JSON.stringify(result)).not.toMatch(/private/u);
		expect(file.read).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
	});

	it.each([
		[{ type: 'docx' }, 5, 'requires --yes', true],
		[{ type: 'docx', yes: true }, 5, 'read-only', true],
		[{ yes: true }, 5, '--type is required', true],
		[{ type: 'sheet', yes: true }, 5, 'This file extension cannot be imported as that type', true],
		[{ type: 'docx', 'dry-run': true, wait: true }, 5, '--wait does not apply to a preview', true],
		[{ type: 'docx', yes: true }, 21 * MIB, 'A .md import into docx takes at most 20 MiB', false],
		[{ type: 'docx', yes: true }, 0, 'must not be empty', false],
	] as const)('refuses %j (%d bytes) before reading', async (options, size, message, unopened) => {
		const file = byteSource(size);
		const ctx = cliContext(['./notes.md'], options as never, {
			openBytes: file.openBytes,
			...(message === 'read-only' ? { readOnly: true } : {}),
		});
		await expect(Promise.resolve().then(() => command('drive', 'import').prepare(ctx))).rejects.toThrow(message);
		expect(file.read).not.toHaveBeenCalled();
		if (unopened) expect(file.openBytes).not.toHaveBeenCalled();
	});
});
