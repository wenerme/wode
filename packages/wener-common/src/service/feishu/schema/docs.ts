import { z } from 'zod';
import {
	base64,
	base64Length,
	bytes,
	cloudToken,
	dryRun,
	FEISHU_DRIVE_UPLOAD_LIMIT,
	FeishuUserIdTypeSchema,
	fileName,
	pageSize,
	pageToken,
	rawPagination,
	realUpload,
	uploadPreview,
} from './common';

export const FeishuGetDocxDocumentInputSchema = z.strictObject({ documentId: cloudToken });
export const FeishuGetDocxDocumentOutputSchema = z.looseObject({
	document: z
		.looseObject({
			document_id: z.string().optional(),
			title: z.string().optional(),
			revision_id: z.number().optional(),
		})
		.optional(),
});
export const FeishuGetDocxRawContentInputSchema = FeishuGetDocxDocumentInputSchema.extend({
	lang: z
		.union([z.literal(0), z.literal(1)])
		.optional()
		.meta({ type: 'number' }),
});
export const FeishuGetDocxRawContentOutputSchema = z.looseObject({ content: z.string() });
export const FeishuListDocxBlocksInputSchema = FeishuGetDocxDocumentInputSchema.extend({
	revisionId: z.number().int().min(-1).optional(),
	pageSize: pageSize(500),
	pageToken,
	userIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuListDocxBlocksOutputSchema = z.looseObject({
	items: z.array(z.looseObject({ block_id: z.string().optional(), block_type: z.number().optional() })).optional(),
	...rawPagination,
});

/**
 * Markdown accepted for one server-side conversion. A local bound (2 MiB of text), not a documented upstream
 * limit; larger inputs fail before any request.
 */
export const FEISHU_DOCX_MARKDOWN_MAX = 2 * 1024 * 1024;
/** As the old wode-feishu-cli `descendant-limits.ts`: the descendant API takes at most 1000 blocks per request. */
export const FEISHU_DOCX_DESCENDANTS_MAX = 1000;

const revisionId = z.number().int().min(-1);
const blockId = z.string().trim().min(1).max(256);
/** Idempotency key for one write, UUID-shaped. */
export const FeishuDocxClientTokenSchema = z
	.string()
	.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u);
/** Converted or created blocks; `children` nests by block ID. The rest of each block is passed through. */
const block = z.looseObject({
	block_id: blockId,
	block_type: z.number().int().positive(),
	children: z.array(blockId).optional(),
});

export const FeishuCreateDocxDocumentInputSchema = z.strictObject({
	dryRun,
	title: z.string().trim().min(1).max(800).optional(),
	folderToken: cloudToken.optional(),
});
export const FeishuCreateDocxDocumentOutputSchema = z.looseObject({
	document: z.looseObject({
		document_id: z.string().min(1),
		revision_id: z.number().optional(),
		title: z.string().optional(),
	}),
});

export const FeishuConvertDocxMarkdownInputSchema = z.strictObject({
	markdown: z.string().min(1).max(FEISHU_DOCX_MARKDOWN_MAX),
	userIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuConvertDocxMarkdownOutputSchema = z.looseObject({
	first_level_block_ids: z.array(blockId),
	blocks: z.array(block),
});

export const FeishuGetDocxBlockInputSchema = FeishuGetDocxDocumentInputSchema.extend({
	blockId,
	revisionId: revisionId.optional(),
	userIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuGetDocxBlockOutputSchema = z.looseObject({
	block: z.looseObject({ block_id: z.string().optional(), children: z.array(z.string()).optional() }),
});

export const FeishuCreateDocxBlockDescendantsInputSchema = z.strictObject({
	dryRun,
	documentId: cloudToken,
	blockId: cloudToken,
	childrenId: z.array(blockId).min(1).max(FEISHU_DOCX_DESCENDANTS_MAX),
	descendants: z.array(block).min(1).max(FEISHU_DOCX_DESCENDANTS_MAX),
	index: z.number().int().min(-1).optional(),
	revisionId: revisionId.optional(),
	clientToken: FeishuDocxClientTokenSchema.optional(),
	userIdType: FeishuUserIdTypeSchema.optional(),
});
const revised = { document_revision_id: z.number().int().min(0), client_token: z.string().optional() };
export const FeishuCreateDocxBlockDescendantsOutputSchema = z.looseObject({
	...revised,
	children: z.array(z.looseObject({})).optional(),
	block_id_relations: z
		.array(z.looseObject({ temporary_block_id: z.string().optional(), block_id: z.string().optional() }))
		.optional(),
});

export const FeishuDeleteDocxBlockChildrenInputSchema = z
	.strictObject({
		dryRun,
		documentId: cloudToken,
		blockId: cloudToken,
		startIndex: z.number().int().min(0),
		endIndex: z.number().int().min(1),
		revisionId: revisionId.optional(),
		clientToken: FeishuDocxClientTokenSchema.optional(),
	})
	.refine(({ startIndex, endIndex }) => endIndex > startIndex, 'endIndex must be greater than startIndex');
export const FeishuDeleteDocxBlockChildrenOutputSchema = z.looseObject(revised);

/**
 * The content of one image block (`drive/v1/medias/upload_all`, `parent_type: docx_image`): the document, the empty
 * image block it belongs to, a file name and at most 20 MiB. A preview carries only the size.
 */
const FeishuDocxImageTargetSchema = z.strictObject({ documentId: cloudToken, blockId: cloudToken, fileName });
export const FeishuUploadDocxImageInputSchema = z.union([
	FeishuDocxImageTargetSchema.extend({ ...realUpload, file: bytes(FEISHU_DRIVE_UPLOAD_LIMIT) }),
	FeishuDocxImageTargetSchema.extend(uploadPreview(FEISHU_DRIVE_UPLOAD_LIMIT)),
]);
export const FeishuUploadDocxImageWireInputSchema = z.union([
	FeishuDocxImageTargetSchema.extend({
		...realUpload,
		fileBase64: base64(FEISHU_DRIVE_UPLOAD_LIMIT),
		byteLength: z.number().int().min(1).max(FEISHU_DRIVE_UPLOAD_LIMIT),
	}).superRefine((value, context) => base64Length('fileBase64', value.byteLength, value.fileBase64, context)),
	FeishuDocxImageTargetSchema.extend(uploadPreview(FEISHU_DRIVE_UPLOAD_LIMIT)),
]);
/** An uploaded media token; the shape bounds what is handed to the `replace_image` step and named in errors. */
export const FeishuDocxMediaTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/u);
export const FeishuUploadDocxImageOutputSchema = z.looseObject({ file_token: FeishuDocxMediaTokenSchema });

/** `replace_image` on one image block: the uploaded media token, at a revision (`-1` for the latest). */
export const FeishuReplaceDocxImageInputSchema = z.strictObject({
	dryRun,
	documentId: cloudToken,
	blockId: cloudToken,
	token: FeishuDocxMediaTokenSchema,
	revisionId: revisionId.optional(),
	clientToken: FeishuDocxClientTokenSchema.optional(),
});
export const FeishuReplaceDocxImageOutputSchema = z.looseObject({ ...revised, block: z.looseObject({}).optional() });
