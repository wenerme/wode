import * as s from '../schema';
import { previewable } from '../schema/common';
import { both, feishu, highRisk, read, write } from './meta';

export const FeishuDocsContract = {
	getDocxDocument: feishu
		.input(s.FeishuGetDocxDocumentInputSchema)
		.output(s.FeishuGetDocxDocumentOutputSchema)
		.meta(read(both, 'Get Docx document metadata.')),
	getDocxRawContent: feishu
		.input(s.FeishuGetDocxRawContentInputSchema)
		.output(s.FeishuGetDocxRawContentOutputSchema)
		.meta(read(both, 'Get plain text from a Docx document.')),
	listDocxBlocks: feishu
		.input(s.FeishuListDocxBlocksInputSchema)
		.output(s.FeishuListDocxBlocksOutputSchema)
		.meta(read(both, 'List Docx blocks, paginated with pageToken.')),
	getDocxBlock: feishu
		.input(s.FeishuGetDocxBlockInputSchema)
		.output(s.FeishuGetDocxBlockOutputSchema)
		.meta(read(both, 'Get one Docx block, for example the page block and its children, optionally at a revision.')),
	// docx v1 is not in the generated catalog; risks and identities follow lark-openapi-mcp `docx_v1` (accessTokens
	// tenant and user for all five) and the review log.
	createDocxDocument: feishu
		.input(s.FeishuCreateDocxDocumentInputSchema)
		.output(previewable(s.FeishuCreateDocxDocumentOutputSchema))
		.meta(write(both, 'Create an empty Docx document with an optional title and folder.')),
	convertDocxMarkdown: feishu
		.input(s.FeishuConvertDocxMarkdownInputSchema)
		.output(s.FeishuConvertDocxMarkdownOutputSchema)
		.meta(read(both, 'Convert Markdown to Docx blocks on the server without changing any document.')),
	createDocxBlockDescendants: feishu
		.input(s.FeishuCreateDocxBlockDescendantsInputSchema)
		.output(previewable(s.FeishuCreateDocxBlockDescendantsOutputSchema))
		.meta(write(both, 'Insert up to 1000 nested Docx blocks under a block at an index and revision.')),
	deleteDocxBlockChildren: feishu
		.input(s.FeishuDeleteDocxBlockChildrenInputSchema)
		.output(previewable(s.FeishuDeleteDocxBlockChildrenOutputSchema))
		.meta(highRisk(both, 'Delete the children of a Docx block in [startIndex, endIndex) at a revision.')),
	// Not in the generated catalog either; lark-cli `docs +media-insert` uploads with AuthTypes user and bot (write)
	// and sets the token with `replace_image` (PATCH, write).
	uploadDocxImage: feishu
		.input(s.FeishuUploadDocxImageInputSchema)
		.output(previewable(s.FeishuUploadDocxImageOutputSchema))
		.meta(write(both, 'Upload the content of one empty Docx image block (up to 20 MiB); returns its file_token.')),
	replaceDocxImage: feishu
		.input(s.FeishuReplaceDocxImageInputSchema)
		.output(previewable(s.FeishuReplaceDocxImageOutputSchema))
		.meta(write(both, 'Set the uploaded media (file_token) on a Docx image block (replace_image).')),
};

/** Bounded Base64 projection of the binary Docx procedure. */
export const FeishuDocsWireContract = {
	uploadDocxImage: feishu
		.input(s.FeishuUploadDocxImageWireInputSchema)
		.output(previewable(s.FeishuUploadDocxImageOutputSchema))
		.meta(FeishuDocsContract.uploadDocxImage['~orpc'].meta),
};
