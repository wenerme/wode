import { describe, expect, it } from 'vitest';
import { fixtureService, PROVIDER_USER, type ProviderRequest, providerService, rejected } from './flows.fixture';
import {
	FeishuFlowError,
	feishuByteSource,
	feishuExportDriveFile,
	feishuFileExtension,
	feishuImportDriveFile,
	feishuPatchDriveText,
	feishuRenameDriveFile,
	feishuUploadDriveFile,
	feishuUploadDriveMedia,
} from './index';

/** Drive flows of P0-3: replacing and wiki uploads, media in parts, imports in parts, renames and text patches. */
const MIB = 1024 * 1024;
const OWNER = 'cli_app:ou_owner';
const tools = (calls: { tool: string }[]) => calls.map((call) => call.tool);
const bound = (calls: { tool: string; principal?: string }[]) =>
	new Set(calls.filter((call) => call.tool !== 'whoami').map((call) => call.principal));
const text = (value: string) => new TextEncoder().encode(value);
const VERSIONS = (version: string) => () => ({ items: [{ version }] });

describe('Feishu Drive replacing, wiki and media uploads', () => {
	it('replaces a file keeping its name (read first, as the same caller), or under a given name without reading', async () => {
		const { service, calls } = fixtureService({
			batchGetDriveMetadata: () => ({ metas: [{ title: 'notes.md' }] }),
			replaceDriveFile: (input) => ({ file_token: input.fileToken, version: '9' }),
		});
		expect(
			await feishuUploadDriveFile(service, { fileToken: 'boxcnOld', source: feishuByteSource(text('# v2')) }),
		).toEqual({ file_token: 'boxcnOld', version: '9' });
		expect(tools(calls)).toEqual(['whoami', 'batchGetDriveMetadata', 'replaceDriveFile']);
		expect(calls[2]!.input).toMatchObject({ fileToken: 'boxcnOld', fileName: 'notes.md' });
		expect(bound(calls)).toEqual(new Set([OWNER]));
		const named = fixtureService({ replaceDriveFile: () => ({ file_token: 'boxcnOld' }) });
		await feishuUploadDriveFile(named.service, {
			fileToken: 'boxcnOld',
			fileName: 'new.md',
			source: feishuByteSource(text('x')),
		});
		expect(tools(named.calls)).toEqual(['replaceDriveFile']);
		// A replacing upload stays where the file is.
		await expect(
			feishuUploadDriveFile(named.service, {
				fileToken: 'boxcnOld',
				folderToken: 'fldcnA',
				source: feishuByteSource(text('x')),
			}),
		).rejects.toThrow('give no folder or wiki node');
		// A name that cannot be read stops before the replacement.
		const nameless = fixtureService({ batchGetDriveMetadata: () => ({ metas: [] }) });
		await expect(
			feishuUploadDriveFile(nameless.service, { fileToken: 'boxcnOld', source: feishuByteSource(text('x')) }),
		).rejects.toThrow('The current file name could not be read');
		expect(tools(nameless.calls)).not.toContain('replaceDriveFile');
	});

	it('replaces in parts above 20 MiB, and previews the read and the parts without reading content', async () => {
		const { service, calls } = fixtureService({
			batchGetDriveMetadata: () => ({ metas: [{ title: 'big.bin' }] }),
			prepareDriveReplace: () => ({ upload_id: 'upReplace1', block_size: 4 * MIB, block_num: 6 }),
			uploadDriveFilePart: () => ({}),
			finishDriveUpload: () => ({ file_token: 'boxcnOld' }),
		});
		const big = feishuByteSource(new Uint8Array(21 * MIB));
		expect(await feishuUploadDriveFile(service, { fileToken: 'boxcnOld', source: big })).toMatchObject({
			file_token: 'boxcnOld',
			multipart: { blocks: 6 },
		});
		expect(tools(calls).filter((tool) => tool !== 'uploadDriveFilePart')).toEqual([
			'whoami',
			'batchGetDriveMetadata',
			'prepareDriveReplace',
			'finishDriveUpload',
		]);
		expect(calls.find((call) => call.tool === 'prepareDriveReplace')!.input).toMatchObject({
			fileToken: 'boxcnOld',
			fileName: 'big.bin',
			size: 21 * MIB,
		});
		expect(bound(calls)).toEqual(new Set([OWNER]));
		const preview = fixtureService({});
		const unread = { size: 21 * MIB, read: () => Promise.reject(new Error('must not read')) };
		expect(
			await feishuUploadDriveFile(preview.service, { fileToken: 'boxcnOld', source: unread }, { dryRun: true }),
		).toMatchObject({
			dryRun: true,
			reads: [{ path: '/open-apis/drive/v1/metas/batch_query' }],
			requests: [{ tool: 'prepareDriveReplace' }, { tool: 'uploadDriveFilePart' }, { tool: 'finishDriveUpload' }],
		});
		expect(tools(preview.calls)).not.toContain('batchGetDriveMetadata');
	});

	it('reports a replacement stopped at a part as not replaced, naming the transaction', async () => {
		const { service } = fixtureService({
			batchGetDriveMetadata: () => ({ metas: [{ title: 'big.bin' }] }),
			prepareDriveReplace: () => ({ upload_id: 'upReplace1', block_size: 4 * MIB, block_num: 6 }),
			uploadDriveFilePart: (input) => {
				if (input.seq === 1) throw rejected();
				return {};
			},
		});
		const failure = (await feishuUploadDriveFile(service, {
			fileToken: 'boxcnOld',
			source: feishuByteSource(new Uint8Array(21 * MIB)),
		}).catch((error: unknown) => error)) as FeishuFlowError;
		expect(failure).toBeInstanceOf(FeishuFlowError);
		expect(failure.message).toMatch(/failed at part 2 of 6: .+; the file was not replaced/u);
		expect(failure.report).toMatchObject({
			status: 'partial',
			steps: [
				{ tool: 'prepareDriveReplace', outcome: 'done', produced: { upload_id: 'upReplace1' } },
				{ tool: 'uploadDriveFilePart', outcome: 'done' },
				{ tool: 'uploadDriveFilePart', outcome: 'rejected' },
				{ tool: 'finishDriveUpload', outcome: 'not-sent' },
			],
		});
	});

	it('uploads a new file under a wiki node, and refuses both a folder and a wiki node', async () => {
		const { service, calls } = fixtureService({ uploadDriveFile: () => ({ file_token: 'boxcnWiki' }) });
		await feishuUploadDriveFile(service, {
			wikiToken: 'wikcnNode',
			fileName: 'a.md',
			source: feishuByteSource(text('x')),
		});
		expect(calls[0]).toMatchObject({ tool: 'uploadDriveFile', input: { wikiToken: 'wikcnNode', fileName: 'a.md' } });
		await expect(
			feishuUploadDriveFile(service, {
				folderToken: 'fldcnA',
				wikiToken: 'wikcnNode',
				fileName: 'a.md',
				source: feishuByteSource(text('x')),
			}),
		).rejects.toThrow('Give exactly one of folderToken or wikiToken');
	});

	it('uploads media in one request up to 20 MiB and in parts above it, as one caller', async () => {
		const { service, calls } = fixtureService({
			uploadDriveMedia: () => ({ file_token: 'boxcnSmall' }),
			prepareDriveMediaUpload: () => ({ upload_id: 'upMedia1', block_size: 4 * MIB, block_num: 6 }),
			uploadDriveMediaPart: () => ({}),
			finishDriveMediaUpload: () => ({ file_token: 'boxcnLarge' }),
		});
		const target = { parentType: 'docx_file' as const, parentNode: 'blkcnA', fileName: 'a.bin' };
		expect(await feishuUploadDriveMedia(service, { ...target, source: feishuByteSource(text('x')) })).toEqual({
			file_token: 'boxcnSmall',
		});
		expect(
			await feishuUploadDriveMedia(service, { ...target, source: feishuByteSource(new Uint8Array(21 * MIB)) }),
		).toMatchObject({ file_token: 'boxcnLarge', multipart: { size: 21 * MIB, blocks: 6 } });
		expect(calls.find((call) => call.tool === 'prepareDriveMediaUpload')!.input).toMatchObject({
			...target,
			size: 21 * MIB,
		});
		expect(bound(calls.slice(1))).toEqual(new Set([OWNER]));
	});
});

describe('Feishu Drive imports in parts and exports over the limit', () => {
	const importHandlers = {
		prepareDriveMediaUpload: () => ({ upload_id: 'upImport1', block_size: 4 * MIB, block_num: 6 }),
		uploadDriveMediaPart: () => ({}),
		finishDriveMediaUpload: () => ({ file_token: 'boxcnMedia' }),
		createDriveImportTask: () => ({ ticket: 'tk1' }),
		getDriveImportTask: () => ({ result: { job_status: 0, token: 'doxcnNew' } }),
	};

	it('imports a source above 20 MiB through the media parts, then creates the task, as one caller', async () => {
		const { service, calls } = fixtureService(importHandlers);
		const result = await feishuImportDriveFile(service, {
			source: feishuByteSource(new Uint8Array(21 * MIB)),
			fileName: 'big.docx',
			type: 'docx',
			wait: { intervalMs: 100 },
		});
		expect(result).toMatchObject({ status: 'done', fileToken: 'boxcnMedia', ticket: 'tk1', token: 'doxcnNew' });
		expect(calls.find((call) => call.tool === 'prepareDriveMediaUpload')!.input).toMatchObject({
			parentType: 'ccm_import_open',
			extra: '{"obj_type":"docx","file_extension":"docx"}',
			size: 21 * MIB,
		});
		expect(calls.find((call) => call.tool === 'createDriveImportTask')!.input).toMatchObject({
			fileToken: 'boxcnMedia',
			fileExtension: 'docx',
			type: 'docx',
		});
		expect(bound(calls)).toEqual(new Set([OWNER]));
		expect(calls.filter((call) => call.tool === 'whoami')).toHaveLength(1);
	});

	it('returns a created task without waiting, and refuses a source over its format limit before anything', async () => {
		const { service, calls } = fixtureService({
			uploadDriveMedia: () => ({ file_token: 'boxcnMedia' }),
			createDriveImportTask: () => ({ ticket: 'tk2' }),
		});
		expect(
			await feishuImportDriveFile(service, {
				source: feishuByteSource(text('a,b\n1,2\n')),
				fileName: 'a.csv',
				type: 'sheet',
				wait: false,
			}),
		).toEqual({ status: 'started', id: 'tk2', checks: 0, fileToken: 'boxcnMedia', ticket: 'tk2' });
		expect(tools(calls)).not.toContain('getDriveImportTask');
		const unread = (size: number) => ({ size, read: () => Promise.reject(new Error('must not read')) });
		const none = fixtureService({});
		await expect(
			feishuImportDriveFile(none.service, { source: unread(21 * MIB), fileName: 'a.md', type: 'docx' }),
		).rejects.toThrow('A .md import into docx takes at most 20 MiB');
		// CSV into a Base takes more than into a sheet.
		await expect(
			feishuImportDriveFile(none.service, { source: unread(21 * MIB), fileName: 'a.csv', type: 'sheet' }),
		).rejects.toThrow('A .csv import into sheet takes at most 20 MiB');
		await expect(
			feishuImportDriveFile(none.service, { source: unread(101 * MIB), fileName: 'a.csv', type: 'bitable' }),
		).rejects.toThrow('A .csv import into bitable takes at most 100 MiB');
		await expect(
			feishuImportDriveFile(none.service, { source: unread(5), fileName: 'a.md', type: 'sheet' }),
		).rejects.toThrow('This file extension cannot be imported as that type');
		expect(none.calls).toEqual([]);
	});

	it('names the uploaded media when the task cannot be created after the parts', async () => {
		const { service } = fixtureService({
			...importHandlers,
			createDriveImportTask: () => {
				throw rejected();
			},
		});
		const failure = (await feishuImportDriveFile(service, {
			source: feishuByteSource(new Uint8Array(21 * MIB)),
			fileName: 'big.docx',
			type: 'docx',
		}).catch((error: unknown) => error)) as FeishuFlowError;
		expect(failure).toBeInstanceOf(FeishuFlowError);
		expect(failure.message).toContain('uploaded the source as media boxcnMedia but failed to create the import task');
		expect(failure.report).toMatchObject({
			status: 'partial',
			steps: [
				{ tool: 'finishDriveMediaUpload', outcome: 'done', produced: { file_token: 'boxcnMedia' } },
				{ tool: 'createDriveImportTask', outcome: 'rejected' },
			],
			detail: { file_token: 'boxcnMedia' },
		});
	});

	it('previews an import in parts: the three media steps, then the task', async () => {
		const { service } = fixtureService({});
		const unread = { size: 21 * MIB, read: () => Promise.reject(new Error('must not read')) };
		expect(
			await feishuImportDriveFile(service, { source: unread, fileName: 'big.xlsx', type: 'sheet' }, { dryRun: true }),
		).toMatchObject({
			dryRun: true,
			multipart: { blocks: 6 },
			requests: [
				{ tool: 'prepareDriveMediaUpload' },
				{ tool: 'uploadDriveMediaPart', repeat: 6 },
				{ tool: 'finishDriveMediaUpload' },
				{ tool: 'createDriveImportTask', uses: ['file_token from step 3'] },
			],
		});
	});

	it('reports a finished export whose download failed as partial, with the ticket and file token', async () => {
		const { service } = fixtureService({
			createDriveExportTask: () => ({ ticket: 'tk4' }),
			getDriveExportTask: () => ({ result: { job_status: 0, file_token: 'boxcnFile', file_size: 3 } }),
			downloadDriveExport: () => {
				throw rejected();
			},
		});
		const failure = (await feishuExportDriveFile(service, {
			token: 'doxcnAbc',
			type: 'docx',
			fileExtension: 'pdf',
			wait: { intervalMs: 100 },
		}).catch((error: unknown) => error)) as FeishuFlowError;
		expect(failure).toBeInstanceOf(FeishuFlowError);
		expect(failure.message).toMatch(
			/^Feishu drive export task tk4 finished but its file boxcnFile could not be downloaded: /u,
		);
		expect(failure.report).toMatchObject({
			status: 'partial',
			steps: [
				{ tool: 'createDriveExportTask', outcome: 'done', produced: { ticket: 'tk4' } },
				{ tool: 'getDriveExportTask', outcome: 'done', produced: { file_token: 'boxcnFile' } },
				{ tool: 'downloadDriveExport', outcome: 'rejected' },
			],
			detail: { ticket: 'tk4', token: 'doxcnAbc', file_token: 'boxcnFile' },
		});
	});

	it('refuses an exported file over the download limit before downloading it', async () => {
		const { service, calls } = fixtureService({
			createDriveExportTask: () => ({ ticket: 'tk3' }),
			getDriveExportTask: () => ({ result: { job_status: 0, file_token: 'boxcnFile', file_size: 9700 } }),
		});
		const failure = (await feishuExportDriveFile(service, {
			token: 'doxcnAbc',
			type: 'docx',
			fileExtension: 'pdf',
			maxBytes: 100,
			wait: { intervalMs: 100 },
		}).catch((error: unknown) => error)) as FeishuFlowError;
		expect(failure).toBeInstanceOf(FeishuFlowError);
		expect(failure.message).toBe(
			'Feishu drive export task tk3 produced 9700 bytes, over the 100-byte download limit; nothing was downloaded',
		);
		expect(failure.report.steps.at(-1)).toEqual({ tool: 'downloadDriveExport', outcome: 'not-sent' });
		expect(tools(calls)).not.toContain('downloadDriveExport');
	});
});

describe('Feishu Drive renames and text patches', () => {
	it('keeps a file extension by reading the current name, and refuses another before writing', async () => {
		const { service, calls } = fixtureService({
			batchGetDriveMetadata: () => ({ metas: [{ title: 'Report.PDF' }] }),
			renameDriveFile: () => ({}),
		});
		expect(await feishuRenameDriveFile(service, { fileToken: 'boxcnA', type: 'file', title: 'Final' })).toEqual({
			fileToken: 'boxcnA',
			type: 'file',
			title: 'Final.PDF',
			previousTitle: 'Report.PDF',
			extensionAppended: '.PDF',
		});
		expect(calls.find((call) => call.tool === 'renameDriveFile')!.input).toMatchObject({ title: 'Final.PDF' });
		expect(bound(calls)).toEqual(new Set([OWNER]));
		// The same extension in another case is kept as given.
		expect(await feishuRenameDriveFile(service, { fileToken: 'boxcnA', type: 'file', title: 'b.pdf' })).toMatchObject({
			title: 'b.pdf',
		});
		const refused = fixtureService({ batchGetDriveMetadata: () => ({ metas: [{ title: 'a.md' }] }) });
		await expect(
			feishuRenameDriveFile(refused.service, { fileToken: 'boxcnA', type: 'file', title: 'a.txt' }),
		).rejects.toThrow("The new title changes the file's extension");
		expect(tools(refused.calls)).not.toContain('renameDriveFile');
		const exact = fixtureService({ renameDriveFile: () => ({}) });
		await feishuRenameDriveFile(exact.service, {
			fileToken: 'boxcnA',
			type: 'file',
			title: 'a.txt',
			extension: 'exact',
		});
		await feishuRenameDriveFile(exact.service, { fileToken: 'doxcnA', type: 'docx', title: 'Plan' });
		expect(tools(exact.calls)).toEqual(['whoami', 'renameDriveFile', 'whoami', 'renameDriveFile']);
		await expect(
			feishuRenameDriveFile(exact.service, { fileToken: 'doxcnA', type: 'docx', title: 'Plan', extension: 'keep' }),
		).rejects.toThrow('The extension rule applies to a file only');
		expect(feishuFileExtension('.gitignore')).toBe('');
		expect(feishuFileExtension('a.tar.gz')).toBe('.gz');
	});

	it('patches text: replaces the file only when something matched, keeping its name', async () => {
		const { service, calls } = fixtureService({
			listDriveFileVersions: VERSIONS('11'),
			downloadDriveFile: () => ({ data: text('Status: draft\nOwner: draft'), filename: 'notes.md' }),
			replaceDriveFile: () => ({ file_token: 'boxcnA', version: '12' }),
		});
		expect(await feishuPatchDriveText(service, { fileToken: 'boxcnA', find: 'draft', replace: 'final' })).toEqual({
			fileToken: 'boxcnA',
			updated: true,
			matches: 2,
			bytesBefore: 26,
			bytesAfter: 26,
			versionBefore: '11',
			version: '12',
		});
		// The version patched is the one downloaded.
		expect(calls.find((call) => call.tool === 'downloadDriveFile')!.input).toMatchObject({ version: '11' });
		const write = calls.find((call) => call.tool === 'replaceDriveFile')!.input as {
			file: Uint8Array;
			fileName: string;
		};
		expect(new TextDecoder().decode(write.file)).toBe('Status: final\nOwner: final');
		expect(write.fileName).toBe('notes.md');
		expect(bound(calls)).toEqual(new Set([OWNER]));
		const regex = fixtureService({
			listDriveFileVersions: VERSIONS('11'),
			downloadDriveFile: () => ({ data: text('v1 v2'), filename: 'a.md' }),
			replaceDriveFile: () => ({ file_token: 'boxcnA' }),
		});
		await feishuPatchDriveText(regex.service, { fileToken: 'boxcnA', find: 'v(\\d)', replace: 'v$1.0', regex: true });
		const patched = regex.calls.find((call) => call.tool === 'replaceDriveFile')!.input as { file: Uint8Array };
		expect(new TextDecoder().decode(patched.file)).toBe('v1.0 v2.0');
		const none = fixtureService({
			listDriveFileVersions: VERSIONS('11'),
			downloadDriveFile: () => ({ data: text('abc'), filename: 'a.md' }),
		});
		expect(await feishuPatchDriveText(none.service, { fileToken: 'boxcnA', find: 'zzz', replace: 'y' })).toEqual({
			fileToken: 'boxcnA',
			updated: false,
			matches: 0,
			bytesBefore: 3,
			bytesAfter: 3,
			versionBefore: '11',
		});
		expect(tools(none.calls)).not.toContain('replaceDriveFile');
	});

	it('refuses to write when the file changed between the read and the write, answering both versions', async () => {
		let reads = 0;
		const { service, calls } = fixtureService({
			listDriveFileVersions: () => ({ items: [{ version: reads++ ? '12' : '11' }] }),
			downloadDriveFile: () => ({ data: text('Status: draft'), filename: 'notes.md' }),
			replaceDriveFile: () => ({ file_token: 'boxcnA' }),
		});
		expect(await feishuPatchDriveText(service, { fileToken: 'boxcnA', find: 'draft', replace: 'final' })).toEqual({
			fileToken: 'boxcnA',
			updated: false,
			matches: 1,
			bytesBefore: 13,
			bytesAfter: 13,
			versionBefore: '11',
			conflict: { read: '11', current: '12' },
		});
		expect(tools(calls)).not.toContain('replaceDriveFile');
		expect(calls.filter((call) => call.tool === 'listDriveFileVersions')).toHaveLength(2);
		// A history that cannot be read stops before any download or write.
		const unreadable = fixtureService({ listDriveFileVersions: () => ({ items: [] }) });
		await expect(
			feishuPatchDriveText(unreadable.service, { fileToken: 'boxcnA', find: 'a', replace: 'b' }),
		).rejects.toThrow("The file's current version could not be read; nothing was changed");
		expect(tools(unreadable.calls)).toEqual(['whoami', 'listDriveFileVersions']);
	});

	it('refuses binary content, an empty result, a bad pattern and a nameless file before writing', async () => {
		const binary = fixtureService({
			listDriveFileVersions: VERSIONS('1'),
			downloadDriveFile: () => ({ data: new Uint8Array([0xff, 0xfe]), filename: 'a' }),
		});
		await expect(
			feishuPatchDriveText(binary.service, { fileToken: 'boxcnA', find: 'a', replace: 'b' }),
		).rejects.toThrow('The file is not UTF-8 text');
		const empty = fixtureService({
			listDriveFileVersions: VERSIONS('1'),
			downloadDriveFile: () => ({ data: text('abc'), filename: 'a.md' }),
		});
		await expect(
			feishuPatchDriveText(empty.service, { fileToken: 'boxcnA', find: 'abc', replace: '' }),
		).rejects.toThrow('would leave the file empty');
		await expect(
			feishuPatchDriveText(empty.service, { fileToken: 'boxcnA', find: '(', replace: '', regex: true }),
		).rejects.toThrow('The pattern is not a valid regular expression');
		const nameless = fixtureService({
			listDriveFileVersions: VERSIONS('1'),
			downloadDriveFile: () => ({ data: text('abc') }),
			batchGetDriveMetadata: () => ({ metas: [] }),
		});
		await expect(
			feishuPatchDriveText(nameless.service, { fileToken: 'boxcnA', find: 'a', replace: 'b' }),
		).rejects.toThrow('The current file name could not be read');
		for (const { calls } of [binary, empty, nameless]) expect(tools(calls)).not.toContain('replaceDriveFile');
	});

	it('previews a patch and a rename without reading anything', async () => {
		const { service, calls } = fixtureService({});
		expect(
			await feishuPatchDriveText(service, { fileToken: 'boxcnA', find: 'a', replace: 'b' }, { dryRun: true }),
		).toMatchObject({
			dryRun: true,
			reads: [
				{ path: '/open-apis/drive/v1/files/{file_token}/history' },
				{ path: '/open-apis/drive/v1/files/{file_token}/download' },
				{ path: '/open-apis/drive/v1/files/{file_token}/history' },
			],
			requests: [{ tool: 'replaceDriveFile' }],
		});
		expect(
			await feishuRenameDriveFile(service, { fileToken: 'boxcnA', type: 'file', title: 'b' }, { dryRun: true }),
		).toMatchObject({ dryRun: true, reads: [{ method: 'POST' }], requests: [{ tool: 'renameDriveFile' }] });
		expect(tools(calls)).toEqual(['replaceDriveFile', 'renameDriveFile']);
	});
});

describe('Feishu Drive flows as the user on an in-process provider', () => {
	const USER = { identity: 'user' } as const;
	const asUser = (requests: readonly ProviderRequest[]) => {
		expect(requests.length).toBeGreaterThan(0);
		expect(new Set(requests.map((request) => request.auth))).toEqual(new Set([PROVIDER_USER]));
	};

	it('replaces, uploads media and imports in parts, renames and patches as the user', async () => {
		const { service, requests } = providerService({
			'POST drive/v1/metas/batch_query': () => ({ metas: [{ doc_token: 'boxcnA', title: 'notes.md' }] }),
			'POST drive/v1/files/upload_all': () => ({ file_token: 'boxcnA', version: '2' }),
			'POST drive/v1/medias/upload_prepare': (request) => ({
				upload_id: 'upFlowMedia1',
				block_size: 4 * MIB,
				block_num: Math.ceil((request.body as { size: number }).size / (4 * MIB)),
			}),
			'POST drive/v1/medias/upload_part': () => ({}),
			'POST drive/v1/medias/upload_finish': () => ({ file_token: 'boxcnMedia' }),
			'POST drive/v1/import_tasks': () => ({ ticket: 'tk1' }),
			'PATCH drive/v1/files/boxcnA': () => ({}),
			'GET drive/v1/files/boxcnA/history': () => ({ items: [{ version: '5' }], has_more: false }),
			'GET drive/v1/files/boxcnA/download': () =>
				new Response(text('Status: draft'), { headers: { 'content-disposition': 'attachment; filename="notes.md"' } }),
		});
		expect(
			await feishuUploadDriveFile(service, { fileToken: 'boxcnA', source: feishuByteSource(text('# v2')) }, USER),
		).toMatchObject({ file_token: 'boxcnA' });
		expect(
			await feishuUploadDriveMedia(
				service,
				{
					parentType: 'ccm_import_open',
					fileName: 'a.md',
					source: feishuByteSource(new Uint8Array(5 * MIB)),
					multipart: true,
				},
				USER,
			),
		).toMatchObject({ file_token: 'boxcnMedia' });
		expect(
			await feishuImportDriveFile(
				service,
				{ source: feishuByteSource(text('# a')), fileName: 'a.md', type: 'docx', multipart: true, wait: false },
				USER,
			),
		).toMatchObject({ status: 'started', ticket: 'tk1' });
		expect(
			await feishuRenameDriveFile(service, { fileToken: 'boxcnA', type: 'file', title: 'final' }, USER),
		).toMatchObject({ title: 'final.md' });
		expect(
			await feishuPatchDriveText(service, { fileToken: 'boxcnA', find: 'draft', replace: 'final' }, USER),
		).toMatchObject({ updated: true, matches: 1 });
		asUser(requests);
	});
});
