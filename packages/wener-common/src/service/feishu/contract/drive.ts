import * as s from '../schema';
import { previewable } from '../schema/common';
import { both, feishu, highRisk, read, write } from './meta';

export const FeishuDriveContract = {
	listDriveFiles: feishu
		.input(s.FeishuListDriveFilesInputSchema)
		.output(s.FeishuListDriveFilesOutputSchema)
		.meta(read(both, 'List files in a Drive folder, paginated with pageToken.', { catalog: 'drive.files.list' })),
	searchDriveFiles: feishu
		.input(s.FeishuSearchDriveFilesInputSchema)
		.output(s.FeishuSearchDriveFilesOutputSchema)
		.meta(read(['user'], 'Search visible Drive documents as a user, paginated with count and offset.')),
	batchGetDriveMetadata: feishu
		.input(s.FeishuBatchGetDriveMetadataInputSchema)
		.output(s.FeishuBatchGetDriveMetadataOutputSchema)
		.meta(read(both, 'Look up metadata for a batch of Drive files.', { catalog: 'drive.metas.batch_query' })),
	downloadDriveFile: feishu
		.input(s.FeishuDownloadDriveFileInputSchema)
		.output(s.FeishuDownloadDriveFileOutputSchema)
		.meta(read(both, 'Download an uploaded Drive file, or one of its versions, bounded by maxBytes.')),
	// Not in the catalog; lark-cli `docs +media-download` is a read with AuthTypes user and bot.
	downloadDriveMedia: feishu
		.input(s.FeishuDownloadDriveMediaInputSchema)
		.output(s.FeishuDownloadDriveFileOutputSchema)
		.meta(read(both, 'Download media embedded in a document (an image block token), bounded by maxBytes.')),
	uploadDriveFile: feishu
		.input(s.FeishuUploadDriveFileInputSchema)
		.output(previewable(s.FeishuUploadDriveFileOutputSchema))
		.meta(write(both, 'Upload a new Drive file (up to 20 MiB) into a folder, or under a wiki node.')),
	// Multipart upload: lark-cli `drive +upload` (risk write, AuthTypes user and bot) switches to these above 20 MiB.
	prepareDriveUpload: feishu
		.input(s.FeishuPrepareDriveUploadInputSchema)
		.output(previewable(s.FeishuPrepareDriveUploadOutputSchema))
		.meta(write(both, 'Start a multipart Drive upload: the transaction ID and its block plan (upload_prepare).')),
	uploadDriveFilePart: feishu
		.input(s.FeishuUploadDriveFilePartInputSchema)
		.output(previewable(s.FeishuUploadDriveFilePartOutputSchema))
		.meta(write(both, 'Upload one block (up to 4 MiB) of a multipart Drive upload (upload_part).')),
	finishDriveUpload: feishu
		.input(s.FeishuFinishDriveUploadInputSchema)
		.output(previewable(s.FeishuFinishDriveUploadOutputSchema))
		.meta(write(both, 'Complete a multipart Drive upload; returns the new file_token (upload_finish).')),
	// Replacing an uploaded file's content (lark-cli `drive +upload --file-token`, `markdown +overwrite` and `+patch`, all
	// write with AuthTypes user and bot; not in the catalog) is high-risk here: the old content disappears in place for
	// everyone holding the link, and only the file's version history (which a caller may not be able to read) keeps it.
	replaceDriveFile: feishu
		.input(s.FeishuReplaceDriveFileInputSchema)
		.output(previewable(s.FeishuReplaceDriveFileOutputSchema))
		.meta(highRisk(both, "Replace an uploaded Drive file's content (up to 20 MiB) in place; Feishu adds a version.")),
	prepareDriveReplace: feishu
		.input(s.FeishuPrepareDriveReplaceInputSchema)
		.output(previewable(s.FeishuPrepareDriveReplaceOutputSchema))
		.meta(
			highRisk(
				both,
				"Start a multipart upload that replaces an uploaded file's content (upload_prepare with file_token); the parts " +
					'and finish are those of a new upload.',
			),
		),
	createDriveFolder: feishu
		.input(s.FeishuCreateDriveFolderInputSchema)
		.output(previewable(s.FeishuCreateDriveFolderOutputSchema))
		.meta(
			write(both, 'Create a folder under a Drive folder as bot or user.', { catalog: 'drive.files.create_folder' }),
		),
	copyDriveFile: feishu
		.input(s.FeishuCopyDriveFileInputSchema)
		.output(previewable(s.FeishuCopyDriveFileOutputSchema))
		.meta(
			write(both, 'Copy a Drive document or file into a folder under a new name.', {
				catalog: 'drive.files.copy',
				previewFields: { values: ['type'] },
			}),
		),
	moveDriveFile: feishu
		.input(s.FeishuMoveDriveFileInputSchema)
		.output(previewable(s.FeishuMoveDriveFileOutputSchema))
		.meta(
			write(both, 'Move a Drive document, file or folder into another folder; a folder move may return a task_id.', {
				previewFields: { values: ['type'] },
			}),
		),
	deleteDriveFile: feishu
		.input(s.FeishuDeleteDriveFileInputSchema)
		.output(previewable(s.FeishuDeleteDriveFileOutputSchema))
		.meta(
			highRisk(both, 'Delete a Drive document, file or folder; may return a task_id.', {
				previewFields: { values: ['type'] },
			}),
		),
	getDriveTask: feishu
		.input(s.FeishuGetDriveTaskInputSchema)
		.output(s.FeishuGetDriveTaskOutputSchema)
		.meta(read(both, 'Check the status of an asynchronous Drive move or delete (task_check).')),
	renameDriveFile: feishu
		.input(s.FeishuRenameDriveFileInputSchema)
		.output(previewable(s.FeishuRenameDriveFileOutputSchema))
		.meta(
			write(both, 'Rename a Drive file, folder, online document or wiki node (a file title is its whole name).', {
				catalog: 'drive.files.patch',
				previewFields: { values: ['type'] },
			}),
		),
	// File versions are not in the catalog; lark-cli `drive +version-history` is a read, `+version-revert` a write and
	// `+version-delete` a high-risk write, all with AuthTypes user and bot. Reverting is high-risk here for the reason a
	// replacing upload is: it replaces the current content in place.
	listDriveFileVersions: feishu
		.input(s.FeishuListDriveFileVersionsInputSchema)
		.output(s.FeishuListDriveFileVersionsOutputSchema)
		.meta(read(both, 'List the versions of an uploaded Drive file, newest first, paginated with pageToken.')),
	revertDriveFileVersion: feishu
		.input(s.FeishuDriveFileVersionInputSchema)
		.output(previewable(s.FeishuDriveFileVersionOutputSchema))
		.meta(highRisk(both, "Make a version an uploaded file's current content again.")),
	deleteDriveFileVersion: feishu
		.input(s.FeishuDriveFileVersionInputSchema)
		.output(previewable(s.FeishuDriveFileVersionOutputSchema))
		.meta(highRisk(both, 'Delete one version of an uploaded file for good.')),
	// Drive media (`medias/upload_*`) is not in the catalog; lark-cli uploads it for `docs +media-insert`,
	// `drive +import`, `sheets`, `base` and `mail` shortcuts, all write with AuthTypes user and bot.
	uploadDriveMedia: feishu
		.input(s.FeishuUploadDriveMediaInputSchema)
		.output(previewable(s.FeishuUploadDriveMediaOutputSchema))
		.meta(
			write(
				both,
				'Upload media (up to 20 MiB) to a document, sheet, Base or import mount point; returns its file_token.',
				{
					previewFields: { values: ['parent_type'] },
				},
			),
		),
	prepareDriveMediaUpload: feishu
		.input(s.FeishuPrepareDriveMediaUploadInputSchema)
		.output(previewable(s.FeishuPrepareDriveMediaUploadOutputSchema))
		.meta(
			write(both, 'Start a multipart media upload: the transaction ID and its block plan (medias/upload_prepare).', {
				previewFields: { values: ['parent_type'] },
			}),
		),
	uploadDriveMediaPart: feishu
		.input(s.FeishuUploadDriveMediaPartInputSchema)
		.output(previewable(s.FeishuUploadDriveMediaPartOutputSchema))
		.meta(write(both, 'Upload one block (up to 4 MiB) of a multipart media upload (medias/upload_part).')),
	finishDriveMediaUpload: feishu
		.input(s.FeishuFinishDriveMediaUploadInputSchema)
		.output(previewable(s.FeishuFinishDriveMediaUploadOutputSchema))
		.meta(write(both, 'Complete a multipart media upload; returns the media file_token (medias/upload_finish).')),
	// Import and export tasks are not in the catalog; lark-cli `drive +import` is write, `+export`,
	// `+export-download` and `+task_result` are read, all with AuthTypes user and bot. Creating an export task changes
	// no document (it only stages a file to download), so it follows lark-cli as a read.
	createDriveImportTask: feishu
		.input(s.FeishuCreateDriveImportTaskInputSchema)
		.output(previewable(s.FeishuCreateDriveImportTaskOutputSchema))
		.meta(
			write(both, 'Import uploaded media (ccm_import_open) as a new docx, sheet, Base or slides; returns a ticket.', {
				previewFields: { values: ['type', 'file_extension'] },
			}),
		),
	getDriveImportTask: feishu
		.input(s.FeishuGetDriveImportTaskInputSchema)
		.output(s.FeishuGetDriveImportTaskOutputSchema)
		.meta(read(both, 'Check an import task by ticket (job_status, and the new document token once done).')),
	createDriveExportTask: feishu
		.input(s.FeishuCreateDriveExportTaskInputSchema)
		.output(s.FeishuCreateDriveExportTaskOutputSchema)
		.meta(read(both, 'Start exporting a document, sheet, Base or slides as a file; returns a ticket.')),
	getDriveExportTask: feishu
		.input(s.FeishuGetDriveExportTaskInputSchema)
		.output(s.FeishuGetDriveExportTaskOutputSchema)
		.meta(read(both, 'Check an export task by ticket and document token (job_status, and file_token once done).')),
	downloadDriveExport: feishu
		.input(s.FeishuDownloadDriveExportInputSchema)
		.output(s.FeishuDownloadDriveFileOutputSchema)
		.meta(read(both, 'Download an exported file by its file_token, bounded by maxBytes.')),
};

/** Bounded Base64 projections of the binary Drive procedures. */
export const FeishuDriveWireContract = {
	downloadDriveFile: feishu
		.input(s.FeishuDownloadDriveFileInputSchema)
		.output(s.FeishuDownloadDriveFileWireOutputSchema)
		.meta(FeishuDriveContract.downloadDriveFile['~orpc'].meta),
	downloadDriveMedia: feishu
		.input(s.FeishuDownloadDriveMediaInputSchema)
		.output(s.FeishuDownloadDriveFileWireOutputSchema)
		.meta(FeishuDriveContract.downloadDriveMedia['~orpc'].meta),
	uploadDriveFile: feishu
		.input(s.FeishuUploadDriveFileWireInputSchema)
		.output(previewable(s.FeishuUploadDriveFileOutputSchema))
		.meta(FeishuDriveContract.uploadDriveFile['~orpc'].meta),
	uploadDriveFilePart: feishu
		.input(s.FeishuUploadDriveFilePartWireInputSchema)
		.output(previewable(s.FeishuUploadDriveFilePartOutputSchema))
		.meta(FeishuDriveContract.uploadDriveFilePart['~orpc'].meta),
	replaceDriveFile: feishu
		.input(s.FeishuReplaceDriveFileWireInputSchema)
		.output(previewable(s.FeishuReplaceDriveFileOutputSchema))
		.meta(FeishuDriveContract.replaceDriveFile['~orpc'].meta),
	uploadDriveMedia: feishu
		.input(s.FeishuUploadDriveMediaWireInputSchema)
		.output(previewable(s.FeishuUploadDriveMediaOutputSchema))
		.meta(FeishuDriveContract.uploadDriveMedia['~orpc'].meta),
	uploadDriveMediaPart: feishu
		.input(s.FeishuUploadDriveMediaPartWireInputSchema)
		.output(previewable(s.FeishuUploadDriveMediaPartOutputSchema))
		.meta(FeishuDriveContract.uploadDriveMediaPart['~orpc'].meta),
	downloadDriveExport: feishu
		.input(s.FeishuDownloadDriveExportInputSchema)
		.output(s.FeishuDownloadDriveFileWireOutputSchema)
		.meta(FeishuDriveContract.downloadDriveExport['~orpc'].meta),
};
