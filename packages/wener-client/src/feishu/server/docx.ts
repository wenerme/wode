import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { invalidResponse } from './errors';
import { withRecord, withString } from './response';
import { type FeishuCallOptions, type FeishuRecord, type FeishuUserIdType, isRecord } from './types';

/** Writes that change a document return its new `document_revision_id`; anything else is an invalid response. */
function withRevision(data: FeishuRecord): FeishuRecord & { document_revision_id: number } {
	const revision = data.document_revision_id;
	if (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 0) throw invalidResponse();
	return data as FeishuRecord & { document_revision_id: number };
}

const isStrings = (value: unknown): value is string[] =>
	Array.isArray(value) && value.every((entry) => typeof entry === 'string');

/** A Docx block: its ID, numeric type and child IDs; the type-specific payload is kept as returned. */
export type FeishuDocxBlock = FeishuRecord & { block_id: string; block_type: number; children?: string[] };
const isBlock = (value: unknown): value is FeishuDocxBlock =>
	isRecord(value) &&
	typeof value.block_id === 'string' &&
	typeof value.block_type === 'number' &&
	(value.children === undefined || isStrings(value.children));

/** Docx documents and blocks (`client.docx`). */
export class FeishuDocxApi extends FeishuApiBase {
	async getDocument(params: { documentId: string }, options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'GET',
				...feishuRoute('docx/v1/documents/{document_id}', { document_id: params.documentId }),
			},
			options,
		);
	}

	async getRawContent(
		params: { documentId: string; lang?: 0 | 1 },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { content: string }> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('docx/v1/documents/{document_id}/raw_content', { document_id: params.documentId }),
				query: { lang: params.lang },
			},
			options,
		);
		return withString(data, 'content');
	}

	async listBlocks(
		params: {
			documentId: string;
			revisionId?: number;
			pageSize?: number;
			pageToken?: string;
			userIdType?: FeishuUserIdType;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'GET',
				...feishuRoute('docx/v1/documents/{document_id}/blocks', { document_id: params.documentId }),
				query: {
					document_revision_id: params.revisionId,
					page_size: params.pageSize,
					page_token: params.pageToken,
					user_id_type: params.userIdType,
				},
			},
			options,
		);
	}

	/** `POST docx/v1/documents`: create an empty document; returns `document` with `document_id` and `revision_id`. */
	async createDocument(
		params: { title?: string; folderToken?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { document: FeishuRecord & { document_id: string } }> {
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('docx/v1/documents'),
				json: { title: params.title, folder_token: params.folderToken },
			},
			{ ...options, retryOnInvalidToken: false },
		);
		const result = withRecord(data, 'document');
		withString(result.document, 'document_id');
		return result as FeishuRecord & { document: FeishuRecord & { document_id: string } };
	}

	/**
	 * `POST docx/v1/documents/blocks/convert`: Markdown to blocks on the server, without touching any document.
	 * Returns `first_level_block_ids` and `blocks` (temporary IDs, nested through `children`).
	 */
	async convertMarkdown(
		params: { markdown: string; userIdType?: FeishuUserIdType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { first_level_block_ids: string[]; blocks: FeishuDocxBlock[] }> {
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('docx/v1/documents/blocks/convert'),
				query: { user_id_type: params.userIdType },
				json: { content_type: 'markdown', content: params.markdown },
			},
			options,
		);
		const blocks = data.blocks ?? [];
		const first = data.first_level_block_ids ?? [];
		if (!isStrings(first) || !Array.isArray(blocks) || !blocks.every(isBlock)) throw invalidResponse();
		return { ...data, first_level_block_ids: first, blocks };
	}

	/** `GET docx/v1/documents/{document_id}/blocks/{block_id}`, optionally at a revision. */
	async getBlock(
		params: { documentId: string; blockId: string; revisionId?: number; userIdType?: FeishuUserIdType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { block: FeishuRecord }> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('docx/v1/documents/{document_id}/blocks/{block_id}', {
					document_id: params.documentId,
					block_id: params.blockId,
				}),
				query: { document_revision_id: params.revisionId, user_id_type: params.userIdType },
			},
			options,
		);
		return withRecord(data, 'block');
	}

	/**
	 * `POST docx/v1/documents/{document_id}/blocks/{block_id}/descendant`: insert `childrenId` (with their nested
	 * `descendants`, at most 1000 blocks) at `index` under the block. Returns the new `document_revision_id`.
	 */
	async createBlockDescendants(
		params: {
			documentId: string;
			blockId: string;
			childrenId: readonly string[];
			descendants: readonly FeishuRecord[];
			index?: number;
			revisionId?: number;
			clientToken?: string;
			userIdType?: FeishuUserIdType;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { document_revision_id: number }> {
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('docx/v1/documents/{document_id}/blocks/{block_id}/descendant', {
					document_id: params.documentId,
					block_id: params.blockId,
				}),
				query: {
					document_revision_id: params.revisionId,
					client_token: params.clientToken,
					user_id_type: params.userIdType,
				},
				json: { children_id: params.childrenId, descendants: params.descendants, index: params.index },
			},
			{ ...options, retryOnInvalidToken: false },
		);
		return withRevision(data);
	}

	/**
	 * `DELETE docx/v1/documents/{document_id}/blocks/{block_id}/children/batch_delete`: remove the children in
	 * `[startIndex, endIndex)`. Returns the new `document_revision_id`.
	 */
	/**
	 * `PATCH docx/v1/documents/{document_id}/blocks/{block_id}` with `replace_image`: set the uploaded media
	 * (`token`, from `drive/v1/medias/upload_all` with this block as `parent_node`) on an image block, as the old
	 * wode-feishu-cli and lark-cli do after writing an empty image block.
	 */
	async replaceImage(
		params: { documentId: string; blockId: string; token: string; revisionId?: number; clientToken?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { document_revision_id: number }> {
		const data = await this.transport.json(
			{
				method: 'PATCH',
				...feishuRoute('docx/v1/documents/{document_id}/blocks/{block_id}', {
					document_id: params.documentId,
					block_id: params.blockId,
				}),
				query: { document_revision_id: params.revisionId, client_token: params.clientToken },
				json: { replace_image: { token: params.token } },
			},
			{ ...options, retryOnInvalidToken: false },
		);
		return withRevision(data);
	}

	async deleteBlockChildren(
		params: {
			documentId: string;
			blockId: string;
			startIndex: number;
			endIndex: number;
			revisionId?: number;
			clientToken?: string;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { document_revision_id: number }> {
		const data = await this.transport.json(
			{
				method: 'DELETE',
				...feishuRoute('docx/v1/documents/{document_id}/blocks/{block_id}/children/batch_delete', {
					document_id: params.documentId,
					block_id: params.blockId,
				}),
				query: { document_revision_id: params.revisionId, client_token: params.clientToken },
				json: { start_index: params.startIndex, end_index: params.endIndex },
			},
			{ ...options, retryOnInvalidToken: false },
		);
		return withRevision(data);
	}
}
