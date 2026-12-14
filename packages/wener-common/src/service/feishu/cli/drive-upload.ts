import { isFeishuLink, parseFeishuRef } from '@wener/client/feishu/resolve';
import {
	type ServiceCliByteSource,
	type ServiceCliByteSourceState,
	type ServiceCliInputContext,
	serviceCliString,
} from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { FeishuServiceContract, type FeishuServiceInputs } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import * as s from '../schema';
import { type FeishuCallOptions, feishuBindCaller, feishuCallTool } from '../flows/bind';
import type { FeishuByteSource } from '../flows/bytes';
import { FeishuFlowInputError } from '../flows/report';
import {
	FEISHU_DRIVE_MULTIPART_TOOLS,
	FEISHU_DRIVE_NAME_READ,
	FEISHU_DRIVE_REPLACE_MULTIPART_TOOLS,
	FEISHU_DRIVE_REPLACE_TOOLS,
	FEISHU_DRIVE_UPLOAD_KINDS,
	FEISHU_DRIVE_UPLOAD_TOOLS,
	FEISHU_DRIVE_VERSION_READ,
	type FeishuDriveMultipartTarget,
	feishuCheckDriveFileVersion,
	feishuCheckDriveUploadSize,
	feishuCurrentFileName,
	feishuDriveMultipart,
	feishuDriveMultipartPreview,
	feishuDriveUploadMultipart,
} from '../flows/drive-upload';
import { feishuCommand } from './command';
import {
	feishuArg,
	feishuBaseName,
	feishuEnum,
	feishuFileSource,
	feishuOpenLocalFile,
	feishuParseInput,
	feishuReadLocalFile,
	feishuRequired,
} from './input';
import { feishuAssertBrand, feishuRefOption } from './ref';

/**
 * Uploads from a local file through the flow layer's upload (`flows/drive-upload.ts`): one request up to 20 MiB, as
 * lark-cli `drive +upload`, the three-step upload above that or with `--multipart`. The file is measured after the gate
 * and read one block at a time through the host's ranged port; a preview only measures it. `drive upload` creates a
 * file in a folder or under a wiki node, or with `--replace` replaces an uploaded file's content (a high-risk write);
 * `drive media upload` sends media to a document, sheet, Base or import mount point.
 */

type Kind = keyof typeof FEISHU_DRIVE_UPLOAD_KINDS;
type WholeTool = (typeof FEISHU_DRIVE_UPLOAD_KINDS)[Kind]['whole'];

const parse = <T extends WholeTool>(tool: T, input: unknown) =>
	feishuParseInput(FeishuServiceContract[tool]['~orpc'].inputSchema!, input) as FeishuServiceInputs[T];

/** An upload's kind and target; a replacing upload without `fileName` keeps the file's current name. */
type Upload =
	| { kind: 'file'; target: { folderToken?: string; wikiToken?: string; fileName: string } }
	| { kind: 'replace'; target: { fileToken: string; fileName?: string }; ifVersion?: string }
	| { kind: 'media'; target: Extract<FeishuDriveMultipartTarget, { kind: 'media' }>['target'] };

/** A wiki node option: a node token, or a whole wiki link to it (offline, no lookup). */
function wikiNode(context: ServiceCliInputContext, name: string): string {
	const value = feishuRequired(context.options, name).trim();
	if (!isFeishuLink(value)) return value;
	const ref = parseFeishuRef(value);
	if (ref.kind !== 'wiki' || !ref.supported || !ref.token)
		throw new ServiceCliInputError(`--${name} must be a wiki node token or link`);
	feishuAssertBrand(context, ref.brand);
	return ref.token;
}

interface MultipartPlan {
	upload: Upload;
	source: string;
	/** The file as measured after the gate: the run refuses to start from anything else. */
	measured: ServiceCliByteSourceState;
	label: string;
	context: ServiceCliInputContext;
}

const sameState = (a: ServiceCliByteSourceState, b: ServiceCliByteSourceState) =>
	a.size === b.size && a.version === b.version;

/**
 * The host's ranged file as a flow byte source: a read the host refused with a safe message (`ServiceCliInputError`)
 * reaches the flow as a flow input error, which names the part; anything else passes through as it is.
 */
function flowSource(file: ServiceCliByteSource): FeishuByteSource {
	const guard =
		<A extends unknown[], R>(run: (...args: A) => Promise<R>) =>
		async (...args: A): Promise<R> => {
			try {
				return await run(...args);
			} catch (error) {
				throw error instanceof ServiceCliInputError ? new FeishuFlowInputError(error.message) : error;
			}
		};
	return {
		size: file.size,
		...(file.version === undefined ? {} : { version: file.version }),
		read: guard((offset: number, length: number, options?: { signal?: AbortSignal }) =>
			file.read(offset, length, options),
		),
		stat: guard((options?: { signal?: AbortSignal }) => file.stat(options)),
	};
}

/** The reads a replacing upload makes before writing: the version check, then the current name. */
function replaceReads(upload: Extract<Upload, { kind: 'replace' }>) {
	return [
		...(upload.ifVersion === undefined ? [] : [FEISHU_DRIVE_VERSION_READ]),
		...(upload.target.fileName === undefined ? [FEISHU_DRIVE_NAME_READ] : []),
	];
}

/** The multipart target, with a replacing upload's current name read as the bound caller when none was given. */
async function resolveTarget(
	upload: Upload,
	client: IFeishuService,
	call: FeishuCallOptions & { context?: { principal: string } },
): Promise<FeishuDriveMultipartTarget> {
	if (upload.kind !== 'replace') return upload as FeishuDriveMultipartTarget;
	const { fileToken } = upload.target;
	if (upload.ifVersion !== undefined)
		await feishuCheckDriveFileVersion(client, { fileToken, expected: upload.ifVersion }, call);
	const fileName = upload.target.fileName ?? (await feishuCurrentFileName(client, fileToken, call));
	return { kind: 'replace', target: { fileToken, fileName } };
}

/**
 * The real multipart run, holding one open handle from `upload_prepare` to `upload_finish`: every call is bound to the
 * caller of the first (`whoami`), and the file must still be as measured when the run starts.
 */
async function runMultipart(plan: MultipartPlan, client: IFeishuService, signal?: AbortSignal) {
	const { upload, source, measured, label, context } = plan;
	const call = { signal, ...(await feishuBindCaller(client, { signal })) };
	const target = await resolveTarget(upload, client, call);
	const file = await feishuOpenLocalFile(context, source, label);
	try {
		if (!sameState(file, measured))
			throw new ServiceCliInputError(`The ${label} file changed after it was checked; nothing was uploaded`);
		return await feishuDriveMultipart(client, { ...target, source: flowSource(file), label }, call, {
			progress: (event) => context.progress?.(event.message),
		});
	} finally {
		await file.close();
	}
}

/**
 * The invocation for an upload of any kind from a local file or stdin, after the gate: the target is checked before
 * the file is touched, then the file is measured (a preview reads nothing) and read whole for one request, or kept to be
 * read part by part.
 */
async function prepareUpload(
	context: ServiceCliInputContext,
	run: { upload: Upload; argument: string; forced: boolean; dryRun: boolean; label: string },
) {
	const { upload, argument, forced, dryRun, label } = run;
	const tools = FEISHU_DRIVE_UPLOAD_KINDS[upload.kind];
	const source = feishuFileSource(argument);
	/** A single request; a replacing upload without a name first reads the current one, bound to the same caller. */
	const single = (input: (target: Upload['target']) => unknown) => {
		if (upload.kind === 'replace' && (upload.target.fileName === undefined || upload.ifVersion !== undefined)) {
			if (dryRun)
				return async (client: IFeishuService, options: FeishuCallOptions) => ({
					...((await feishuCallTool(
						client,
						tools.whole,
						parse(tools.whole, input({ ...upload.target, fileName: 'current-name' })),
						options,
					)) as object),
					reads: replaceReads(upload),
				});
			return async (client: IFeishuService, { signal }: FeishuCallOptions) => {
				const call = { signal, ...(await feishuBindCaller(client, { signal })) };
				const { target } = await resolveTarget(upload, client, call);
				return feishuCallTool(client, tools.whole, parse(tools.whole, input(target)), call);
			};
		}
		const value = parse(tools.whole, input(upload.target));
		return (client: IFeishuService, options: FeishuCallOptions) => feishuCallTool(client, tools.whole, value, options);
	};
	if (source === '-') {
		if (forced) throw new ServiceCliInputError('--multipart needs a file path; stdin cannot be read in parts');
		if (dryRun) throw new ServiceCliInputError(`A ${label} preview needs a file path; it does not read stdin`);
		const file = await feishuReadLocalFile(context, source, label, s.FEISHU_DRIVE_UPLOAD_LIMIT);
		return single((target) => ({ ...target, file }));
	}
	if (!context.openBytes)
		throw new ServiceCliInputError(`Feishu ${label} needs ranged file input, which this host does not support`);
	// Opening measures the file; no content is read until the upload runs (and never for a preview).
	const opened = await feishuOpenLocalFile(context, source, label);
	const size = opened.size;
	const multipart = feishuDriveUploadMultipart(size, forced);
	const measured = { size, ...(opened.version === undefined ? {} : { version: opened.version }) };
	let whole: Uint8Array | undefined;
	try {
		feishuCheckDriveUploadSize(size, label);
		if (!multipart && !dryRun) {
			whole = await opened.read(0, size);
			// A short read or a new state means the bytes are not one version of the file.
			if (whole.byteLength !== size || !sameState(await opened.stat(), measured))
				throw new ServiceCliInputError(`The ${label} file changed while it was read; nothing was uploaded`);
		}
	} finally {
		await opened.close();
	}
	if (multipart) {
		if (dryRun) {
			const target =
				upload.kind === 'replace'
					? { kind: 'replace' as const, target: { fileName: 'current-name', ...upload.target } }
					: (upload as FeishuDriveMultipartTarget);
			const preview = feishuDriveMultipartPreview(target, size);
			const reads = upload.kind === 'replace' ? replaceReads(upload) : [];
			return async (client: IFeishuService, options: FeishuCallOptions) => ({
				...(await preview(client, options)),
				...(reads.length ? { reads } : {}),
			});
		}
		const plan: MultipartPlan = { upload, source, measured, label, context };
		return (client: IFeishuService, { signal }: FeishuCallOptions) => runMultipart(plan, client, signal);
	}
	return single((target) => (dryRun ? { ...target, dryRun: true, byteLength: size } : { ...target, file: whole! }));
}

export const feishuDriveUploadCommand = feishuCommand(
	[...new Set([...FEISHU_DRIVE_UPLOAD_TOOLS, ...FEISHU_DRIVE_REPLACE_TOOLS])] as [
		(typeof FEISHU_DRIVE_UPLOAD_TOOLS)[number] | (typeof FEISHU_DRIVE_REPLACE_TOOLS)[number],
	],
	{
		group: 'drive',
		name: 'upload',
		argument: 'file',
		description:
			'Upload a new Drive file into a folder (--folder) or under a wiki node (--wiki), or replace an uploaded ' +
			"file's content in place (--replace; Feishu keeps the file token and adds a version), and return its " +
			'file_token: up to 20 MiB in one request, larger files (up to 2 GiB) or --multipart in 4 MiB parts read one at ' +
			'a time, with progress on stderr',
		gateText:
			'requires --yes and a writable service; --replace is a high-risk write that also requires --confirm-high-risk',
		examples: [
			{ command: 'woctl feishu drive upload ./report.pdf --folder fld_xxx --yes' },
			{ command: 'woctl feishu drive upload ./notes.md --wiki wikcn_xxx --yes' },
			{ command: 'woctl feishu drive upload ./notes.md --replace box_xxx --yes --confirm-high-risk' },
			{ command: 'woctl feishu drive upload ./backup.tar --folder fld_xxx --dry-run --json' },
		],
		options: [
			{ name: 'folder', description: 'Destination folder token or link of a new file' },
			{ name: 'wiki', description: 'Wiki node token (or link) a new file goes under, as a child node' },
			{
				name: 'replace',
				description:
					"Replace this uploaded file's content (a file token or link) instead of creating one; it keeps its name " +
					'unless --name is given',
			},
			{ name: 'name', description: 'Remote filename (required for a new file from stdin)' },
			{
				name: 'if-version',
				description:
					'With --replace: replace only while the newest version (drive version list) is this one, checked right ' +
					'before the write; a change in the moment after the check is still replaced',
			},
			{
				name: 'multipart',
				type: 'boolean',
				description: 'Upload in parts even at 20 MiB or less (a file path, not stdin)',
			},
		],
		// The size decides the mode, so every tool of the kind passes the gate; --multipart narrows it to the three steps,
		// and a replacing upload with --name needs no metadata read.
		select: (context) => {
			const { options } = context;
			if (options.replace === undefined)
				return options.multipart === true ? FEISHU_DRIVE_MULTIPART_TOOLS : FEISHU_DRIVE_UPLOAD_TOOLS;
			const tools: readonly (typeof FEISHU_DRIVE_REPLACE_TOOLS)[number][] =
				options.multipart === true
					? ['batchGetDriveMetadata', ...FEISHU_DRIVE_REPLACE_MULTIPART_TOOLS]
					: FEISHU_DRIVE_REPLACE_TOOLS.filter((tool) => tool !== 'listDriveFileVersions');
			const named = serviceCliString(options, 'name') !== undefined;
			const versioned = options['if-version'] !== undefined;
			return [
				...(versioned ? ['listDriveFileVersions' as const] : []),
				...(named ? tools.filter((tool) => tool !== 'batchGetDriveMetadata') : tools),
			] as [(typeof FEISHU_DRIVE_REPLACE_TOOLS)[number]];
		},
		async orchestrate(context, { tools, dryRun, label }) {
			const { options } = context;
			const argument = feishuArg(context.args, 0, 'File');
			const name = serviceCliString(options, 'name');
			const forced = !tools.some((tool) => tool === 'uploadDriveFile' || tool === 'replaceDriveFile');
			let upload: Upload;
			if (options.replace !== undefined) {
				if (options.folder !== undefined || options.wiki !== undefined)
					throw new ServiceCliInputError(
						'--replace keeps the file where it is; it cannot be combined with --folder or --wiki',
					);
				const fileToken = feishuRefOption(context, 'replace', ['file']);
				// The file token and any name are checked before the file is touched.
				feishuParseInput(s.FeishuReplaceDriveFileTargetSchema, { fileToken, fileName: name ?? 'current-name' });
				const ifVersion = serviceCliString(options, 'if-version')?.trim();
				if (ifVersion !== undefined && !/^\d{1,19}$/u.test(ifVersion))
					throw new ServiceCliInputError('--if-version must be a version number');
				upload = {
					kind: 'replace',
					target: { fileToken, ...(name === undefined ? {} : { fileName: name }) },
					...(ifVersion === undefined ? {} : { ifVersion }),
				};
			} else {
				if (options['if-version'] !== undefined)
					throw new ServiceCliInputError('--if-version applies to --replace only');
				const fileName = name ?? feishuBaseName(argument);
				if (!fileName) throw new ServiceCliInputError('--name is required when uploading from stdin');
				if ((options.folder === undefined) === (options.wiki === undefined))
					throw new ServiceCliInputError('Provide exactly one of --folder or --wiki for a new file');
				const target =
					options.wiki === undefined
						? { folderToken: feishuRefOption(context, 'folder', ['folder']), fileName }
						: { wikiToken: wikiNode(context, 'wiki'), fileName };
				// The destination is checked before the file is touched.
				feishuParseInput(s.FeishuUploadDriveFileTargetSchema, target);
				upload = { kind: 'file', target };
			}
			return prepareUpload(context, { upload, argument, forced, dryRun, label });
		},
	},
);

const MEDIA_TOOLS = [
	'uploadDriveMedia',
	'prepareDriveMediaUpload',
	'uploadDriveMediaPart',
	'finishDriveMediaUpload',
] as const;

/**
 * `drive media upload`: media to a mount point (`--parent-type`): one `medias/upload_all` up to 20 MiB, the media
 * multipart upload above that or with `--multipart`. `drive media-upload` is the same command under its first name.
 */
function mediaUploadCommand(group: string, name: string, alias?: string) {
	return feishuCommand(MEDIA_TOOLS, {
		group,
		name,
		argument: 'file',
		description:
			`${alias ? `${alias}: ` : ''}Upload media to a document, sheet, Base or import mount point and return its ` +
			'file_token: up to 20 MiB in one request, larger media (up to 2 GiB) or --multipart in 4 MiB parts; it is not ' +
			'placed anywhere until a later step uses the token',
		examples: [
			{
				command:
					`woctl feishu ${group} ${name} ./a.png --parent-type docx_image --parent-node blk_xxx ` +
					`--extra '{"drive_route_token":"doc_xxx"}' --yes`,
			},
			{
				command:
					`woctl feishu ${group} ${name} ./notes.md --parent-type ccm_import_open ` +
					`--extra '{"obj_type":"docx","file_extension":"md"}' --yes`,
			},
		],
		options: [
			{
				name: 'parent-type',
				description: `Required mount point type: ${s.FeishuDriveMediaParentTypeSchema.options.join(', ')}`,
			},
			{
				name: 'parent-node',
				description:
					'Mount point token: for docx_image/docx_file the image or file block ID (with --extra drive_route_token ' +
					'naming the document), else the sheet, Base or other target; none for an import',
			},
			{ name: 'extra', description: 'Upload extra as a JSON object string, passed through (drive_route_token, …)' },
			{ name: 'name', description: 'Remote filename (required for stdin)' },
			{
				name: 'multipart',
				type: 'boolean',
				description: 'Upload in parts even at 20 MiB or less (a file path, not stdin)',
			},
		],
		select: (context) =>
			context.options.multipart === true
				? ['prepareDriveMediaUpload', 'uploadDriveMediaPart', 'finishDriveMediaUpload']
				: MEDIA_TOOLS,
		async orchestrate(context, { tools, dryRun, label }) {
			const { options } = context;
			const known = feishuEnum(options, 'parent-type', s.FeishuDriveMediaParentTypeSchema.options);
			if (!known)
				throw new ServiceCliInputError(
					`--parent-type is required: ${s.FeishuDriveMediaParentTypeSchema.options.join(', ')}`,
				);
			const argument = feishuArg(context.args, 0, 'File');
			const fileName = serviceCliString(options, 'name') ?? feishuBaseName(argument);
			if (!fileName) throw new ServiceCliInputError('--name is required when uploading from stdin');
			const target = {
				parentType: known,
				parentNode: serviceCliString(options, 'parent-node'),
				extra: serviceCliString(options, 'extra'),
				fileName,
			};
			// The target is checked before the file is touched.
			const parsed = s.FeishuUploadDriveMediaTargetSchema.safeParse(target);
			if (!parsed.success) {
				const field = parsed.error.issues[0]?.path[0];
				throw new ServiceCliInputError(
					field === 'extra'
						? '--extra must be a JSON object of at most 2048 characters'
						: field === 'parentNode'
							? '--parent-node must be a token without spaces'
							: '--name must be a file name',
				);
			}
			const forced = !tools.includes('uploadDriveMedia');
			return prepareUpload(context, { upload: { kind: 'media', target }, argument, forced, dryRun, label });
		},
	});
}

export const feishuDriveMediaUploadCommand = mediaUploadCommand('drive media', 'upload');
/** The first name of `drive media upload`, kept as is. */
export const feishuDriveMediaUploadAliasCommand = mediaUploadCommand(
	'drive',
	'media-upload',
	'Same as drive media upload',
);
