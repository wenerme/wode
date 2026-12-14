import { FeishuApiBase } from './core';
import { feishuMultipart } from './body';
import { feishuRoute } from './path';
import { withRecord, withString } from './response';
import { requireFeishuValue } from './values';
import { FeishuOpenApiError, invalidResponse } from './errors';
import {
	FEISHU_DRIVE_MULTIPART_LIMIT,
	FEISHU_DRIVE_UPLOAD_BLOCK,
	FEISHU_DRIVE_UPLOAD_LIMIT,
	type FeishuCallOptions,
	type FeishuRecord,
	type FeishuResource,
	type FeishuUserIdType,
	type FeishuUploadContent,
	isRecord,
} from './types';

/** Drive files and metadata (`client.drive`). */
export class FeishuDriveApi extends FeishuApiBase {
	async listFiles(
		params: {
			folderToken?: string;
			pageSize?: number;
			pageToken?: string;
			userIdType?: FeishuUserIdType;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'GET',
				...feishuRoute('drive/v1/files'),
				query: {
					folder_token: params.folderToken,
					page_size: params.pageSize,
					page_token: params.pageToken,
					user_id_type: params.userIdType,
				},
			},
			options,
		);
	}

	async searchFiles(
		params: { query: string; count?: number; offset?: number },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('suite/docs-api/search/object'),
				json: {
					search_key: params.query,
					count: params.count,
					offset: params.offset,
				},
			},
			options,
		);
	}

	async batchGetMetadata(
		params: {
			files: readonly { token: string; type: string }[];
			withUrl?: boolean;
			userIdType?: FeishuUserIdType;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('drive/v1/metas/batch_query'),
				query: { user_id_type: params.userIdType },
				json: {
					request_docs: params.files.map(({ token, type }) => ({ doc_token: token, doc_type: type })),
					with_url: params.withUrl,
				},
			},
			options,
		);
	}

	async downloadFile(
		params: { fileToken: string; maxBytes?: number; version?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuResource> {
		return this.transport.download(
			{
				method: 'GET',
				...feishuRoute('drive/v1/files/{file_token}/download', { file_token: params.fileToken }),
				// A version from the file's history (`listFileVersions`), as lark-cli `drive +version-get` sends it.
				...(params.version === undefined ? {} : { query: { version: params.version } }),
			},
			params.maxBytes,
			options,
			true,
		);
	}

	/**
	 * `GET drive/v1/medias/{file_token}/download`: media embedded in a document (an image block's token), bounded by
	 * `maxBytes`. lark-cli `docs +media-download` uses the same route.
	 */
	async downloadMedia(
		params: { fileToken: string; maxBytes?: number },
		options: FeishuCallOptions = {},
	): Promise<FeishuResource> {
		return this.transport.download(
			{
				method: 'GET',
				...feishuRoute('drive/v1/medias/{file_token}/download', { file_token: params.fileToken }),
			},
			params.maxBytes,
			options,
			true,
		);
	}

	/**
	 * `POST drive/v1/files/upload_all` (multipart form): a new file in a folder, or under a wiki node with `wikiToken`
	 * (`parent_type: wiki`), as lark-cli `drive +upload`; with `fileToken` the upload replaces that file's content in place
	 * (Feishu keeps the replaced content as a version). Not idempotent: a rerun uploads again.
	 */
	async uploadFile(
		p: { folderToken?: string; wikiToken?: string; fileToken?: string; fileName: string; file: FeishuUploadContent },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { file_token: string }> {
		const size = p.file instanceof Uint8Array ? p.file.byteLength : p.file.size;
		const body = feishuMultipart([
			['file_name', p.fileName],
			...uploadParent(p),
			['size', String(size)],
			...(p.fileToken === undefined ? [] : ([['file_token', p.fileToken]] as const)),
			['file', { content: p.file, label: 'file', maxBytes: FEISHU_DRIVE_UPLOAD_LIMIT, filename: p.fileName }],
		]);
		const data = await this.transport.json(
			{ method: 'POST', ...feishuRoute('drive/v1/files/upload_all'), ...body },
			{ ...options, retryOnInvalidToken: false },
		);
		return withString(data, 'file_token');
	}

	/**
	 * `POST drive/v1/medias/upload_all` (multipart form) with `parent_type: docx_image`: the content of one image block
	 * of a document, at most 20 MiB, as lark-cli `docs +media-insert` uploads it. `parent_node` is the image block (an
	 * empty one a write created); `extra` routes the upload to the document (`drive_route_token`). The returned
	 * `file_token` is then set on that block with `replace_image`. Not idempotent: a rerun uploads the media again.
	 */
	async uploadDocxImage(
		p: { documentId: string; blockId: string; fileName: string; file: FeishuUploadContent },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { file_token: string }> {
		requireFeishuValue('document_id', p.documentId);
		requireFeishuValue('block_id', p.blockId);
		return this.#uploadMedia(
			{
				parentType: 'docx_image',
				parentNode: p.blockId,
				extra: JSON.stringify({ drive_route_token: p.documentId }),
				fileName: p.fileName,
				file: p.file,
			},
			'image',
			options,
		);
	}

	/**
	 * `POST drive/v1/medias/upload_all` (multipart form): media for a document, sheet, Base, import or another mount
	 * point (`parent_type`), at most 20 MiB, as lark-cli `common.UploadDriveMediaAllTyped`. `parent_node` is omitted
	 * when not given (an import upload, `ccm_import_open`, has none); `extra` is passed through as given. Returns the
	 * media `file_token`. Not idempotent: a rerun uploads the media again.
	 */
	async uploadMedia(
		p: { parentType: string; parentNode?: string; extra?: string; fileName: string; file: FeishuUploadContent },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { file_token: string }> {
		requireFeishuValue('parent_type', p.parentType);
		return this.#uploadMedia(p, 'media', options);
	}

	async #uploadMedia(
		p: { parentType: string; parentNode?: string; extra?: string; fileName: string; file: FeishuUploadContent },
		label: string,
		options: FeishuCallOptions,
	): Promise<FeishuRecord & { file_token: string }> {
		const size = p.file instanceof Uint8Array ? p.file.byteLength : p.file.size;
		const body = feishuMultipart([
			['file_name', p.fileName],
			['parent_type', p.parentType],
			...(p.parentNode === undefined ? [] : ([['parent_node', p.parentNode]] as const)),
			['size', String(size)],
			...(p.extra === undefined ? [] : ([['extra', p.extra]] as const)),
			['file', { content: p.file, label, maxBytes: FEISHU_DRIVE_UPLOAD_LIMIT, filename: p.fileName }],
		]);
		const data = await this.transport.json(
			{ method: 'POST', ...feishuRoute('drive/v1/medias/upload_all'), ...body },
			{ ...options, retryOnInvalidToken: false },
		);
		return withString(data, 'file_token');
	}

	/**
	 * `POST drive/v1/files/upload_prepare`: start a multipart upload of `size` bytes into a folder (or under a wiki node,
	 * or over an existing file with `fileToken`, as {@link uploadFile}). Feishu answers with the transaction `upload_id`
	 * and its block plan (`block_size`, `block_num`), which the parts must follow.
	 */
	async prepareUpload(
		p: { folderToken?: string; wikiToken?: string; fileToken?: string; fileName: string; size: number },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { upload_id: string; block_size: number; block_num: number }> {
		const [[, parentType], [, parentNode]] = uploadParent(p);
		return this.#prepare(
			'drive/v1/files/upload_prepare',
			{
				file_name: p.fileName,
				parent_type: parentType,
				parent_node: parentNode,
				size: p.size,
				...(p.fileToken === undefined ? {} : { file_token: p.fileToken }),
			},
			p.size,
			options,
		);
	}

	/**
	 * `POST drive/v1/medias/upload_prepare`: start a multipart media upload, as {@link prepareUpload} for files.
	 * `parent_node` is always sent (lark-cli sends `""` for an import, which this endpoint requires); `extra` as given.
	 */
	async prepareMediaUpload(
		p: { parentType: string; parentNode?: string; extra?: string; fileName: string; size: number },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { upload_id: string; block_size: number; block_num: number }> {
		requireFeishuValue('parent_type', p.parentType);
		return this.#prepare(
			'drive/v1/medias/upload_prepare',
			{
				file_name: p.fileName,
				parent_type: p.parentType,
				parent_node: p.parentNode ?? '',
				size: p.size,
				...(p.extra === undefined ? {} : { extra: p.extra }),
			},
			p.size,
			options,
		);
	}

	async #prepare(
		route: 'drive/v1/files/upload_prepare' | 'drive/v1/medias/upload_prepare',
		json: FeishuRecord,
		size: number,
		options: FeishuCallOptions,
	): Promise<FeishuRecord & { upload_id: string; block_size: number; block_num: number }> {
		if (!Number.isSafeInteger(size) || size < 1 || size > FEISHU_DRIVE_MULTIPART_LIMIT)
			throw new FeishuOpenApiError('Feishu multipart upload size is out of range');
		const data = await this.transport.json(
			{ method: 'POST', ...feishuRoute(route), json },
			{ ...options, retryOnInvalidToken: false },
		);
		// The parts follow this plan exactly, so it must cover the file in blocks no larger than one part may be.
		const { upload_id: id, block_size: blockSize, block_num: blockNum } = data;
		const count = (value: unknown): value is number =>
			typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
		if (
			typeof id !== 'string' ||
			!id ||
			!count(blockSize) ||
			!count(blockNum) ||
			blockSize > FEISHU_DRIVE_UPLOAD_BLOCK ||
			blockNum !== Math.ceil(size / blockSize)
		)
			throw invalidResponse();
		return data as FeishuRecord & { upload_id: string; block_size: number; block_num: number };
	}

	/**
	 * `POST drive/v1/files/upload_part` (multipart form): block `seq` (from 0) of an upload, at most one 4 MiB block,
	 * replayed once with a fresh token after a token-invalid answer (it is idempotent by `seq`).
	 * `checksum` is the optional Adler-32 of the block (`feishuAdler32`); lark-cli sends none.
	 */
	async uploadPart(
		p: { uploadId: string; seq: number; file: FeishuUploadContent; checksum?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.#part('drive/v1/files/upload_part', p, options);
	}

	/** `POST drive/v1/medias/upload_part`: one block of a multipart media upload, as {@link uploadPart}. */
	async uploadMediaPart(
		p: { uploadId: string; seq: number; file: FeishuUploadContent; checksum?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.#part('drive/v1/medias/upload_part', p, options);
	}

	async #part(
		route: 'drive/v1/files/upload_part' | 'drive/v1/medias/upload_part',
		p: { uploadId: string; seq: number; file: FeishuUploadContent; checksum?: string },
		options: FeishuCallOptions,
	): Promise<FeishuRecord> {
		requireFeishuValue('upload_id', p.uploadId);
		if (!Number.isSafeInteger(p.seq) || p.seq < 0) throw new FeishuOpenApiError('Feishu upload part seq is invalid');
		const size = p.file instanceof Uint8Array ? p.file.byteLength : p.file.size;
		const body = feishuMultipart([
			['upload_id', p.uploadId],
			['seq', String(p.seq)],
			['size', String(size)],
			...(p.checksum === undefined ? [] : ([['checksum', p.checksum]] as const)),
			['file', { content: p.file, label: 'upload part', maxBytes: FEISHU_DRIVE_UPLOAD_BLOCK }],
		]);
		// Sending block `seq` again overwrites it, so a stale token is replaced and the part sent once more.
		return this.transport.json({ method: 'POST', ...feishuRoute(route), idempotent: true, ...body }, options);
	}

	/** `POST drive/v1/files/upload_finish`: complete an upload of `blockNum` parts; returns the new `file_token`. */
	async finishUpload(
		p: { uploadId: string; blockNum: number },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { file_token: string }> {
		return this.#finish('drive/v1/files/upload_finish', p, options);
	}

	/** `POST drive/v1/medias/upload_finish`: complete a multipart media upload; returns the media `file_token`. */
	async finishMediaUpload(
		p: { uploadId: string; blockNum: number },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { file_token: string }> {
		return this.#finish('drive/v1/medias/upload_finish', p, options);
	}

	async #finish(
		route: 'drive/v1/files/upload_finish' | 'drive/v1/medias/upload_finish',
		p: { uploadId: string; blockNum: number },
		options: FeishuCallOptions,
	): Promise<FeishuRecord & { file_token: string }> {
		requireFeishuValue('upload_id', p.uploadId);
		const data = await this.transport.json(
			{ method: 'POST', ...feishuRoute(route), json: { upload_id: p.uploadId, block_num: p.blockNum } },
			{ ...options, retryOnInvalidToken: false },
		);
		return withString(data, 'file_token');
	}

	/**
	 * `POST drive/v1/import_tasks`: import an uploaded media file (`parent_type: ccm_import_open`) as a new docx,
	 * sheet, Base or slides in a folder (`point.mount_key`; empty is the caller's root), as lark-cli `drive +import`.
	 * Returns the `ticket` to poll with {@link getImportTask}. Not idempotent: a rerun starts another import.
	 */
	async createImportTask(
		p: { fileExtension: string; fileToken: string; type: string; fileName?: string; folderToken?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { ticket: string }> {
		requireFeishuValue('file_token', p.fileToken);
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('drive/v1/import_tasks'),
				json: {
					file_extension: p.fileExtension,
					file_token: p.fileToken,
					type: p.type,
					file_name: p.fileName,
					point: { mount_type: 1, mount_key: p.folderToken ?? '' },
				},
			},
			{ ...options, retryOnInvalidToken: false },
		);
		return withString(data, 'ticket');
	}

	/** `GET drive/v1/import_tasks/{ticket}`: the import task (`result`: `job_status`, `token`, `url`, …). */
	async getImportTask(params: { ticket: string }, options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		return this.transport.json(
			{ method: 'GET', ...feishuRoute('drive/v1/import_tasks/{ticket}', { ticket: params.ticket }) },
			options,
		);
	}

	/**
	 * `POST drive/v1/export_tasks`: export a document, sheet, Base or slides as a file (`file_extension`), as lark-cli
	 * `drive +export`; `sub_id` picks one sheet or table for CSV. Returns the `ticket` to poll with {@link getExportTask}.
	 */
	async createExportTask(
		p: { token: string; type: string; fileExtension: string; subId?: string; onlySchema?: boolean },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { ticket: string }> {
		requireFeishuValue('token', p.token);
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('drive/v1/export_tasks'),
				json: {
					token: p.token,
					type: p.type,
					file_extension: p.fileExtension,
					sub_id: p.subId,
					only_schema: p.onlySchema,
				},
			},
			{ ...options, retryOnInvalidToken: false },
		);
		return withString(data, 'ticket');
	}

	/**
	 * `GET drive/v1/export_tasks/{ticket}?token=…`: the export task (`result`: `job_status`, `file_token`, `file_size`,
	 * …); `token` is the exported document's.
	 */
	async getExportTask(
		params: { ticket: string; token: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		requireFeishuValue('token', params.token);
		return this.transport.json(
			{
				method: 'GET',
				...feishuRoute('drive/v1/export_tasks/{ticket}', { ticket: params.ticket }),
				query: { token: params.token },
			},
			options,
		);
	}

	/** `GET drive/v1/export_tasks/file/{file_token}/download`: the exported file, bounded by `maxBytes`. */
	async downloadExport(
		params: { fileToken: string; maxBytes?: number },
		options: FeishuCallOptions = {},
	): Promise<FeishuResource> {
		return this.transport.download(
			{
				method: 'GET',
				...feishuRoute('drive/v1/export_tasks/file/{file_token}/download', { file_token: params.fileToken }),
			},
			params.maxBytes,
			options,
			true,
		);
	}

	/** `POST drive/v1/files/create_folder`: returns the new folder `token` and `url`. */
	async createFolder(
		params: { parentToken: string; name: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { token: string }> {
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('drive/v1/files/create_folder'),
				json: { name: params.name, folder_token: params.parentToken },
			},
			{ ...options, retryOnInvalidToken: false },
		);
		return withString(data, 'token');
	}

	/** `POST drive/v1/files/{file_token}/copy`: a synchronous copy; returns the new `file`. */
	async copyFile(
		params: { fileToken: string; type: string; folderToken: string; name: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { file: FeishuRecord }> {
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('drive/v1/files/{file_token}/copy', { file_token: params.fileToken }),
				json: { name: params.name, type: params.type, folder_token: params.folderToken },
			},
			{ ...options, retryOnInvalidToken: false },
		);
		return withRecord(data, 'file');
	}

	/** `POST drive/v1/files/{file_token}/move`: moving a folder may return a `task_id` to poll. */
	async moveFile(
		params: { fileToken: string; type: string; folderToken: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('drive/v1/files/{file_token}/move', { file_token: params.fileToken }),
				json: { type: params.type, folder_token: params.folderToken },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `DELETE drive/v1/files/{file_token}?type=…&async=true`: may return a `task_id` to poll. */
	async deleteFile(
		params: { fileToken: string; type: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'DELETE',
				...feishuRoute('drive/v1/files/{file_token}', { file_token: params.fileToken }),
				query: { type: params.type, async: true },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `GET drive/v1/files/task_check?task_id=…`: the status of an asynchronous move or delete. */
	async checkTask(
		params: { taskId: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { status: string }> {
		requireFeishuValue('task_id', params.taskId);
		const data = await this.transport.json(
			{ method: 'GET', ...feishuRoute('drive/v1/files/task_check'), query: { task_id: params.taskId } },
			options,
		);
		// Some responses wrap the status in `result`.
		return withString(isRecord(data.result) ? { ...data, status: data.result.status } : data, 'status');
	}

	/**
	 * `PATCH drive/v1/files/{file_token}?type=…` with `new_title`: rename a file, folder, online document or wiki node
	 * (a wiki node by its node token), as lark-cli `drive +update-title`. Feishu answers with an empty object.
	 */
	async renameFile(
		p: { fileToken: string; type: string; title: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		requireFeishuValue('type', p.type);
		return this.transport.json(
			{
				method: 'PATCH',
				...feishuRoute('drive/v1/files/{file_token}', { file_token: p.fileToken }),
				query: { type: p.type },
				json: { new_title: p.title },
			},
			options,
		);
	}

	/**
	 * `GET drive/v1/files/{file_token}/history?only_tag=true`: the versions of an uploaded file, newest first, as lark-cli
	 * `drive +version-history`; `cursor` (`last_edit_time` of the last item) reads on. Not a documented Feishu page.
	 */
	async listFileVersions(
		p: { fileToken: string; pageSize?: number; cursor?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'GET',
				...feishuRoute('drive/v1/files/{file_token}/history', { file_token: p.fileToken }),
				query: { only_tag: true, page_size: p.pageSize, last_edit_time: p.cursor },
			},
			options,
		);
	}

	/** `POST drive/v1/files/{file_token}/revert`: make a version the file's current content (lark-cli `+version-revert`). */
	async revertFileVersion(
		p: { fileToken: string; version: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		requireFeishuValue('version', p.version);
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('drive/v1/files/{file_token}/revert', { file_token: p.fileToken }),
				json: { version: p.version },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `POST drive/v1/files/{file_token}/version_del`: delete one version for good (lark-cli `+version-delete`). */
	async deleteFileVersion(
		p: { fileToken: string; version: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		requireFeishuValue('version', p.version);
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('drive/v1/files/{file_token}/version_del', { file_token: p.fileToken }),
				json: { version: p.version },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}
}

/**
 * Where an upload goes: a wiki node (`parent_type: wiki`) or a folder (`explorer`); with neither, the caller's root
 * folder (an empty `parent_node`), which a replacing upload sends as lark-cli does. Both at once is refused.
 */
function uploadParent(p: { folderToken?: string; wikiToken?: string }) {
	if (p.folderToken !== undefined && p.wikiToken !== undefined)
		throw new FeishuOpenApiError('Feishu upload takes a folder or a wiki node, not both');
	return p.wikiToken === undefined
		? ([
				['parent_type', 'explorer'],
				['parent_node', p.folderToken ?? ''],
			] as const)
		: ([
				['parent_type', 'wiki'],
				['parent_node', p.wikiToken],
			] as const);
}

/**
 * The Adler-32 checksum of a block as a decimal string, for Feishu's optional `upload_part` `checksum` field. The
 * commands follow lark-cli and do not send it until a real tenant confirms the expected form.
 */
export function feishuAdler32(bytes: Uint8Array): string {
	let a = 1;
	let b = 0;
	// 5552 is the largest run that cannot overflow before the modulo (zlib's NMAX).
	for (let start = 0; start < bytes.length; start += 5552) {
		const end = Math.min(start + 5552, bytes.length);
		for (let index = start; index < end; index++) {
			a += bytes[index]!;
			b += a;
		}
		a %= 65521;
		b %= 65521;
	}
	return String(((b << 16) | a) >>> 0);
}
