import { FEISHU_TOKEN_INVALID_CODES } from '@wener/client/feishu/server';
import { FeishuServiceError, FeishuServiceErrorCodes } from '../errors';
import type { FeishuServiceInputs, FeishuServiceOutputs } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import * as s from '../schema';
import {
	type FeishuBoundCall,
	type FeishuCallOptions,
	type FeishuFlowOptions,
	type FeishuFlowPorts,
	feishuAsRecord,
	feishuBindFlow,
	feishuCallTool,
	feishuSleep,
} from './bind';
import { type FeishuByteSource, feishuSameBytes } from './bytes';
import { type FeishuFlowPreview, feishuParseToolInput } from './plan';
import {
	FeishuFlowInputError,
	type FeishuFlowReport,
	feishuCallOutcome,
	feishuParseFlowInput,
	feishuProgressFailure,
} from './report';

/**
 * Uploading to Drive, as lark-cli `drive +upload` (and `drive +import`'s media upload): one request up to 20 MiB; above
 * that (or when forced) the three-step upload: `upload_prepare` returns the transaction and Feishu's block plan, every
 * block goes up as one `upload_part`, and `upload_finish` creates the file. Three kinds share it: a new file (in a
 * folder or under a wiki node), a replacing upload over an existing file (its own prepare, then the same parts and
 * finish), and media for a document or an import (`medias/upload_*`). The source is read one block at a time; a preview
 * only measures it.
 */

/** The tools of each upload kind: the single request, then the three multipart steps. */
export const FEISHU_DRIVE_UPLOAD_KINDS = {
	file: {
		whole: 'uploadDriveFile',
		prepare: 'prepareDriveUpload',
		part: 'uploadDriveFilePart',
		finish: 'finishDriveUpload',
	},
	replace: {
		whole: 'replaceDriveFile',
		prepare: 'prepareDriveReplace',
		part: 'uploadDriveFilePart',
		finish: 'finishDriveUpload',
	},
	media: {
		whole: 'uploadDriveMedia',
		prepare: 'prepareDriveMediaUpload',
		part: 'uploadDriveMediaPart',
		finish: 'finishDriveMediaUpload',
	},
} as const;
export type FeishuDriveUploadKind = keyof typeof FEISHU_DRIVE_UPLOAD_KINDS;
type Kind = (typeof FEISHU_DRIVE_UPLOAD_KINDS)[FeishuDriveUploadKind];
type Tool = Kind[keyof Kind];
/** What each kind's failure says was (not) left behind. */
const OUTCOME: Record<FeishuDriveUploadKind, { none: string; maybe: string }> = {
	file: {
		none: 'no file was created',
		maybe: 'the file may have been created, check the folder before uploading again',
	},
	replace: {
		none: 'the file was not replaced',
		maybe: "the file may have been replaced, check the file's versions before uploading again",
	},
	media: {
		none: 'no media was uploaded',
		maybe: 'the media may have been uploaded; its token is unknown, upload again',
	},
};
const MIB = 1024 * 1024;
/** A part is sent at most this many times; lark-cli sends each once. */
const PART_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [1_000, 3_000];
/**
 * Feishu's request-frequency limit (`99991400`): a part refused for it is retried like a transient failure, as is a
 * part refused for a stale token (`FEISHU_TOKEN_INVALID_CODES`): the client drops that token, so the next attempt
 * takes a fresh one.
 */
const RATE_LIMITED = 99991400;
/** Progress lines per upload, at most. */
const PROGRESS_LINES = 20;
const PLACEHOLDER = '<upload_id from step 1>';

const parse = <T extends Tool>(tool: T, input: unknown) => feishuParseToolInput(tool, input as FeishuServiceInputs[T]);

/** The single request a tool's preview describes. */
async function previewOf(service: IFeishuService, tool: Tool, input: unknown, options: FeishuCallOptions) {
	const output = feishuAsRecord(await feishuCallTool(service, tool, input, options));
	if (!Array.isArray(output.requests) || output.requests.length !== 1)
		throw new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Invalid Feishu preview');
	return feishuAsRecord(output.requests[0]);
}

/** A short, safe prefix of the transaction ID for a message, or nothing. */
const uploadLabel = (id: string) => (/^[A-Za-z0-9]{6}/u.test(id) ? ` ${id.slice(0, 6)}…` : '');

/** A part (or the last step) refused for a local reason, before anything was sent. */
const localStop = (message: string) =>
	new FeishuServiceError(FeishuServiceErrorCodes.InvalidInput, message, { dispatched: false });

/** A part worth sending again: a result that may not have arrived, a rate limit, or a token Feishu just rejected. */
function transient(error: unknown): boolean {
	if (feishuCallOutcome(error) === 'unknown') return true;
	if (!(error instanceof FeishuServiceError) || error.platformCode === undefined) return false;
	return error.platformCode === RATE_LIMITED || FEISHU_TOKEN_INVALID_CODES.has(error.platformCode);
}

/** Where a new file goes: a folder or a wiki node (exactly one), and its name. */
export type FeishuDriveUploadTarget = { folderToken?: string; wikiToken?: string; fileName: string };
/** The file a replacing upload replaces, and the name it takes. */
export type FeishuDriveReplaceTarget = { fileToken: string; fileName: string };
/** A media mount point (`parent_type`, `parent_node`, `extra`) and the media's name. */
export type FeishuDriveMediaTarget = Pick<
	Extract<FeishuServiceInputs['uploadDriveMedia'], { file: Uint8Array }>,
	'parentType' | 'parentNode' | 'extra' | 'fileName'
>;
/** A multipart request's kind and its target (the prepare input without the size). */
export type FeishuDriveMultipartTarget =
	| { kind?: 'file'; target: FeishuDriveUploadTarget }
	| { kind: 'replace'; target: FeishuDriveReplaceTarget }
	| { kind: 'media'; target: FeishuDriveMediaTarget };
export type FeishuDriveMultipartResult = Extract<FeishuServiceOutputs['finishDriveUpload'], { file_token: string }> & {
	multipart: { size: number; blocks: number };
};

/** The report of a multipart upload that stopped: the transaction and the parts sent, for a resume or a check. */
function multipartReport(
	tools: Kind,
	uploadId: string,
	blocks: number,
	sent: number,
	failing: { tool: Tool; label: string; outcome: FeishuFlowReport['steps'][number]['outcome'] } | undefined,
	status: FeishuFlowReport['status'],
): FeishuFlowReport {
	return {
		status,
		steps: [
			{ tool: tools.prepare, outcome: 'done', produced: { upload_id: uploadId } },
			...Array.from({ length: sent }, (_, seq) => ({
				tool: tools.part,
				label: `part ${seq + 1} of ${blocks}`,
				outcome: 'done' as const,
			})),
			...(failing ? [failing] : []),
			...(failing?.tool === tools.finish ? [] : [{ tool: tools.finish, outcome: 'not-sent' as const }]),
		],
		detail: { upload_id: uploadId, sent: Array.from({ length: sent }, (_, seq) => seq) },
	};
}

/**
 * The multipart run over an opened source, its calls bound (`call`). Parts go in order, and each part is retried a
 * few times after a transient failure (it is idempotent by `seq`). Every block must be read in full, and the source
 * must be in the same state right before `upload_finish` (when it can tell); otherwise the upload stops without
 * finishing. No file exists until `upload_finish` succeeds, so a failure before it leaves nothing behind (its report
 * names the transaction and the parts sent); once `upload_finish` has been sent, a failure or a cancellation may have
 * created the file and is reported as unconfirmed.
 */
export async function feishuDriveMultipart(
	service: IFeishuService,
	request: FeishuDriveMultipartTarget & { source: FeishuByteSource; label?: string },
	call: FeishuBoundCall,
	ports: FeishuFlowPorts = {},
): Promise<FeishuDriveMultipartResult> {
	const { target, source, label = 'drive upload' } = request;
	const kind = request.kind ?? 'file';
	const tools: Kind = FEISHU_DRIVE_UPLOAD_KINDS[kind];
	const { none, maybe } = OUTCOME[kind];
	const { signal } = call;
	const size = source.size;
	const progress = (message: string, done?: number, total?: number) =>
		ports.progress?.({ message, ...(done === undefined ? {} : { done, total }) });
	// The service validates each input as it arrives; the previews are checked up front instead.
	const prepared = (await feishuCallTool(
		service,
		tools.prepare,
		{ ...target, size },
		call,
	)) as FeishuServiceOutputs['prepareDriveUpload'];
	if (!('upload_id' in prepared))
		throw new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Invalid Feishu upload plan');
	const { upload_id: uploadId, block_size: blockSize, block_num: blocks } = prepared;
	const every = Math.max(1, Math.ceil(blocks / PROGRESS_LINES));
	progress(`Feishu ${label}: ${size} bytes in ${blocks} parts`, 0, blocks);
	const stopped = (part: number, error: unknown) =>
		feishuProgressFailure(
			`Feishu ${label} failed at part ${part} of ${blocks}`,
			error,
			`; ${none}, and the parts already sent are dropped with the unfinished upload`,
			multipartReport(
				tools,
				uploadId,
				blocks,
				part - 1,
				{
					tool: tools.part,
					label: `part ${part} of ${blocks}`,
					outcome: feishuCallOutcome(error),
				},
				'partial',
			),
		);
	for (let seq = 0; seq < blocks; seq++) {
		const offset = seq * blockSize;
		const length = Math.min(blockSize, size - offset);
		let bytes: Uint8Array;
		try {
			bytes = await source.read(offset, length, { signal });
		} catch (error) {
			signal?.throwIfAborted();
			if (!(error instanceof FeishuFlowInputError)) throw error;
			throw new FeishuFlowInputError(`${error.message} at part ${seq + 1} of ${blocks}; ${none}`);
		}
		if (bytes.byteLength !== length) throw stopped(seq + 1, localStop('the file changed during the upload'));
		for (let attempt = 1; ; attempt++) {
			try {
				await feishuCallTool(service, tools.part, { uploadId, seq, file: bytes }, call);
				break;
			} catch (error) {
				signal?.throwIfAborted();
				if (!transient(error) || attempt >= PART_ATTEMPTS) throw stopped(seq + 1, error);
				progress(
					`Feishu ${label}: part ${seq + 1} of ${blocks} failed; retrying (attempt ${attempt + 1} of ${PART_ATTEMPTS})`,
				);
				await feishuSleep(RETRY_DELAYS_MS[attempt - 1]!, signal);
			}
		}
		if ((seq + 1) % every === 0 || seq + 1 === blocks)
			progress(
				`Feishu ${label}: sent part ${seq + 1} of ${blocks} (${Math.floor(((seq + 1) * 100) / blocks)}%)`,
				seq + 1,
				blocks,
			);
	}
	// The parts must match one state of the source: an append, a truncation or a rewrite in place since the start
	// (a new size or version) stops here, and without upload_finish nothing is created.
	if (source.stat && !feishuSameBytes(await source.stat({ signal }), source))
		throw feishuProgressFailure(
			`Feishu ${label} stopped before its last step (upload_finish)`,
			localStop('the file changed during the upload'),
			`; ${none}`,
			multipartReport(
				tools,
				uploadId,
				blocks,
				blocks,
				{ tool: tools.finish, label: 'upload_finish', outcome: 'not-sent' },
				'partial',
			),
		);
	// A cancellation up to here is plain: nothing was finished.
	signal?.throwIfAborted();
	let finished: FeishuServiceOutputs['finishDriveUpload'];
	try {
		finished = (await feishuCallTool(
			service,
			tools.finish,
			{ uploadId, blockNum: blocks },
			call,
		)) as FeishuServiceOutputs['finishDriveUpload'];
	} catch (error) {
		if (feishuCallOutcome(error) === 'not-sent' && !signal?.aborted)
			throw feishuProgressFailure(
				`Feishu ${label} did not send its last step (upload_finish)`,
				error,
				`; ${none}`,
				multipartReport(
					tools,
					uploadId,
					blocks,
					blocks,
					{ tool: tools.finish, label: 'upload_finish', outcome: 'not-sent' },
					'partial',
				),
			);
		// Sent, or cancelled while it may have been in flight: the file may exist.
		const cause =
			error instanceof FeishuServiceError
				? undefined
				: signal?.aborted
					? 'cancelled while it was being sent'
					: undefined;
		throw feishuProgressFailure(
			`Feishu ${label} could not confirm its last step (upload_finish) of upload${uploadLabel(uploadId)}${cause ? `: ${cause}` : ''}`,
			error,
			`; ${maybe}`,
			multipartReport(
				tools,
				uploadId,
				blocks,
				blocks,
				{ tool: tools.finish, label: 'upload_finish', outcome: 'unknown' },
				'unknown',
			),
		);
	}
	if (!('file_token' in finished))
		throw new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Invalid Feishu upload result');
	return { ...finished, multipart: { size, blocks } };
}

/** The multipart preview: the three requests, the part request standing for every block. Nothing is read or sent. */
export function feishuDriveMultipartPreview(request: FeishuDriveMultipartTarget, size: number) {
	const tools: Kind = FEISHU_DRIVE_UPLOAD_KINDS[request.kind ?? 'file'];
	const blocks = Math.ceil(size / s.FEISHU_DRIVE_UPLOAD_BLOCK);
	const prepare = parse(tools.prepare, { ...request.target, size, dryRun: true });
	const part = parse(tools.part, {
		uploadId: PLACEHOLDER,
		seq: 0,
		dryRun: true,
		byteLength: Math.min(size, s.FEISHU_DRIVE_UPLOAD_BLOCK),
	});
	const finish = parse(tools.finish, { uploadId: PLACEHOLDER, blockNum: blocks, dryRun: true });
	const uses = ['upload_id from step 1'];
	return async (service: IFeishuService, options: FeishuCallOptions): Promise<FeishuFlowPreview> => ({
		dryRun: true,
		multipart: { size, blockSize: s.FEISHU_DRIVE_UPLOAD_BLOCK, blocks },
		requests: [
			await previewOf(service, tools.prepare, prepare, options),
			{ ...(await previewOf(service, tools.part, part, options)), uses, repeat: blocks },
			{ ...(await previewOf(service, tools.finish, finish, options)), uses },
		],
	});
}

/** Whether a source of `size` bytes goes up in parts: above 20 MiB, or when forced. */
export const feishuDriveUploadMultipart = (size: number, forced = false) =>
	forced || size > s.FEISHU_DRIVE_UPLOAD_LIMIT;

/** A source size a Drive upload takes: 1 byte to 2 GiB; `label` names it in the refusal. */
export function feishuCheckDriveUploadSize(size: number, label: string) {
	if (size === 0) throw new FeishuFlowInputError(`${label} must not be empty`);
	if (size > s.FEISHU_DRIVE_MULTIPART_LIMIT)
		throw new FeishuFlowInputError(`${label} exceeds ${s.FEISHU_DRIVE_MULTIPART_LIMIT / 1024 / MIB} GiB`);
}

/**
 * Run one upload of any kind from a byte source: a single request up to 20 MiB, above that (or with `forced`) in
 * parts, every call bound to one caller when it takes more than one. A dry run previews it without reading content.
 */
async function feishuDriveUpload(
	service: IFeishuService,
	request: FeishuDriveMultipartTarget & { source: FeishuByteSource; forced?: boolean; label: string },
	options: FeishuFlowOptions,
): Promise<unknown> {
	const { source, forced, label } = request;
	const tools: Kind = FEISHU_DRIVE_UPLOAD_KINDS[request.kind ?? 'file'];
	const size = source.size;
	feishuCheckDriveUploadSize(size, label);
	const multipart = feishuDriveUploadMultipart(size, forced);
	const plain = { signal: options.signal, ...(options.identity === undefined ? {} : { identity: options.identity }) };
	if (options.dryRun) {
		if (multipart) return feishuDriveMultipartPreview(request, size)(service, plain);
		const preview = parse(tools.whole, { ...request.target, dryRun: true, byteLength: size });
		return feishuAsRecord(await feishuCallTool(service, tools.whole, preview, plain)) as FeishuFlowPreview;
	}
	if (multipart)
		return feishuDriveMultipart(service, { ...request, label }, await feishuBindFlow(service, options), options.ports);
	const whole = await source.read(0, size, { signal: options.signal });
	if (
		whole.byteLength !== size ||
		(source.stat && !feishuSameBytes(await source.stat({ signal: options.signal }), source))
	)
		throw new FeishuFlowInputError(`The ${label} file changed while it was read; nothing was uploaded`);
	const call = options.principal === undefined ? plain : await feishuBindFlow(service, options);
	return feishuCallTool(service, tools.whole, parse(tools.whole, { ...request.target, file: whole }), call);
}

/** The read a replacing upload without a name makes first, as a preview lists it. */
export const FEISHU_DRIVE_NAME_READ = { method: 'POST', path: '/open-apis/drive/v1/metas/batch_query' } as const;

/** The read a replacing upload with an expected version makes first, as a preview lists it. */
export const FEISHU_DRIVE_VERSION_READ = {
	method: 'GET',
	path: '/open-apis/drive/v1/files/{file_token}/history',
} as const;

/**
 * Refuse a replacing upload when the file's newest version is not the one expected (a change since the caller read
 * it). The check is a read right before the first write; Feishu has no conditional upload, so a change landing in
 * between is still replaced (it stays in the version history).
 */
export async function feishuCheckDriveFileVersion(
	service: IFeishuService,
	request: { fileToken: string; expected: string },
	call: FeishuBoundCall,
): Promise<void> {
	const items = feishuAsRecord(
		await feishuCallTool(service, 'listDriveFileVersions', { fileToken: request.fileToken, pageSize: 1 }, call),
	).items;
	const version = feishuAsRecord(Array.isArray(items) ? items[0] : undefined).version;
	const current = typeof version === 'string' || typeof version === 'number' ? String(version) : '';
	if (!/^\d{1,19}$/u.test(current))
		throw new FeishuFlowInputError("The file's current version could not be read; nothing was replaced");
	if (current !== request.expected)
		throw new FeishuServiceError(
			FeishuServiceErrorCodes.OperationFailed,
			`The file changed: its newest version is ${current}, not the expected ${request.expected}; nothing was replaced`,
			{ dispatched: false },
		);
}

/** An uploaded file's current name (its metadata title), for a replacing upload that keeps it. */
export async function feishuCurrentFileName(
	service: IFeishuService,
	fileToken: string,
	call: FeishuBoundCall,
): Promise<string> {
	const metas = feishuAsRecord(
		await feishuCallTool(service, 'batchGetDriveMetadata', { files: [{ token: fileToken, type: 'file' }] }, call),
	).metas;
	const title = feishuAsRecord(Array.isArray(metas) ? metas[0] : undefined).title;
	const name = typeof title === 'string' ? title.trim() : '';
	if (!name || name.length > 255 || /[\\/]/u.test(name))
		throw new FeishuFlowInputError('The current file name could not be read; give the file name to replace it');
	return name;
}

export interface FeishuUploadDriveFileInput {
	source: FeishuByteSource;
	/** The file's name: required for a new file; a replacing upload keeps the current name when it is omitted. */
	fileName?: string;
	/** The destination folder of a new file; give it, or `wikiToken`. */
	folderToken?: string;
	/** The wiki node a new file goes under (as a child node). */
	wikiToken?: string;
	/**
	 * Replace this uploaded file's content in place instead of creating a file (a high-risk write: Feishu keeps the
	 * file token and adds a version); `folderToken` and `wikiToken` do not apply.
	 */
	fileToken?: string;
	/** Upload in parts even at 20 MiB or less. */
	multipart?: boolean;
	/**
	 * With `fileToken`: replace only while the file's newest version is this one (`listDriveFileVersions`), checked
	 * right before the first write.
	 */
	ifVersion?: string;
}

export type FeishuUploadDriveFileResult =
	| Extract<FeishuServiceOutputs['uploadDriveFile'], { file_token: string }>
	| FeishuDriveMultipartResult;

/**
 * Upload a Drive file from a byte source: a new file in a folder or under a wiki node, or with `fileToken` new content
 * for an existing file. Up to 20 MiB in one request, above that (or with `multipart`) in parts, every call bound to one
 * caller; progress goes to `ports.progress`. A part upload that stops throws a {@link FeishuFlowError} whose report
 * names the transaction and the parts sent (`detail.upload_id`, `detail.sent`; whether Feishu accepts a resumed
 * transaction is not verified, so a retry starts over). A dry run previews the requests without reading any content.
 */
export async function feishuUploadDriveFile(
	service: IFeishuService,
	input: FeishuUploadDriveFileInput,
	options: FeishuFlowOptions = {},
): Promise<FeishuUploadDriveFileResult | FeishuFlowPreview> {
	const { source, multipart: forced, fileToken, ifVersion, ...rest } = input;
	const label = 'drive upload';
	if (ifVersion !== undefined && (fileToken === undefined || !/^\d{1,19}$/u.test(ifVersion)))
		throw new FeishuFlowInputError('An expected version applies to a replacing upload and is a version number');
	if (fileToken !== undefined) {
		if (rest.folderToken !== undefined || rest.wikiToken !== undefined)
			throw new FeishuFlowInputError('A replacing upload keeps the file where it is; give no folder or wiki node');
		// The file token and any given name are checked before anything is read or sent.
		const checked = feishuParseFlowInput(s.FeishuReplaceDriveFileTargetSchema, {
			fileToken,
			fileName: rest.fileName ?? 'current-name',
		});
		feishuCheckDriveUploadSize(source.size, label);
		let fileName = rest.fileName;
		let bound = options;
		// Without a name the file keeps its own, read first as the caller every later call is bound to. A preview reads
		// nothing and lists the read instead.
		const reads = [
			...(ifVersion === undefined ? [] : [FEISHU_DRIVE_VERSION_READ]),
			...(fileName === undefined ? [FEISHU_DRIVE_NAME_READ] : []),
		];
		if (options.dryRun) {
			const preview = (await feishuDriveUpload(
				service,
				{ kind: 'replace', target: checked, source, forced, label },
				options,
			)) as FeishuFlowPreview;
			return reads.length ? { ...preview, reads } : preview;
		}
		if (reads.length) {
			const call = await feishuBindFlow(service, options);
			bound = { ...options, principal: call.context.principal };
			if (ifVersion !== undefined) await feishuCheckDriveFileVersion(service, { fileToken, expected: ifVersion }, call);
			fileName ??= await feishuCurrentFileName(service, fileToken, call);
		}
		const target = { fileToken: checked.fileToken, fileName: fileName ?? checked.fileName };
		return (await feishuDriveUpload(
			service,
			{ kind: 'replace', target, source, forced, label },
			bound,
		)) as FeishuUploadDriveFileResult;
	}
	const target = feishuParseFlowInput(s.FeishuUploadDriveFileTargetSchema, rest) as FeishuDriveUploadTarget;
	return (await feishuDriveUpload(service, { target, source, forced, label }, options)) as FeishuUploadDriveFileResult;
}

export interface FeishuUploadDriveMediaInput extends FeishuDriveMediaTarget {
	source: FeishuByteSource;
	/** Upload in parts even at 20 MiB or less. */
	multipart?: boolean;
}

/**
 * Upload media to a mount point (a document's image or file block, a sheet, a Base, an import) from a byte source: up
 * to 20 MiB in one `medias/upload_all`, above that (or with `multipart`) in parts. Returns the media `file_token`, which
 * a later step places. A dry run previews it without reading content.
 */
export async function feishuUploadDriveMedia(
	service: IFeishuService,
	input: FeishuUploadDriveMediaInput,
	options: FeishuFlowOptions = {},
): Promise<FeishuUploadDriveFileResult | FeishuFlowPreview> {
	const { source, multipart: forced, ...rest } = input;
	const target = feishuParseFlowInput(s.FeishuUploadDriveMediaTargetSchema, rest) as FeishuDriveMediaTarget;
	return (await feishuDriveUpload(
		service,
		{ kind: 'media', target, source, forced, label: 'drive media upload' },
		options,
	)) as FeishuUploadDriveFileResult;
}

const toolsOf = (kind: Kind) => [kind.whole, kind.prepare, kind.part, kind.finish] as const;
const multipartOf = (kind: Kind) => [kind.prepare, kind.part, kind.finish] as const;
export const FEISHU_DRIVE_UPLOAD_TOOLS = toolsOf(FEISHU_DRIVE_UPLOAD_KINDS.file);
export const FEISHU_DRIVE_MULTIPART_TOOLS = multipartOf(FEISHU_DRIVE_UPLOAD_KINDS.file);
/** A replacing upload, with the reads before it: the expected version and the current name. */
export const FEISHU_DRIVE_REPLACE_TOOLS = [
	'listDriveFileVersions',
	'batchGetDriveMetadata',
	...toolsOf(FEISHU_DRIVE_UPLOAD_KINDS.replace),
] as const;
export const FEISHU_DRIVE_REPLACE_MULTIPART_TOOLS = multipartOf(FEISHU_DRIVE_UPLOAD_KINDS.replace);
export const FEISHU_DRIVE_MEDIA_TOOLS = toolsOf(FEISHU_DRIVE_UPLOAD_KINDS.media);
export const FEISHU_DRIVE_MEDIA_MULTIPART_TOOLS = multipartOf(FEISHU_DRIVE_UPLOAD_KINDS.media);
