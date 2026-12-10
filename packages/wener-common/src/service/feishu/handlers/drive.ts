import type { FeishuDriveContract } from '../contract/drive';
import type { FeishuHandlers } from './types';

export const feishuDriveHandlers: FeishuHandlers<keyof typeof FeishuDriveContract> = {
	listDriveFiles: (client, input, { call }) => client.drive.listFiles(input, call),
	searchDriveFiles: (client, input, { call }) => client.drive.searchFiles(input, call),
	batchGetDriveMetadata: (client, input, { call }) => client.drive.batchGetMetadata(input, call),
	downloadDriveFile: (client, input, { call }) => client.drive.downloadFile(input, call),
	downloadDriveMedia: (client, input, { call }) => client.drive.downloadMedia(input, call),
	// A dry run describes the upload by size only; the bytes never reach the provider.
	uploadDriveFile: (client, input, { call }) =>
		client.drive.uploadFile('file' in input ? input : { ...input, file: { size: input.byteLength } }, call),
	prepareDriveUpload: (client, input, { call }) => client.drive.prepareUpload(input, call),
	uploadDriveFilePart: (client, input, { call }) =>
		client.drive.uploadPart('file' in input ? input : { ...input, file: { size: input.byteLength } }, call),
	finishDriveUpload: (client, input, { call }) => client.drive.finishUpload(input, call),
	// A replacing upload goes to the file's own token; the parent stays empty, as lark-cli sends it.
	replaceDriveFile: (client, input, { call }) =>
		client.drive.uploadFile('file' in input ? input : { ...input, file: { size: input.byteLength } }, call),
	prepareDriveReplace: (client, input, { call }) => client.drive.prepareUpload(input, call),
	createDriveFolder: (client, input, { call }) => client.drive.createFolder(input, call),
	copyDriveFile: (client, input, { call }) => client.drive.copyFile(input, call),
	moveDriveFile: (client, input, { call }) => client.drive.moveFile(input, call),
	deleteDriveFile: (client, input, { call }) => client.drive.deleteFile(input, call),
	getDriveTask: (client, input, { call }) => client.drive.checkTask(input, call),
	renameDriveFile: (client, input, { call }) => client.drive.renameFile(input, call),
	listDriveFileVersions: async (client, { pageToken, ...input }, { call }) => {
		const data = await client.drive.listFileVersions({ ...input, cursor: pageToken }, call);
		// The next page starts after the last item's edit time (lark-cli `nextDriveVersionCursor`).
		const items = Array.isArray(data.items) ? data.items : [];
		const last = items.at(-1) as { edit_time?: unknown } | undefined;
		const cursor = String(last?.edit_time ?? '');
		const next = data.has_more === true && /^\d{1,19}$/u.test(cursor) ? cursor : undefined;
		return { ...data, hasMore: next !== undefined, ...(next ? { pageToken: next } : {}) };
	},
	revertDriveFileVersion: (client, input, { call }) => client.drive.revertFileVersion(input, call),
	deleteDriveFileVersion: (client, input, { call }) => client.drive.deleteFileVersion(input, call),
	uploadDriveMedia: (client, input, { call }) =>
		client.drive.uploadMedia('file' in input ? input : { ...input, file: { size: input.byteLength } }, call),
	prepareDriveMediaUpload: (client, input, { call }) => client.drive.prepareMediaUpload(input, call),
	uploadDriveMediaPart: (client, input, { call }) =>
		client.drive.uploadMediaPart('file' in input ? input : { ...input, file: { size: input.byteLength } }, call),
	finishDriveMediaUpload: (client, input, { call }) => client.drive.finishMediaUpload(input, call),
	createDriveImportTask: (client, input, { call }) => client.drive.createImportTask(input, call),
	getDriveImportTask: (client, input, { call }) => client.drive.getImportTask(input, call),
	createDriveExportTask: (client, input, { call }) => client.drive.createExportTask(input, call),
	getDriveExportTask: (client, input, { call }) => client.drive.getExportTask(input, call),
	downloadDriveExport: (client, input, { call }) => client.drive.downloadExport(input, call),
};
