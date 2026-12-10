import { describe, expect, it } from 'vitest';
import { FeishuServiceError, FeishuServiceErrorCodes } from '../errors';
import { fixtureService, rejected } from './flows.fixture';
import {
	FeishuFlowError,
	feishuByteSource,
	feishuEachBaseRecord,
	feishuExportDriveFile,
	feishuImportDriveFile,
	feishuReadGrid,
	feishuScopeRemedy,
	feishuWaitTask,
	feishuWriteGrid,
} from './index';

const sheet = (sheetId: string, title: string, rows = 2, columns = 2) => ({
	sheet_id: sheetId,
	title,
	grid_properties: { row_count: rows, column_count: columns },
});

describe('Feishu sheets, Base and Drive transfer flows without the CLI', () => {
	it('reads sheets as grids as one caller, and refuses a selection that is not there', async () => {
		const { service, calls } = fixtureService({
			listSheets: () => ({ sheets: [sheet('s1', 'Q3'), sheet('s2', 'Q4')] }),
			readSpreadsheetValues: (input) => ({
				valueRange: {
					range: `${String(input.range).split('!')[0]}!A1:B2`,
					values: [
						['a', 1],
						[true, null],
					],
				},
			}),
		});
		const read = await feishuReadGrid(service, { spreadsheetToken: 'shtcnAbc', sheets: ['Q4'] });
		expect(read).toMatchObject({
			skipped: 0,
			reads: 1,
			sheets: [{ sheetId: 's2', title: 'Q4', cells: [['a', 1], [true]] }],
		});
		expect(new Set(calls.filter((call) => call.tool !== 'whoami').map((call) => call.principal))).toEqual(
			new Set(['cli_app:ou_owner']),
		);
		await expect(feishuReadGrid(service, { spreadsheetToken: 'shtcnAbc', sheets: ['Q5'] })).rejects.toThrow(
			'sheet 1 is not a sheet of the spreadsheet',
		);
	});

	it('writes grids by title, adding a missing sheet, and reports the steps done when a batch fails', async () => {
		let appends = 0;
		const { service } = fixtureService({
			listSheets: () => ({ sheets: [sheet('s1', 'Q3')] }),
			addSheet: () => ({ replies: [{ addSheet: { properties: { sheetId: 's9' } } }] }),
			appendSpreadsheetValues: () => {
				if (++appends === 2) throw rejected();
				return {};
			},
		});
		const failure = (await feishuWriteGrid(service, {
			spreadsheetToken: 'shtcnAbc',
			sheets: [
				{ name: 'Q3', rows: [['a']] },
				{ name: 'New', rows: [['b']] },
			],
		}).catch((e: unknown) => e)) as FeishuFlowError;
		expect(failure).toBeInstanceOf(FeishuFlowError);
		expect(failure.report.status).toBe('partial');
		expect(failure.report.steps.map((step) => [step.label, step.outcome])).toEqual([
			['sheet 1: rows 1..1', 'done'],
			['sheet 2: add', 'done'],
			['sheet 2: rows 1..1', 'rejected'],
		]);
		expect(failure.report.reason).toBe('completed 2 of 3 steps (through sheet 2: add); rerunning will append again');
	});

	it('streams Base records page by page and refuses more than the bound', async () => {
		const pages: Record<string, { items: unknown[]; next?: string }> = {
			'': { items: [{ record_id: 'r1' }, { record_id: 'r2' }], next: 'p2' },
			p2: { items: [{ record_id: 'r3' }] },
		};
		const { service } = fixtureService({
			searchBaseRecords: (input) => {
				const page = pages[String(input.pageToken ?? '')]!;
				return { items: page.items, hasMore: page.next !== undefined, ...(page.next ? { pageToken: page.next } : {}) };
			},
		});
		const input = { appToken: 'bascnAbc', tableId: 'tblAbc' };
		const ids: unknown[] = [];
		for await (const record of feishuEachBaseRecord(service, input)) ids.push(record.record_id);
		expect(ids).toEqual(['r1', 'r2', 'r3']);
		const bounded: unknown[] = [];
		await expect(
			(async () => {
				for await (const record of feishuEachBaseRecord(service, input, { maxRecords: 2 }))
					bounded.push(record.record_id);
			})(),
		).rejects.toThrow('The table has more than 2 matching records');
		expect(bounded).toEqual(['r1', 'r2']);
	});

	it('imports a file through the import mount point and waits for the new document', async () => {
		const { service, calls } = fixtureService({
			uploadDriveMedia: () => ({ file_token: 'boxcnMedia' }),
			createDriveImportTask: () => ({ ticket: 'tk1' }),
			getDriveImportTask: () => ({ result: { job_status: 0, token: 'doxcnNew', url: 'https://x/docx/doxcnNew' } }),
		});
		const result = await feishuImportDriveFile(service, {
			source: feishuByteSource(new TextEncoder().encode('# Hi')),
			fileName: 'notes.md',
			type: 'docx',
			wait: { intervalMs: 100 },
		});
		expect(result).toMatchObject({ status: 'done', fileToken: 'boxcnMedia', ticket: 'tk1', token: 'doxcnNew' });
		expect(calls.find((call) => call.tool === 'uploadDriveMedia')?.input).toMatchObject({
			parentType: 'ccm_import_open',
			extra: '{"obj_type":"docx","file_extension":"md"}',
		});
		expect(new Set(calls.filter((call) => call.tool !== 'whoami').map((call) => call.principal))).toEqual(
			new Set(['cli_app:ou_owner']),
		);
		expect(calls.filter((call) => call.tool === 'whoami')).toHaveLength(1);
		// The upload went through and the task did not: the report names the media token to import later.
		const stopped = fixtureService({
			uploadDriveMedia: () => ({ file_token: 'boxcnMedia' }),
			createDriveImportTask: () => {
				throw rejected();
			},
		});
		const failure = (await feishuImportDriveFile(stopped.service, {
			source: feishuByteSource(new Uint8Array([1])),
			fileName: 'notes.md',
			type: 'docx',
		}).catch((e: unknown) => e)) as FeishuFlowError;
		expect(failure.report).toMatchObject({
			status: 'partial',
			steps: [{ outcome: 'done', produced: { file_token: 'boxcnMedia' } }, { outcome: 'rejected' }],
		});
		// A preview sends both writes as previews and reads nothing of the source.
		const preview = fixtureService({});
		const unread = { size: 10, read: () => Promise.reject(new Error('must not read')) };
		expect(
			await feishuImportDriveFile(
				preview.service,
				{ source: unread, fileName: 'a.csv', type: 'sheet' },
				{ dryRun: true },
			),
		).toMatchObject({ dryRun: true, requests: [{ tool: 'uploadDriveMedia' }, { tool: 'createDriveImportTask' }] });
	});

	it('exports a document and downloads its bytes, or answers unknown with the ticket when the wait runs out', async () => {
		let checks = 0;
		const handlers = {
			createDriveExportTask: () => ({ ticket: 'tk2' }),
			getDriveExportTask: () => ({
				result: checks++ ? { job_status: 0, file_token: 'boxcnFile', file_name: 'a.pdf' } : { job_status: 1 },
			}),
			downloadDriveExport: () => ({ data: new Uint8Array([7, 8]), contentType: 'application/pdf' }),
		};
		const done = fixtureService(handlers);
		const result = (await feishuExportDriveFile(done.service, {
			token: 'doxcnAbc',
			type: 'docx',
			fileExtension: 'pdf',
			wait: { intervalMs: 100 },
		})) as { status: string; file?: unknown; data?: AsyncIterable<Uint8Array> };
		expect(result).toMatchObject({
			status: 'done',
			file: { fileToken: 'boxcnFile', fileName: 'a.pdf', byteLength: 2 },
		});
		const chunks: number[] = [];
		for await (const chunk of result.data!) chunks.push(...chunk);
		expect(chunks).toEqual([7, 8]);
		expect(done.calls.find((call) => call.tool === 'getDriveExportTask')?.input).toEqual({
			ticket: 'tk2',
			token: 'doxcnAbc',
		});
		checks = 0;
		const pending = fixtureService({ ...handlers, getDriveExportTask: () => ({ result: { job_status: 2 } }) });
		expect(
			await feishuExportDriveFile(pending.service, {
				token: 'doxcnAbc',
				type: 'docx',
				fileExtension: 'pdf',
				wait: { attempts: 2, intervalMs: 100 },
			}),
		).toMatchObject({ status: 'unknown', ticket: 'tk2', id: 'tk2', checks: 2 });
		const wiki = fixtureService({ getWikiTask: () => ({ task: { move_result: [{ status: -1 }] } }) });
		expect(await feishuWaitTask(wiki.service, { kind: 'wiki', id: '7abc', intervalMs: 100 })).toMatchObject({
			status: 'failed',
		});
	});

	it('refuses a wait that would never end or poll in a tight loop, before anything is sent', async () => {
		const { service, calls } = fixtureService({ getDriveTask: () => ({ status: 'process' }) });
		for (const wait of [
			{ attempts: Number.POSITIVE_INFINITY },
			{ attempts: 0 },
			{ intervalMs: 0 },
			{ intervalMs: 1.5 },
		])
			await expect(feishuWaitTask(service, { kind: 'drive', id: 'task_1', ...wait })).rejects.toThrow(/^Wait /u);
		await expect(
			feishuWaitTask(service, { kind: 'drive', id: 'task_1', intervalMs: 500, maxIntervalMs: 200 }),
		).rejects.toThrow('Wait maxIntervalMs must not be below intervalMs');
		await expect(
			feishuExportDriveFile(service, { token: 'doxcnAbc', type: 'docx', fileExtension: 'pdf', wait: { attempts: 0 } }),
		).rejects.toThrow('Wait attempts must be an integer from 1 to 1000');
		expect(calls).toEqual([]);
	});

	it('reports an export task created with an unusable ticket as unknown, not as unsent', async () => {
		const { service } = fixtureService({ createDriveExportTask: () => ({ ticket: 'bad ticket' }) });
		const failure = (await feishuExportDriveFile(service, {
			token: 'doxcnAbc',
			type: 'docx',
			fileExtension: 'pdf',
		}).catch((e: unknown) => e)) as FeishuFlowError;
		expect(failure).toBeInstanceOf(FeishuFlowError);
		expect(failure.dispatched).toBeUndefined();
		expect(failure.report).toEqual({
			status: 'unknown',
			steps: [
				{ tool: 'createDriveExportTask', outcome: 'unknown' },
				{ tool: 'getDriveExportTask', outcome: 'not-sent' },
				{ tool: 'downloadDriveExport', outcome: 'not-sent' },
			],
			detail: { token: 'doxcnAbc', type: 'docx', fileExtension: 'pdf' },
		});
	});

	it('names the remedy for a missing scope', async () => {
		const error = new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'denied', {
			platformCode: 99991679,
			scopes: ['docx:document'],
			scopeSource: 'upstream',
		});
		expect(await feishuScopeRemedy(error)).toEqual({
			kind: 'user',
			code: 99991679,
			scopes: ['docx:document'],
			source: 'upstream',
			loginScope: 'docx:document',
		});
		expect(await feishuScopeRemedy(new Error('other'))).toBeUndefined();
	});
});
