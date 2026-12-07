import { z } from 'zod';
import { FeishuServiceErrorCodes } from '../errors';
import type { FeishuServiceInputs, FeishuServiceOutputs } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import * as s from '../schema';
import { type FeishuFlowOptions, feishuAsRecord, feishuBindCaller, feishuBindFlow, feishuCallTool } from './bind';
import type { FeishuByteSource } from './bytes';
import { feishuDriveMultipart, feishuDriveMultipartPreview, feishuDriveUploadMultipart } from './drive-upload';
import { type FeishuFlowPreview, feishuRunPlan, feishuStep } from './plan';
import {
	FeishuFlowError,
	FeishuFlowInputError,
	feishuCallOutcome,
	feishuParseFlowInput,
	feishuProgressFailure,
} from './report';
import { type FeishuWaitResult, feishuCheckWait, feishuWaitTask } from './wait';

/**
 * Drive imports and exports as flows: an import uploads the source to the import mount point (`ccm_import_open`),
 * creates the import task and waits for the new document; an export creates the export task, waits for the file and
 * downloads its bytes. Each runs as one caller; a wait that runs out answers `unknown` with the ticket to check later.
 */

const MIB = 1024 * 1024;
const TOKEN = z.string().regex(/^[A-Za-z0-9_-]{1,256}$/u);
type Wait = { attempts?: number; intervalMs?: number; maxIntervalMs?: number };

export interface FeishuImportDriveFileInput {
	source: FeishuByteSource;
	/** The source file name; its extension names the format unless `fileExtension` does. */
	fileName: string;
	fileExtension?: z.output<typeof s.FeishuDriveImportExtensionSchema>;
	/** What it becomes: `docx`, `sheet`, `bitable` or `slides` (the extension decides which are possible). */
	type: z.output<typeof s.FeishuDriveImportTypeSchema>;
	/** The new document's name; the file name when omitted. */
	name?: string;
	/** Destination folder; the caller's root when omitted. */
	folderToken?: string;
	/** Wait for the task, with these overrides (the default); `false` returns once the task is created. */
	wait?: Wait | false;
	/** Upload the source in parts even at 20 MiB or less. */
	multipart?: boolean;
}

export interface FeishuImportDriveFileResult {
	/** Where the task stands: `started` when not waited for, else as {@link FeishuWaitResult}. */
	status: FeishuWaitResult['status'] | 'started';
	/** The ticket, to check later (`feishuWaitTask` kind `import`). */
	id: string;
	/** Status reads made (0 when not waited for). */
	checks: number;
	/** The last status read. */
	result?: unknown;
	/** The uploaded media token the task imported. */
	fileToken: string;
	ticket: string;
	/** The new document, once done. */
	token?: string;
	url?: string;
}

/**
 * The largest source each format imports, as lark-cli `driveImportFileSizeLimit` (CSV into a Base takes more than into
 * a sheet); within the 2 GiB multipart bound.
 */
const IMPORT_LIMIT_MIB: Record<z.output<typeof s.FeishuDriveImportExtensionSchema>, number> = {
	docx: 600,
	doc: 600,
	pptx: 500,
	xlsx: 800,
	csv: 20,
	txt: 20,
	md: 20,
	mark: 20,
	markdown: 20,
	html: 20,
	xls: 20,
	base: 20,
};
export function feishuDriveImportLimit(
	extension: z.output<typeof s.FeishuDriveImportExtensionSchema>,
	type: z.output<typeof s.FeishuDriveImportTypeSchema>,
): number {
	return (extension === 'csv' && type === 'bitable' ? 100 : IMPORT_LIMIT_MIB[extension]) * MIB;
}

/**
 * Import a file as a new Docx, sheet, Base or slides: the source goes to the import mount point (`ccm_import_open`)
 * with the format in `extra` (in one request up to 20 MiB, above that in parts), the import task is created, and the
 * flow waits for it unless `wait` is `false`. Each format has its own size limit ({@link feishuDriveImportLimit}). When
 * the task cannot be created after the upload, the {@link FeishuFlowError} report names the uploaded media token. A dry
 * run previews the upload and the task, reading no content.
 */
export async function feishuImportDriveFile(
	service: IFeishuService,
	input: FeishuImportDriveFileInput,
	options: FeishuFlowOptions = {},
): Promise<FeishuImportDriveFileResult | FeishuFlowPreview> {
	const { source, fileName } = input;
	const extension = feishuParseFlowInput(
		s.FeishuDriveImportExtensionSchema,
		input.fileExtension ?? fileName.split('.').at(-1)?.toLowerCase(),
	);
	const type = feishuParseFlowInput(s.FeishuDriveImportTypeSchema, input.type);
	// The task and the wait are checked before anything is uploaded.
	const task = (fileToken: string) =>
		feishuParseFlowInput(s.FeishuCreateDriveImportTaskInputSchema, {
			fileToken,
			fileExtension: extension,
			type,
			...(input.name ? { fileName: input.name } : {}),
			...(input.folderToken ? { folderToken: input.folderToken } : {}),
		});
	task('placeholder');
	if (input.wait !== false) feishuCheckWait(input.wait ?? {});
	const size = source.size;
	if (size < 1) throw new FeishuFlowInputError('The import source must not be empty');
	const limit = feishuDriveImportLimit(extension, type);
	if (size > limit)
		throw new FeishuFlowInputError(`A .${extension} import into ${type} takes at most ${limit / MIB} MiB`);
	const dryRun = options.dryRun === true;
	const target = {
		parentType: 'ccm_import_open' as const,
		fileName,
		extra: JSON.stringify({ obj_type: type, file_extension: extension }),
	};
	const multipart = feishuDriveUploadMultipart(size, input.multipart);
	if (multipart) return importInParts(service, { input, task, target, multipart: true }, options);
	const steps = [
		feishuStep({
			tool: 'uploadDriveMedia',
			label: 'upload the source',
			// The source is read right before its upload, never while the plan is checked.
			deferInput: !dryRun,
			input: async (): Promise<FeishuServiceInputs['uploadDriveMedia']> => {
				if (dryRun) return { ...target, dryRun: true, byteLength: size };
				const file = await source.read(0, size, { signal: options.signal });
				if (file.byteLength !== size)
					throw new FeishuFlowInputError('The import source changed while it was read; nothing was uploaded');
				return { ...target, file };
			},
			produces: {
				name: 'file_token',
				format: TOKEN,
				read: (output) => feishuAsRecord(output).file_token,
				placeholder: 'placeholder_file_token',
			},
		}),
		feishuStep({
			tool: 'createDriveImportTask',
			label: 'create the import task',
			uses: ['file_token'],
			input: (values) => task(values.file_token!),
			produces: {
				name: 'ticket',
				format: TOKEN,
				read: (output) => feishuAsRecord(output).ticket,
				placeholder: 'placeholder',
			},
		}),
	];
	const tools = ['uploadDriveMedia', 'createDriveImportTask'] as const;
	if (dryRun) return (await feishuRunPlan(service, 'drive import', steps, tools, options)) as FeishuFlowPreview;
	const principal = (await feishuBindCaller(service, options)).context.principal;
	const created = feishuAsRecord(
		await feishuRunPlan(service, 'drive import', steps, tools, { ...options, principal }),
	) as { ticket: string; steps: { produced?: Record<string, string> }[] };
	const fileToken = created.steps[0]!.produced!.file_token!;
	return importWait(service, { fileToken, ticket: created.ticket, wait: input.wait }, { ...options, principal });
}

/** An import whose source goes up in parts: the media multipart run, then the task, as one caller. */
async function importInParts(
	service: IFeishuService,
	request: {
		input: FeishuImportDriveFileInput;
		task: (fileToken: string) => FeishuServiceInputs['createDriveImportTask'];
		target: { parentType: 'ccm_import_open'; fileName: string; extra: string };
		multipart: true;
	},
	options: FeishuFlowOptions,
): Promise<FeishuImportDriveFileResult | FeishuFlowPreview> {
	const { input, task, target } = request;
	const size = input.source.size;
	const label = 'drive import';
	if (options.dryRun) {
		const plain = { signal: options.signal, ...(options.identity === undefined ? {} : { identity: options.identity }) };
		const parts = await feishuDriveMultipartPreview({ kind: 'media', target }, size)(service, plain);
		const created = feishuAsRecord(
			await feishuCallTool(
				service,
				'createDriveImportTask',
				{ ...task('placeholder_file_token'), dryRun: true },
				plain,
			),
		);
		const requests = Array.isArray(created.requests) ? created.requests : [];
		return {
			...parts,
			requests: [
				...parts.requests,
				...requests.map((entry) => ({ ...feishuAsRecord(entry), uses: ['file_token from step 3'] })),
			],
		};
	}
	const call = await feishuBindFlow(service, options);
	const uploaded = await feishuDriveMultipart(
		service,
		{ kind: 'media', target, source: input.source, label },
		call,
		options.ports,
	);
	const fileToken = TOKEN.safeParse(uploaded.file_token).data;
	const media = { tool: 'finishDriveMediaUpload' as const, outcome: 'done' as const };
	if (fileToken === undefined)
		throw new FeishuFlowError(
			FeishuServiceErrorCodes.OperationFailed,
			`Feishu ${label} uploaded the source but answered with a media token that cannot be used; no task was created`,
			{ status: 'partial', steps: [media, { tool: 'createDriveImportTask', outcome: 'not-sent' }] },
		);
	let ticket: string | undefined;
	try {
		ticket = TOKEN.safeParse(
			feishuAsRecord(await feishuCallTool(service, 'createDriveImportTask', task(fileToken), call)).ticket,
		).data;
	} catch (error) {
		call.signal?.throwIfAborted();
		const outcome = feishuCallOutcome(error);
		throw feishuProgressFailure(
			`Feishu ${label} uploaded the source as media ${fileToken} but ${outcome === 'unknown' ? 'could not confirm' : 'failed to create'} the import task`,
			error,
			'',
			{
				status: outcome === 'unknown' ? 'unknown' : 'partial',
				steps: [
					{ ...media, produced: { file_token: fileToken } },
					{ tool: 'createDriveImportTask', outcome },
				],
				detail: { file_token: fileToken },
			},
		);
	}
	if (ticket === undefined)
		throw new FeishuFlowError(
			FeishuServiceErrorCodes.OperationFailed,
			`Feishu ${label} created the import task of media ${fileToken} but answered with a ticket that cannot be used`,
			{
				status: 'unknown',
				steps: [
					{ ...media, produced: { file_token: fileToken } },
					{ tool: 'createDriveImportTask', outcome: 'unknown' },
				],
				detail: { file_token: fileToken },
			},
		);
	return importWait(
		service,
		{ fileToken, ticket, wait: input.wait },
		{ ...options, principal: call.context.principal },
	);
}

/** After the task is created: return it as started, or wait for it as the bound caller. */
async function importWait(
	service: IFeishuService,
	request: { fileToken: string; ticket: string; wait: Wait | false | undefined },
	options: FeishuFlowOptions,
): Promise<FeishuImportDriveFileResult> {
	const { fileToken, ticket, wait } = request;
	if (wait === false) return { status: 'started', id: ticket, checks: 0, fileToken, ticket };
	const waited = await feishuWaitTask(service, { kind: 'import', id: ticket, ...wait }, options);
	const result = feishuAsRecord(feishuAsRecord(waited.result).result);
	return {
		...waited,
		fileToken,
		ticket,
		...(waited.status === 'done' && typeof result.token === 'string' ? { token: result.token } : {}),
		...(waited.status === 'done' && typeof result.url === 'string' ? { url: result.url } : {}),
	};
}

export type FeishuExportDriveFileInput = FeishuServiceInputs['createDriveExportTask'] & {
	/** The largest file downloaded (default and at most the Drive download bound). */
	maxBytes?: number;
	wait?: Wait;
};

export type FeishuExportDriveFileResult = FeishuWaitResult & {
	ticket: string;
	/** The exported file, once done. */
	file?: { fileToken: string; fileName?: string; contentType?: string; byteLength: number };
	/** The exported bytes, once done; one chunk, bounded by `maxBytes`. */
	data?: AsyncIterable<Uint8Array>;
};

/**
 * Export a document, sheet, Base or slides as a file: create the export task, wait for it, then download the file it
 * produced (bounded by `maxBytes`), every call as one caller. A wait that runs out answers `unknown` with the ticket
 * (check it with `feishuWaitTask` kind `export` and the document token); a failed task answers `failed`. A dry run
 * lists the requests and sends none (the export reads are not previewed by the service).
 */
export async function feishuExportDriveFile(
	service: IFeishuService,
	input: FeishuExportDriveFileInput,
	options: FeishuFlowOptions = {},
): Promise<FeishuExportDriveFileResult | FeishuFlowPreview> {
	const { maxBytes, wait, ...task } = input;
	const request = feishuParseFlowInput(s.FeishuCreateDriveExportTaskInputSchema, task);
	// The wait is checked before the task is created.
	feishuCheckWait(wait ?? {});
	if (options.dryRun)
		return {
			dryRun: true,
			requests: [
				{ tool: 'createDriveExportTask', type: request.type, fileExtension: request.fileExtension },
				{ tool: 'getDriveExportTask', uses: ['ticket from step 1'], repeat: 'until done' },
				{ tool: 'downloadDriveExport', uses: ['file_token from step 2'] },
			],
		};
	const call = await feishuBindFlow(service, options);
	const principal = call.context.principal;
	const created = (await feishuCallTool(
		service,
		'createDriveExportTask',
		request,
		call,
	)) as FeishuServiceOutputs['createDriveExportTask'];
	// The task exists once Feishu answered: a ticket that cannot be read leaves it unknown, never "not sent".
	const ticket = TOKEN.safeParse(created.ticket).data;
	if (ticket === undefined)
		throw new FeishuFlowError(
			FeishuServiceErrorCodes.OperationFailed,
			'Feishu drive export created the export task but answered with a ticket that cannot be used; whether it ' +
				'finished is unknown, export again or check the document',
			{
				status: 'unknown',
				steps: [
					{ tool: 'createDriveExportTask', outcome: 'unknown' },
					{ tool: 'getDriveExportTask', outcome: 'not-sent' },
					{ tool: 'downloadDriveExport', outcome: 'not-sent' },
				],
				detail: { token: request.token, type: request.type, fileExtension: request.fileExtension },
			},
		);
	const waited = await feishuWaitTask(
		service,
		{ kind: 'export', id: ticket, token: request.token, ...wait },
		{ ...options, principal },
	);
	if (waited.status !== 'done') return { ...waited, ticket };
	const result = feishuAsRecord(feishuAsRecord(waited.result).result);
	// The task finished remotely: a file token that cannot be used is a bad answer, never an unsent request.
	const fileToken = TOKEN.safeParse(result.file_token).data;
	if (fileToken === undefined)
		throw new FeishuFlowError(
			FeishuServiceErrorCodes.OperationFailed,
			`Feishu drive export task ${ticket} finished but answered with a file token that cannot be used; nothing was downloaded`,
			{
				status: 'partial',
				steps: [
					{ tool: 'createDriveExportTask', outcome: 'done', produced: { ticket } },
					{ tool: 'getDriveExportTask', outcome: 'done' },
					{ tool: 'downloadDriveExport', outcome: 'not-sent' },
				],
				detail: { ticket, token: request.token },
			},
		);
	// A file over the download bound is refused before it is fetched (the transport would refuse it midway).
	const limit = maxBytes ?? s.FEISHU_MAX_RESOURCE_BYTES;
	const size = Number(result.file_size);
	if (Number.isFinite(size) && size > limit)
		throw new FeishuFlowError(
			FeishuServiceErrorCodes.OperationFailed,
			`Feishu drive export task ${ticket} produced ${size} bytes, over the ${limit}-byte download limit; nothing was downloaded`,
			{
				status: 'partial',
				steps: [
					{ tool: 'createDriveExportTask', outcome: 'done', produced: { ticket } },
					{ tool: 'getDriveExportTask', outcome: 'done' },
					{ tool: 'downloadDriveExport', outcome: 'not-sent' },
				],
				detail: { ticket, token: request.token, file_token: fileToken, file_size: size },
			},
		);
	let download: FeishuServiceOutputs['downloadDriveExport'];
	try {
		download = (await feishuCallTool(
			service,
			'downloadDriveExport',
			{ fileToken, ...(maxBytes === undefined ? {} : { maxBytes }) },
			call,
		)) as FeishuServiceOutputs['downloadDriveExport'];
	} catch (error) {
		call.signal?.throwIfAborted();
		// The file exists remotely: the ticket and file token let a caller download it again.
		throw feishuProgressFailure(
			`Feishu drive export task ${ticket} finished but its file ${fileToken} could not be downloaded`,
			error,
			'',
			{
				status: 'partial',
				steps: [
					{ tool: 'createDriveExportTask', outcome: 'done', produced: { ticket } },
					{ tool: 'getDriveExportTask', outcome: 'done', produced: { file_token: fileToken } },
					{ tool: 'downloadDriveExport', outcome: feishuCallOutcome(error) },
				],
				detail: { ticket, token: request.token, file_token: fileToken },
			},
		);
	}
	const bytes = download.data;
	return {
		...waited,
		ticket,
		file: {
			fileToken,
			...(typeof result.file_name === 'string' ? { fileName: result.file_name } : {}),
			...(download.contentType ? { contentType: download.contentType } : {}),
			byteLength: bytes.byteLength,
		},
		data: (async function* () {
			yield bytes;
		})(),
	};
}
