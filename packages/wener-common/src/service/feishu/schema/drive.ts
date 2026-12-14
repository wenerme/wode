import { z } from 'zod';
import {
	base64,
	base64Length,
	bytes,
	cloudToken,
	contentType,
	downloadName,
	dryRun,
	FEISHU_DRIVE_MULTIPART_LIMIT,
	FEISHU_DRIVE_UPLOAD_BLOCK,
	FEISHU_DRIVE_UPLOAD_LIMIT,
	FEISHU_MAX_RESOURCE_BYTES,
	feishuBase64Length,
	FeishuUserIdTypeSchema,
	fileName,
	pageSize,
	pageToken,
	rawPagination,
	realUpload,
	uploadPreview,
} from './common';

/**
 * Where a new upload goes: a folder (`folderToken`) or a wiki node (`wikiToken`, which uploads the file as a child
 * node, as lark-cli `drive +upload --wiki-token`); exactly one.
 */
const uploadTarget = z.strictObject({ folderToken: cloudToken.optional(), wikiToken: cloudToken.optional(), fileName });
function oneParent(value: { folderToken?: string; wikiToken?: string }, context: z.RefinementCtx) {
	if ((value.folderToken === undefined) === (value.wikiToken === undefined))
		context.addIssue({
			code: 'custom',
			path: ['folderToken'],
			message: 'Give exactly one of folderToken or wikiToken',
		});
}
export const FeishuUploadDriveFileTargetSchema = uploadTarget.superRefine(oneParent);
export const FeishuUploadDriveFileInputSchema = z.union([
	uploadTarget.extend({ ...realUpload, file: bytes(FEISHU_DRIVE_UPLOAD_LIMIT) }).superRefine(oneParent),
	uploadTarget.extend(uploadPreview(FEISHU_DRIVE_UPLOAD_LIMIT)).superRefine(oneParent),
]);
export const FeishuUploadDriveFileWireInputSchema = z.union([
	uploadTarget
		.extend({
			...realUpload,
			fileBase64: base64(FEISHU_DRIVE_UPLOAD_LIMIT),
			byteLength: z.number().int().min(1).max(FEISHU_DRIVE_UPLOAD_LIMIT),
		})
		.superRefine(oneParent)
		.superRefine((value, context) => base64Length('fileBase64', value.byteLength, value.fileBase64, context)),
	uploadTarget.extend(uploadPreview(FEISHU_DRIVE_UPLOAD_LIMIT)).superRefine(oneParent),
]);
export const FeishuUploadDriveFileOutputSchema = z.looseObject({ file_token: z.string().min(1) });

/**
 * Multipart upload (`upload_prepare` → `upload_part` × N → `upload_finish`). The transaction ID only travels in form
 * and JSON bodies, never in a path, so any printable value up to 512 characters is accepted (a dry run passes a
 * `<upload_id from step 1>` stand-in). At most 512 blocks: the local 2 GiB bound in 4 MiB blocks.
 */
const uploadId = z.string().regex(/^[\x20-\x7e]{1,512}$/u);
export const FEISHU_DRIVE_MAX_BLOCKS = Math.ceil(FEISHU_DRIVE_MULTIPART_LIMIT / FEISHU_DRIVE_UPLOAD_BLOCK);
export const FeishuPrepareDriveUploadInputSchema = uploadTarget
	.extend({ dryRun, size: z.number().int().min(1).max(FEISHU_DRIVE_MULTIPART_LIMIT) })
	.superRefine(oneParent);
export const FeishuPrepareDriveUploadOutputSchema = z.looseObject({
	upload_id: uploadId,
	block_size: z.number().int().min(1).max(FEISHU_DRIVE_UPLOAD_BLOCK),
	block_num: z.number().int().min(1).max(FEISHU_DRIVE_MAX_BLOCKS),
});
const partTarget = {
	uploadId,
	seq: z
		.number()
		.int()
		.min(0)
		.max(FEISHU_DRIVE_MAX_BLOCKS - 1),
};
export const FeishuUploadDriveFilePartInputSchema = z.union([
	z.strictObject({ ...partTarget, ...realUpload, file: bytes(FEISHU_DRIVE_UPLOAD_BLOCK) }),
	z.strictObject({ ...partTarget, ...uploadPreview(FEISHU_DRIVE_UPLOAD_BLOCK) }),
]);
export const FeishuUploadDriveFilePartWireInputSchema = z.union([
	z
		.strictObject({
			...partTarget,
			...realUpload,
			fileBase64: base64(FEISHU_DRIVE_UPLOAD_BLOCK),
			byteLength: z.number().int().min(1).max(FEISHU_DRIVE_UPLOAD_BLOCK),
		})
		.superRefine((value, context) => base64Length('fileBase64', value.byteLength, value.fileBase64, context)),
	z.strictObject({ ...partTarget, ...uploadPreview(FEISHU_DRIVE_UPLOAD_BLOCK) }),
]);
export const FeishuUploadDriveFilePartOutputSchema = z.looseObject({});
export const FeishuFinishDriveUploadInputSchema = z.strictObject({
	dryRun,
	uploadId,
	blockNum: z.number().int().min(1).max(FEISHU_DRIVE_MAX_BLOCKS),
});
export const FeishuFinishDriveUploadOutputSchema = z.looseObject({ file_token: z.string().min(1) });

/**
 * A replacing upload: the new content of an existing uploaded file (`file_token`), in one request up to 20 MiB or in
 * parts (`prepareDriveReplace`, then the same parts and finish as a new upload). Feishu keeps the file token and adds a
 * version; `fileName` becomes the file's name.
 */
const replaceTarget = z.strictObject({ fileToken: cloudToken, fileName });
export const FeishuReplaceDriveFileTargetSchema = replaceTarget;
export const FeishuReplaceDriveFileInputSchema = z.union([
	replaceTarget.extend({ ...realUpload, file: bytes(FEISHU_DRIVE_UPLOAD_LIMIT) }),
	replaceTarget.extend(uploadPreview(FEISHU_DRIVE_UPLOAD_LIMIT)),
]);
export const FeishuReplaceDriveFileWireInputSchema = z.union([
	replaceTarget
		.extend({
			...realUpload,
			fileBase64: base64(FEISHU_DRIVE_UPLOAD_LIMIT),
			byteLength: z.number().int().min(1).max(FEISHU_DRIVE_UPLOAD_LIMIT),
		})
		.superRefine((value, context) => base64Length('fileBase64', value.byteLength, value.fileBase64, context)),
	replaceTarget.extend(uploadPreview(FEISHU_DRIVE_UPLOAD_LIMIT)),
]);
export const FeishuReplaceDriveFileOutputSchema = FeishuUploadDriveFileOutputSchema;
export const FeishuPrepareDriveReplaceInputSchema = replaceTarget.extend({
	dryRun,
	size: z.number().int().min(1).max(FEISHU_DRIVE_MULTIPART_LIMIT),
});
export const FeishuPrepareDriveReplaceOutputSchema = FeishuPrepareDriveUploadOutputSchema;
const cloudFile = z.looseObject({
	token: z.string().optional(),
	name: z.string().optional(),
	type: z.string().optional(),
});

export const FeishuListDriveFilesInputSchema = z
	.strictObject({
		folderToken: cloudToken.optional(),
		pageSize: pageSize(200),
		pageToken,
		userIdType: FeishuUserIdTypeSchema.optional(),
	})
	.default({});
export const FeishuListDriveFilesOutputSchema = z.looseObject({
	files: z.array(cloudFile).optional(),
	...rawPagination,
	next_page_token: z.string().max(2048).optional(),
});

export const FeishuSearchDriveFilesInputSchema = z
	.strictObject({
		query: z.string().trim().min(1).max(512),
		count: z.number().int().min(1).max(50).default(20),
		offset: z.number().int().min(0).max(198).default(0),
	})
	.refine(({ count, offset }) => count + offset < 200, 'count + offset must be less than 200');
export const FeishuSearchDriveFilesOutputSchema = z.looseObject({
	docs_entities: z.array(z.looseObject({ docs_token: z.string().optional(), title: z.string().optional() })).optional(),
	has_more: z.boolean().optional(),
	total: z.number().optional(),
});

export const FeishuDriveMetadataTypeSchema = z.enum([
	'doc',
	'sheet',
	'bitable',
	'mindnote',
	'file',
	'wiki',
	'docx',
	'folder',
	'synced_block',
	'slides',
]);
export const FeishuBatchGetDriveMetadataInputSchema = z.strictObject({
	files: z
		.array(z.strictObject({ token: cloudToken, type: FeishuDriveMetadataTypeSchema }))
		.min(1)
		.max(200),
	withUrl: z.boolean().optional(),
	userIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuBatchGetDriveMetadataOutputSchema = z.looseObject({
	metas: z
		.array(
			z.looseObject({
				doc_token: z.string().optional(),
				doc_type: z.string().optional(),
				title: z.string().optional(),
			}),
		)
		.optional(),
	failed_list: z.array(z.looseObject({ token: z.string().optional(), code: z.number().optional() })).optional(),
});

/** A version of an uploaded file as its history lists it, and the history's page cursor: digits. */
const digits = z.string().regex(/^\d{1,19}$/u);
const fileVersion = digits;
const boundedDownload = z.strictObject({
	fileToken: cloudToken,
	maxBytes: z.number().int().min(1).max(FEISHU_MAX_RESOURCE_BYTES).optional(),
});
/** An uploaded file, or one of its versions (`listDriveFileVersions`). */
export const FeishuDownloadDriveFileInputSchema = boundedDownload.extend({ version: fileVersion.optional() });
export const FeishuDownloadDriveFileOutputSchema = z.strictObject({
	data: z.custom<Uint8Array>((value) => value instanceof Uint8Array && value.byteLength <= FEISHU_MAX_RESOURCE_BYTES),
	contentType,
	filename: downloadName,
});
export const FeishuDownloadDriveFileWireOutputSchema = z
	.strictObject({
		contentBase64: z
			.string()
			.max(feishuBase64Length(FEISHU_MAX_RESOURCE_BYTES))
			.regex(/^[A-Za-z0-9+/]*={0,2}$/u),
		byteLength: z.number().int().min(0).max(FEISHU_MAX_RESOURCE_BYTES),
		contentType,
		filename: downloadName,
	})
	.superRefine((value, context) => base64Length('contentBase64', value.byteLength, value.contentBase64, context));

/** Media inside a document (an image block's token); the same bounded download as a Drive file. */
export const FeishuDownloadDriveMediaInputSchema = boundedDownload.extend({});

/** Drive object types each write accepts, as in lark-cli `drive +move`, `+delete` and `+copy`. */
export const FeishuDriveMoveTypeSchema = z.enum([
	'file',
	'docx',
	'bitable',
	'doc',
	'sheet',
	'mindnote',
	'folder',
	'slides',
]);
export const FeishuDriveDeleteTypeSchema = z.enum([
	'file',
	'docx',
	'bitable',
	'doc',
	'sheet',
	'mindnote',
	'folder',
	'shortcut',
	'slides',
]);
export const FeishuDriveCopyTypeSchema = z.enum(['doc', 'docx', 'sheet', 'file', 'mindnote', 'slides', 'bitable']);
const driveName = z.string().trim().min(1).max(256);
/**
 * An asynchronous Drive task: printable ASCII without spaces. It only travels as a query value (`task_check?task_id=`),
 * and Feishu's own IDs are not plain tokens: deleting a docx, sheet or Base returns `schedule|<number>` (2026-11-28).
 */
const taskId = z
	.string()
	.trim()
	.min(1)
	.max(256)
	.regex(/^[\x21-\x7e]+$/u);
/** Moves and deletes may finish asynchronously; `task_id` is then polled with `getDriveTask`. */
const driveTask = { task_id: z.string().optional() };

export const FeishuCreateDriveFolderInputSchema = z.strictObject({ dryRun, parentToken: cloudToken, name: driveName });
export const FeishuCreateDriveFolderOutputSchema = z.looseObject({
	token: z.string().min(1),
	url: z.string().optional(),
});
export const FeishuCopyDriveFileInputSchema = z.strictObject({
	dryRun,
	fileToken: cloudToken,
	type: FeishuDriveCopyTypeSchema,
	folderToken: cloudToken,
	name: driveName,
});
export const FeishuCopyDriveFileOutputSchema = z.looseObject({
	file: z.looseObject({
		token: z.string().optional(),
		name: z.string().optional(),
		type: z.string().optional(),
		url: z.string().optional(),
	}),
});
export const FeishuMoveDriveFileInputSchema = z.strictObject({
	dryRun,
	fileToken: cloudToken,
	type: FeishuDriveMoveTypeSchema,
	folderToken: cloudToken,
});
export const FeishuMoveDriveFileOutputSchema = z.looseObject(driveTask);
export const FeishuDeleteDriveFileInputSchema = z.strictObject({
	dryRun,
	fileToken: cloudToken,
	type: FeishuDriveDeleteTypeSchema,
});
export const FeishuDeleteDriveFileOutputSchema = z.looseObject(driveTask);
export const FeishuGetDriveTaskInputSchema = z.strictObject({ taskId });
/** `status` is `success`, `failed`/`fail`, or a pending state; the rest of the payload is kept as returned. */
export const FeishuGetDriveTaskOutputSchema = z.looseObject({ status: z.string() });

/**
 * What `drive.files.patch` renames, as lark-cli `drive +update-title` (`base` is `bitable`); a wiki node goes by its
 * node token. Feishu refuses `doc` and `mindnote` (981002), so they are left out.
 */
export const FeishuDriveRenameTypeSchema = z.enum(['docx', 'sheet', 'bitable', 'slides', 'file', 'folder', 'wiki']);
export const FeishuRenameDriveFileInputSchema = z.strictObject({
	dryRun,
	fileToken: cloudToken,
	type: FeishuDriveRenameTypeSchema,
	/** The new title; a file's title is its whole name, extension included. */
	title: driveName,
});
/** Feishu answers an empty object. */
export const FeishuRenameDriveFileOutputSchema = z.looseObject({});

/**
 * Versions of an uploaded file, newest first. The history pages by the last item's edit time; it travels as the usual
 * `pageToken` (digits), and the output adds `hasMore` and `pageToken` so `--page-all` reads on.
 */
export const FeishuListDriveFileVersionsInputSchema = z.strictObject({
	fileToken: cloudToken,
	pageSize: pageSize(200),
	pageToken: digits.optional(),
});
export const FeishuListDriveFileVersionsOutputSchema = z.looseObject({
	items: z
		.array(
			z.looseObject({
				version: z.union([z.string(), z.number()]).optional(),
				name: z.string().optional(),
				edit_time: z.union([z.number(), z.string()]).optional(),
				size: z.union([z.number(), z.string()]).optional(),
			}),
		)
		.optional(),
	has_more: z.boolean().optional(),
	hasMore: z.boolean(),
	pageToken: digits.optional(),
});
export const FeishuDriveFileVersionInputSchema = z.strictObject({
	dryRun,
	fileToken: cloudToken,
	version: fileVersion,
});
export const FeishuDriveFileVersionOutputSchema = z.looseObject({});

/**
 * Drive media mount points (`parent_type` of `drive/v1/medias/upload_*`): the Feishu "上传素材" list (without the
 * unreleased `vc_virtual_background` and `moments`) and those lark-cli shortcuts send (`bitable_tmp_point`,
 * `slide_file`, `calendar`, `email`, `office_*_file`). `ccm_import_open` stages a file for an import task.
 */
export const FeishuDriveMediaParentTypeSchema = z.enum([
	'doc_image',
	'docx_image',
	'sheet_image',
	'doc_file',
	'docx_file',
	'sheet_file',
	'bitable_image',
	'bitable_file',
	'bitable_tmp_point',
	'slide_file',
	'ccm_import_open',
	'calendar',
	'email',
	'office_docx_file',
	'office_sheet_file',
	'office_slide_file',
]);
/**
 * The mount point's token: a document, block, sheet, Base, calendar or user ID. It only travels in form and JSON
 * bodies, so any printable value without spaces is accepted.
 */
const mediaParentNode = z
	.string()
	.trim()
	.min(1)
	.max(256)
	.regex(/^[\x21-\x7e]+$/u);
/** `extra`: a JSON object as a string (`{"drive_route_token":"…"}`, `{"obj_type":"docx","file_extension":"md"}`). */
const mediaExtra = z
	.string()
	.max(2048)
	.refine((value) => {
		try {
			const parsed: unknown = JSON.parse(value);
			return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
		} catch {
			return false;
		}
	}, 'extra must be a JSON object');
export const FeishuUploadDriveMediaTargetSchema = z.strictObject({
	parentType: FeishuDriveMediaParentTypeSchema,
	parentNode: mediaParentNode.optional(),
	extra: mediaExtra.optional(),
	fileName,
});
export const FeishuUploadDriveMediaInputSchema = z.union([
	FeishuUploadDriveMediaTargetSchema.extend({ ...realUpload, file: bytes(FEISHU_DRIVE_UPLOAD_LIMIT) }),
	FeishuUploadDriveMediaTargetSchema.extend(uploadPreview(FEISHU_DRIVE_UPLOAD_LIMIT)),
]);
export const FeishuUploadDriveMediaWireInputSchema = z.union([
	FeishuUploadDriveMediaTargetSchema.extend({
		...realUpload,
		fileBase64: base64(FEISHU_DRIVE_UPLOAD_LIMIT),
		byteLength: z.number().int().min(1).max(FEISHU_DRIVE_UPLOAD_LIMIT),
	}).superRefine((value, context) => base64Length('fileBase64', value.byteLength, value.fileBase64, context)),
	FeishuUploadDriveMediaTargetSchema.extend(uploadPreview(FEISHU_DRIVE_UPLOAD_LIMIT)),
]);
export const FeishuUploadDriveMediaOutputSchema = z.looseObject({ file_token: z.string().min(1) });
/** Multipart media upload: the same transaction, part and finish rules as the file upload above. */
export const FeishuPrepareDriveMediaUploadInputSchema = FeishuUploadDriveMediaTargetSchema.extend({
	dryRun,
	size: z.number().int().min(1).max(FEISHU_DRIVE_MULTIPART_LIMIT),
});
export const FeishuPrepareDriveMediaUploadOutputSchema = FeishuPrepareDriveUploadOutputSchema;
export const FeishuUploadDriveMediaPartInputSchema = FeishuUploadDriveFilePartInputSchema;
export const FeishuUploadDriveMediaPartWireInputSchema = FeishuUploadDriveFilePartWireInputSchema;
export const FeishuUploadDriveMediaPartOutputSchema = FeishuUploadDriveFilePartOutputSchema;
export const FeishuFinishDriveMediaUploadInputSchema = FeishuFinishDriveUploadInputSchema;
export const FeishuFinishDriveMediaUploadOutputSchema = FeishuFinishDriveUploadOutputSchema;

/** An import or export ticket: it names the task in a path (`import_tasks/{ticket}`). */
const ticket = cloudToken;
/** Import and export task status: `job_status` 0 is done (once its token is set), 1 and 2 pending, others failed. */
const jobStatus = z.union([z.number(), z.string()]).optional();
/** Source extensions lark-cli `drive +import` accepts; the uploaded media's `extra` must name the same extension. */
export const FeishuDriveImportExtensionSchema = z.enum([
	'docx',
	'doc',
	'txt',
	'md',
	'mark',
	'markdown',
	'html',
	'xlsx',
	'xls',
	'csv',
	'base',
	'pptx',
]);
export const FeishuDriveImportTypeSchema = z.enum(['docx', 'sheet', 'bitable', 'slides']);
/** Which document types each source extension imports into, as lark-cli `driveImportExtToDocTypes`. */
const IMPORT_TYPES: Record<z.output<typeof FeishuDriveImportExtensionSchema>, readonly string[]> = {
	docx: ['docx'],
	doc: ['docx'],
	txt: ['docx'],
	md: ['docx'],
	mark: ['docx'],
	markdown: ['docx'],
	html: ['docx'],
	xlsx: ['sheet', 'bitable'],
	xls: ['sheet'],
	csv: ['sheet', 'bitable'],
	base: ['bitable'],
	pptx: ['slides'],
};
export const FeishuCreateDriveImportTaskInputSchema = z
	.strictObject({
		dryRun,
		/** The media token of an upload with `parentType: ccm_import_open`. */
		fileToken: cloudToken,
		fileExtension: FeishuDriveImportExtensionSchema,
		type: FeishuDriveImportTypeSchema,
		/** The new document's name; Feishu uses the uploaded file's name when omitted. */
		fileName: driveName.optional(),
		/** Destination folder; the caller's root when omitted. */
		folderToken: cloudToken.optional(),
	})
	.refine((value) => IMPORT_TYPES[value.fileExtension].includes(value.type), {
		path: ['type'],
		message: 'This file extension cannot be imported as that type',
	});
export const FeishuCreateDriveImportTaskOutputSchema = z.looseObject({ ticket: z.string().min(1) });
export const FeishuGetDriveImportTaskInputSchema = z.strictObject({ ticket });
export const FeishuGetDriveImportTaskOutputSchema = z.looseObject({
	result: z
		.looseObject({
			ticket: z.string().optional(),
			type: z.string().optional(),
			job_status: jobStatus,
			job_error_msg: z.string().optional(),
			token: z.string().optional(),
			url: z.string().optional(),
		})
		.optional(),
});

export const FeishuDriveExportTypeSchema = z.enum(['doc', 'docx', 'sheet', 'bitable', 'slides']);
/** Export formats of `export_tasks` (Markdown goes through `docs export` instead). */
export const FeishuDriveExportExtensionSchema = z.enum(['docx', 'pdf', 'xlsx', 'csv', 'base', 'pptx']);
const EXPORT_FORMATS: Record<z.output<typeof FeishuDriveExportTypeSchema>, readonly string[]> = {
	doc: ['docx', 'pdf'],
	docx: ['docx', 'pdf'],
	sheet: ['xlsx', 'csv'],
	bitable: ['xlsx', 'csv', 'base'],
	slides: ['pptx', 'pdf'],
};
export const FeishuCreateDriveExportTaskInputSchema = z
	.strictObject({
		/** The document to export. */
		token: cloudToken,
		type: FeishuDriveExportTypeSchema,
		fileExtension: FeishuDriveExportExtensionSchema,
		/** One sheet or table: required for, and only used by, a CSV export of a sheet or Base. */
		subId: cloudToken.optional(),
		/** A Base exported as `base` without its records. */
		onlySchema: z.boolean().optional(),
	})
	.superRefine((value, context) => {
		if (!EXPORT_FORMATS[value.type].includes(value.fileExtension))
			context.addIssue({ code: 'custom', path: ['fileExtension'], message: `${value.type} cannot be exported as it` });
		if ((value.fileExtension === 'csv') !== (value.subId !== undefined))
			context.addIssue({ code: 'custom', path: ['subId'], message: 'subId is required for, and only used by, CSV' });
		if (value.onlySchema && value.fileExtension !== 'base')
			context.addIssue({ code: 'custom', path: ['onlySchema'], message: 'onlySchema needs a base export' });
	});
export const FeishuCreateDriveExportTaskOutputSchema = z.looseObject({ ticket: z.string().min(1) });
export const FeishuGetDriveExportTaskInputSchema = z.strictObject({
	ticket,
	/** The exported document's token (Feishu requires it with the ticket). */
	token: cloudToken,
});
export const FeishuGetDriveExportTaskOutputSchema = z.looseObject({
	result: z
		.looseObject({
			type: z.string().optional(),
			file_extension: z.string().optional(),
			file_name: z.string().optional(),
			file_token: z.string().optional(),
			file_size: z.union([z.number(), z.string()]).optional(),
			job_status: jobStatus,
			job_error_msg: z.string().optional(),
		})
		.optional(),
});
/** The exported file, bounded like a Drive download. */
export const FeishuDownloadDriveExportInputSchema = boundedDownload.extend({});
