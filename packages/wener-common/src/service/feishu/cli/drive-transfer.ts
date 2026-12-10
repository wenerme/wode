import type { FeishuRefKind } from '@wener/client/feishu/resolve';
import { type ServiceCliInputContext, serviceCliString } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { FeishuCliCommand } from '../IFeishuService';
import type { IFeishuService } from '../IFeishuService';
import * as s from '../schema';
import type { FeishuByteSource } from '../flows/bytes';
import {
	feishuDriveImportLimit,
	feishuExportDriveFile,
	type FeishuExportDriveFileResult,
	feishuImportDriveFile,
	type FeishuImportDriveFileResult,
} from '../flows/drive-transfer';
import { FeishuFlowError, FeishuFlowInputError, feishuProgressFailure } from '../flows/report';
import { feishuCommand } from './command';
import { feishuSelectionFlags, feishuShellQuote } from './command/follow';
import { feishuLocalPath, feishuWriteRefused } from './docs-render';
import {
	feishuArg,
	feishuBaseName,
	feishuEnum,
	feishuFileSource,
	feishuInteger,
	feishuOpenLocalFile,
	feishuParseInput,
} from './input';
import { feishuRefOption, feishuRefToken } from './ref';

/**
 * `drive export` and `drive import`: the CLI side of the flow layer's transfers (`flows/drive-transfer.ts`). An export
 * creates the export task, waits for it and downloads the file into one new local file (`--overwrite` replaces one in
 * a single step); an import uploads a local file to the import mount point (in parts above 20 MiB), creates the import
 * task and, with `--wait`, waits for the new document.
 */

const OVERWRITE = '; pass --overwrite to replace it';
/** Documents an export task takes, and the link kinds that name them. */
const EXPORT_KINDS = ['docx', 'doc', 'sheet', 'bitable', 'slides'] as const satisfies readonly FeishuRefKind[];

/** The document an export reads: a link names its type (which must match `--type`), a bare token needs `--type`. */
function exportSource(context: ServiceCliInputContext) {
	const declared = feishuEnum(context.options, 'type', s.FeishuDriveExportTypeSchema.options);
	const { token, kind, extra } = feishuRefToken(
		context,
		feishuArg(context.args, 0, 'Document'),
		'Document',
		EXPORT_KINDS,
	);
	if (kind !== undefined && declared !== undefined && kind !== declared)
		throw new ServiceCliInputError(`--type ${declared} does not match the ${kind} link`);
	const type = kind ?? declared;
	if (!type)
		throw new ServiceCliInputError(
			`--type is required for a document token: ${s.FeishuDriveExportTypeSchema.options.join(', ')}`,
		);
	return { token, type, extra };
}

const exportCommand = feishuCommand(['createDriveExportTask', 'getDriveExportTask', 'downloadDriveExport'], {
	group: 'drive',
	name: 'export',
	argument: 'document',
	description:
		'Export a Docx, sheet, Base or slides as a file (docx, pdf, xlsx, csv, base or pptx) into one new local file: ' +
		'creates the export task, waits for it and downloads the result whole into memory (up to 30 MiB, --max-bytes) ' +
		'before writing it; a file is only created, never ' +
		'replaced, unless --overwrite. Markdown goes through docs export',
	examples: [
		{ command: 'woctl feishu drive export https://acme.feishu.cn/docx/doxcnXXXX --extension pdf --out plan.pdf' },
		{ command: 'woctl feishu drive export shtcnXXXX --type sheet --extension csv --sub-id 0b1c2d --out q3.csv' },
	],
	options: [
		{
			name: 'extension',
			description: `Required file format: ${s.FeishuDriveExportExtensionSchema.options.join(', ')}`,
		},
		{
			name: 'type',
			description: `Document type for a bare token: ${s.FeishuDriveExportTypeSchema.options.join(', ')} (a link names it)`,
		},
		{
			name: 'sub-id',
			description: 'The sheet or table to export as CSV (required for csv); a sheet or Base link with one names it',
		},
		{ name: 'only-schema', type: 'boolean', description: 'A Base exported as base without its records' },
		{ name: 'out', description: 'Required new local file to write' },
		{
			name: 'overwrite',
			type: 'boolean',
			description: 'Replace an existing --out file in one step; a link or anything but a regular file is refused',
		},
		{
			name: 'max-bytes',
			description: `Largest file downloaded, at most ${s.FEISHU_MAX_RESOURCE_BYTES / 1024 / 1024} MiB`,
		},
	],
	requires: [
		{ ports: ['writeBytes'], writePolicies: ['refuse'] },
		{ when: ['overwrite'], writePolicies: ['replace'] },
	],
	async orchestrate(context, { label }) {
		const { options } = context;
		const format = serviceCliString(options, 'extension');
		if (format?.toLowerCase() === 'markdown' || format?.toLowerCase() === 'md')
			throw new ServiceCliInputError(`Export a Docx as Markdown with: ${FeishuCliCommand} docs export <document>`);
		const fileExtension = feishuEnum(options, 'extension', s.FeishuDriveExportExtensionSchema.options);
		if (!fileExtension)
			throw new ServiceCliInputError(
				`--extension is required: ${s.FeishuDriveExportExtensionSchema.options.join(', ')}`,
			);
		const { token, type, extra } = exportSource(context);
		const out = feishuLocalPath(serviceCliString(options, 'out'), 'out');
		if (out === undefined) throw new ServiceCliInputError('--out is required');
		const subId =
			serviceCliString(options, 'sub-id') ?? (fileExtension === 'csv' ? (extra?.sheet ?? extra?.table) : undefined);
		const maxBytes = feishuInteger(options, 'max-bytes', 1, s.FEISHU_MAX_RESOURCE_BYTES);
		const task = feishuParseInput(s.FeishuCreateDriveExportTaskInputSchema, {
			token,
			type,
			fileExtension,
			...(subId === undefined ? {} : { subId }),
			...(options['only-schema'] === true ? { onlySchema: true } : {}),
		});
		const overwrite = options.overwrite === true;
		const { writeBytes } = context;
		if (!writeBytes) throw new ServiceCliInputError('Host does not support file output for --out');
		const later = (ticket: string) =>
			`${FeishuCliCommand} drive task ${feishuShellQuote(ticket)} --kind export --token ${feishuShellQuote(token)}` +
			feishuSelectionFlags(context);
		return async (client: IFeishuService, { signal }) => {
			// Not a preview: an export is a read, so the command has no --dry-run.
			let result: FeishuExportDriveFileResult;
			try {
				result = (await feishuExportDriveFile(
					client,
					{ ...task, ...(maxBytes === undefined ? {} : { maxBytes }) },
					{ signal },
				)) as FeishuExportDriveFileResult;
			} catch (error) {
				// A finished task whose download failed: name the command that downloads its file again.
				const fileToken =
					error instanceof FeishuFlowError
						? (error.report.detail as { file_token?: unknown } | undefined)?.file_token
						: undefined;
				if (error instanceof FeishuFlowError && typeof fileToken === 'string' && !signal?.aborted)
					throw new FeishuFlowError(
						error.code,
						`${error.message}; download it with: ${FeishuCliCommand} drive export-download ${feishuShellQuote(fileToken)} --out ${feishuShellQuote(out)}${feishuSelectionFlags(context)}`,
						error.report,
						error.detail,
					);
				throw error;
			}
			if (result.status === 'failed')
				throw feishuProgressFailure(`Feishu ${label} task ${result.ticket} failed; nothing was written`);
			if (result.status !== 'done' || !result.file || !result.data)
				throw feishuProgressFailure(
					`Feishu ${label} task ${result.ticket} did not finish in time; nothing was written. Check it first with: ${later(result.ticket)}; once done, download its file_token with ${FeishuCliCommand} drive export-download <file_token> --out <file>`,
				);
			const chunks: Uint8Array[] = [];
			for await (const chunk of result.data) chunks.push(chunk);
			const content = chunks.length === 1 ? chunks[0]! : concat(chunks);
			try {
				await writeBytes(out, content, { signal, existing: overwrite ? 'replace' : 'refuse' });
			} catch (error) {
				signal?.throwIfAborted();
				throw feishuWriteRefused(error, '--out', overwrite ? '' : OVERWRITE);
			}
			return {
				path: out,
				ticket: result.ticket,
				fileToken: result.file.fileToken,
				...(result.file.fileName === undefined ? {} : { fileName: result.file.fileName }),
				...(result.file.contentType === undefined ? {} : { contentType: result.file.contentType }),
				bytes: content.byteLength,
				checks: result.checks,
			};
		};
	},
});

function concat(chunks: readonly Uint8Array[]) {
	const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
	const bytes = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
}

const IMPORT_TOOLS = [
	'uploadDriveMedia',
	'prepareDriveMediaUpload',
	'uploadDriveMediaPart',
	'finishDriveMediaUpload',
	'createDriveImportTask',
	'getDriveImportTask',
] as const;
const IMPORT_WRITE_TOOLS = IMPORT_TOOLS.filter((tool) => tool !== 'getDriveImportTask') as [
	Exclude<(typeof IMPORT_TOOLS)[number], 'getDriveImportTask'>,
];

/** The host's ranged file as a flow byte source, refused reads becoming flow input errors (they name the part). */
function flowSource(file: Awaited<ReturnType<typeof feishuOpenLocalFile>>): FeishuByteSource {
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

const importCommand = feishuCommand(IMPORT_TOOLS, {
	group: 'drive',
	name: 'import',
	argument: 'file',
	description:
		'Import a local file as a new Docx, sheet, Base or slides (docx, doc, txt, md, html, xlsx, xls, csv, base, pptx; ' +
		'each format has its size limit): uploads it to the import mount point (in 4 MiB parts above 20 MiB), creates the ' +
		'import task and returns its ticket; --wait waits for the new document',
	examples: [
		{ command: 'woctl feishu drive import ./notes.md --type docx --folder fld_xxx --yes --wait' },
		{ command: 'woctl feishu drive import ./q3.csv --type sheet --name "Q3" --yes' },
	],
	options: [
		{ name: 'type', description: `Required document type: ${s.FeishuDriveImportTypeSchema.options.join(', ')}` },
		{ name: 'folder', description: "Destination folder token or link (the caller's root when omitted)" },
		{ name: 'name', description: 'Name of the new document (the file name when omitted)' },
		{
			name: 'extension',
			description: `Source format when the file name does not say: ${s.FeishuDriveImportExtensionSchema.options.join(', ')}`,
		},
		{
			name: 'wait',
			type: 'boolean',
			description: 'Wait for the import task, polling with backoff; a task that does not finish prints its ticket',
		},
		{ name: 'multipart', type: 'boolean', description: 'Upload in parts even at 20 MiB or less' },
	],
	// The size decides how the file goes up, so both ways pass the gate; the status read only with --wait.
	select: (context) => (context.options.wait === true ? IMPORT_TOOLS : IMPORT_WRITE_TOOLS),
	async orchestrate(context, { dryRun, label }) {
		const { options } = context;
		const argument = feishuArg(context.args, 0, 'File');
		const source = feishuFileSource(argument);
		if (source === '-') throw new ServiceCliInputError(`Feishu ${label} needs a file path; it does not read stdin`);
		const fileName = feishuBaseName(argument)!;
		const type = feishuEnum(options, 'type', s.FeishuDriveImportTypeSchema.options);
		if (!type)
			throw new ServiceCliInputError(`--type is required: ${s.FeishuDriveImportTypeSchema.options.join(', ')}`);
		const extension =
			feishuEnum(options, 'extension', s.FeishuDriveImportExtensionSchema.options) ??
			s.FeishuDriveImportExtensionSchema.safeParse(fileName.split('.').at(-1)?.toLowerCase()).data;
		if (!extension)
			throw new ServiceCliInputError(
				`The file name does not name an import format; pass --extension: ${s.FeishuDriveImportExtensionSchema.options.join(', ')}`,
			);
		const folderToken = options.folder === undefined ? undefined : feishuRefOption(context, 'folder', ['folder']);
		const name = serviceCliString(options, 'name');
		if (dryRun && options.wait === true)
			throw new ServiceCliInputError('--wait does not apply to a preview, which creates no task');
		// The task is checked (the format and type agree, the name and folder fit) before the file is touched.
		feishuParseInput(s.FeishuCreateDriveImportTaskInputSchema, {
			fileToken: 'placeholder',
			fileExtension: extension,
			type,
			...(name === undefined ? {} : { fileName: name }),
			...(folderToken === undefined ? {} : { folderToken }),
		});
		if (!context.openBytes)
			throw new ServiceCliInputError(`Feishu ${label} needs ranged file input, which this host does not support`);
		// Opening measures the file, reading no content; the run refuses to start from another state.
		const opened = await feishuOpenLocalFile(context, source, label);
		const measured = { size: opened.size, version: opened.version };
		await opened.close();
		if (measured.size < 1) throw new ServiceCliInputError(`Feishu ${label} file must not be empty`);
		const limit = feishuDriveImportLimit(extension, type);
		if (measured.size > limit)
			throw new ServiceCliInputError(`A .${extension} import into ${type} takes at most ${limit / 1024 / 1024} MiB`);
		const input = {
			fileName,
			type,
			fileExtension: extension,
			...(name === undefined ? {} : { name }),
			...(folderToken === undefined ? {} : { folderToken }),
			wait: options.wait === true ? {} : (false as const),
			...(options.multipart === true ? { multipart: true } : {}),
		};
		const run = async (client: IFeishuService, signal?: AbortSignal) => {
			const file = await feishuOpenLocalFile(context, source, label);
			try {
				if (file.size !== measured.size || file.version !== measured.version)
					throw new ServiceCliInputError(`The ${label} file changed after it was checked; nothing was uploaded`);
				return await feishuImportDriveFile(
					client,
					{ ...input, source: flowSource(file) },
					{ signal, dryRun, ports: { progress: (event) => context.progress?.(event.message) } },
				);
			} finally {
				await file.close();
			}
		};
		if (dryRun) return async (client: IFeishuService, { signal }) => run(client, signal);
		return async (client: IFeishuService, { signal }) => {
			const result = (await run(client, signal)) as FeishuImportDriveFileResult;
			const later =
				`${FeishuCliCommand} drive task ${feishuShellQuote(result.ticket)} --kind import` +
				feishuSelectionFlags(context);
			if (result.status === 'failed')
				throw feishuProgressFailure(`Feishu ${label} task ${result.ticket} failed (media ${result.fileToken})`);
			if (result.status === 'unknown')
				throw feishuProgressFailure(
					`Feishu ${label} task ${result.ticket} did not finish in time; check it with: ${later}`,
				);
			const { result: _last, ...rest } = result;
			return result.status === 'started' ? { ...rest, next: later } : rest;
		};
	},
});

export const feishuDriveTransferCommands = [exportCommand, importCommand];
