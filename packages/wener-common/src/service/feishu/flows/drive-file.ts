import { z } from 'zod';
import type { FeishuServiceInputs } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import * as s from '../schema';
import { type FeishuFlowOptions, feishuAsRecord } from './bind';
import { type FeishuFlowPreview, type FeishuPlan, type FeishuPlanRead, feishuRunPlan, feishuStep } from './plan';
import { FeishuFlowInputError, feishuParseFlowInput } from './report';

/**
 * Drive file edits that read before they write: a rename that keeps a file's extension (lark-cli `drive
 * +update-title`), and a text patch that downloads a Markdown (or other UTF-8 text) file, replaces text locally and
 * uploads the result over it (lark-cli `markdown +patch`). Each read and write runs as one caller.
 */

const MIB = 1024 * 1024;

/** The trailing `.ext` of a file name, as spelled; a leading dot alone (`.gitignore`) is no extension. */
export function feishuFileExtension(name: string): string {
	const base = name.trim().split('/').pop() ?? '';
	const dot = base.lastIndexOf('.');
	return dot > 0 ? base.slice(dot) : '';
}

export interface FeishuRenameDriveFileInput {
	fileToken: string;
	type: z.output<typeof s.FeishuDriveRenameTypeSchema>;
	title: string;
	/**
	 * For a file (whose title is its whole name): `keep` (the default) reads the current name, appends its extension
	 * when the title has none and refuses a title with another one; `exact` renames as given, reading nothing.
	 */
	extension?: 'keep' | 'exact';
}

export interface FeishuRenameDriveFileResult {
	fileToken: string;
	type: string;
	/** The title set. */
	title: string;
	/** The name before, when it was read. */
	previousTitle?: string;
	/** The extension appended from the current name. */
	extensionAppended?: string;
}

/**
 * The rename as a plan (for the CLI's steps): one write, preceded for a file under `keep` by a read of the current
 * name. The read refuses a title that changes the extension, before anything is written.
 */
export function feishuRenameDriveFilePlan(input: FeishuRenameDriveFileInput): FeishuPlan {
	const request = feishuParseFlowInput(s.FeishuRenameDriveFileInputSchema, {
		fileToken: input.fileToken,
		type: input.type,
		title: input.title,
	});
	const { fileToken, type } = request;
	const guard = type === 'file' && input.extension !== 'exact';
	if (input.extension !== undefined && type !== 'file')
		throw new FeishuFlowInputError('The extension rule applies to a file only');
	let title = request.title;
	let previousTitle: string | undefined;
	let extensionAppended: string | undefined;
	const rename = feishuStep({ tool: 'renameDriveFile', input: () => ({ fileToken, type, title }) });
	return {
		async build(read: FeishuPlanRead) {
			if (!guard) return [rename];
			const metas = feishuAsRecord(
				await read('batchGetDriveMetadata', { files: [{ token: fileToken, type: 'file' }] }),
			).metas;
			const current = feishuAsRecord(Array.isArray(metas) ? metas[0] : undefined).title;
			if (typeof current !== 'string' || !current.trim())
				throw new FeishuFlowInputError(
					'The current file name could not be read for the extension check; rename with the exact title instead',
				);
			previousTitle = current;
			const was = feishuFileExtension(current);
			const next = feishuFileExtension(title);
			if (was && was.toLowerCase() !== next.toLowerCase()) {
				if (next)
					throw new FeishuFlowInputError(
						"The new title changes the file's extension; keep the current one, or rename with the exact title",
					);
				extensionAppended = was;
				title = `${title}${was}`;
				// The appended name must still be a valid title.
				feishuParseFlowInput(s.FeishuRenameDriveFileInputSchema, { fileToken, type, title });
			}
			return [rename];
		},
		preview: () => ({
			steps: [rename],
			...(guard
				? {
						info: {
							reads: [{ method: 'POST', path: '/open-apis/drive/v1/metas/batch_query' }],
							note: "The current name is read first: a title without an extension keeps the file's, another extension is refused",
						},
					}
				: {}),
		}),
		result: () => ({
			fileToken,
			type,
			title,
			...(previousTitle === undefined ? {} : { previousTitle }),
			...(extensionAppended === undefined ? {} : { extensionAppended }),
		}),
	};
}

export const FEISHU_RENAME_DRIVE_FILE_TOOLS = ['batchGetDriveMetadata', 'renameDriveFile'] as const;

/**
 * Rename a Drive file, folder, online document or wiki node. A file's title is its whole name: by default the current
 * name is read first, so a title without an extension keeps the file's and one with another extension is refused. A dry
 * run previews the write and the read.
 */
export async function feishuRenameDriveFile(
	service: IFeishuService,
	input: FeishuRenameDriveFileInput,
	options: FeishuFlowOptions = {},
): Promise<FeishuRenameDriveFileResult | FeishuFlowPreview> {
	return (await feishuRunPlan(
		service,
		'drive rename',
		feishuRenameDriveFilePlan(input),
		FEISHU_RENAME_DRIVE_FILE_TOOLS,
		options,
	)) as FeishuRenameDriveFileResult | FeishuFlowPreview;
}

export interface FeishuPatchDriveTextInput {
	fileToken: string;
	/** The text to find: literal, or a JavaScript regular expression with `regex` (every match is replaced). */
	find: string;
	/** What replaces each match; with `regex`, `$1` and `$<name>` name groups. */
	replace: string;
	regex?: boolean;
	/** The largest file read (default and at most the download bound). */
	maxBytes?: number;
}

export interface FeishuPatchDriveTextResult {
	fileToken: string;
	/** Whether the file was replaced: only when the text matched. */
	updated: boolean;
	matches: number;
	bytesBefore: number;
	bytesAfter: number;
	/** The file's new version, when Feishu names it. */
	version?: string;
	/** The version the patch read and replaced (`drive version revert` to it undoes the patch). */
	versionBefore?: string;
	/**
	 * The file changed between the read and the write (its newest version is not the one read): nothing was written.
	 * `read` is the version patched, `current` the one found right before the write.
	 */
	conflict?: { read: string; current: string };
}

/** An uploaded file's newest version, from its history; any change (an upload, a revert, a rename) adds one. */
async function newestVersion(read: FeishuPlanRead, fileToken: string): Promise<string> {
	const items = feishuAsRecord(await read('listDriveFileVersions', { fileToken, pageSize: 1 })).items;
	const version = feishuAsRecord(Array.isArray(items) ? items[0] : undefined).version;
	if ((typeof version !== 'string' && typeof version !== 'number') || !/^\d{1,19}$/u.test(String(version)))
		throw new FeishuFlowInputError("The file's current version could not be read; nothing was changed");
	return String(version);
}

/** Replace every match in `text`, counting them; a literal replacement is taken as is (no `$` patterns). */
function patchText(text: string, find: string, replace: string, pattern: RegExp | undefined) {
	if (!pattern) {
		const parts = text.split(find);
		return { text: parts.join(replace), matches: parts.length - 1 };
	}
	const matches = [...text.matchAll(pattern)].length;
	return { text: matches ? text.replace(pattern, replace) : text, matches };
}

/**
 * The patch as a plan (for the CLI's steps): read the file's newest version, download the file, replace the text
 * locally, read the newest version again, and replace the file with the result only when something matched and the
 * version did not change (else nothing is written; a change answers `conflict`). The file must be UTF-8 text and the
 * result at most 20 MiB; its name stays as it is. Feishu has no conditional write, so a change landing between the
 * second read and the replacement (a moment) is still overwritten; it stays in the version history.
 */
export function feishuPatchDriveTextPlan(input: FeishuPatchDriveTextInput): FeishuPlan {
	const fileToken = feishuParseFlowInput(s.FeishuReplaceDriveFileTargetSchema.shape.fileToken, input.fileToken);
	if (!input.find) throw new FeishuFlowInputError('The text to find must not be empty');
	let pattern: RegExp | undefined;
	if (input.regex)
		try {
			pattern = new RegExp(input.find, 'gu');
		} catch {
			throw new FeishuFlowInputError('The pattern is not a valid regular expression');
		}
	const maxBytes = input.maxBytes;
	let matches = 0;
	let bytesBefore = 0;
	let bytesAfter = 0;
	let replacement: Extract<FeishuServiceInputs['replaceDriveFile'], { file: Uint8Array }> | undefined;
	let versionBefore: string | undefined;
	let conflict: { read: string; current: string } | undefined;
	const write = feishuStep({
		tool: 'replaceDriveFile',
		// A preview cannot know the patched size; it shows the request shape only.
		input: () => replacement ?? { fileToken, fileName: 'current-name', dryRun: true as const, byteLength: 1 },
	});
	return {
		async build(read: FeishuPlanRead) {
			versionBefore = await newestVersion(read, fileToken);
			const download = feishuAsRecord(
				await read('downloadDriveFile', {
					fileToken,
					version: versionBefore,
					...(maxBytes === undefined ? {} : { maxBytes }),
				}),
			);
			const data = download.data;
			if (!(data instanceof Uint8Array)) throw new FeishuFlowInputError('The file could not be read');
			bytesBefore = bytesAfter = data.byteLength;
			let text: string;
			try {
				text = new TextDecoder('utf-8', { fatal: true }).decode(data);
			} catch {
				throw new FeishuFlowInputError('The file is not UTF-8 text; nothing was changed');
			}
			const patched = patchText(text, input.find, input.replace, pattern);
			matches = patched.matches;
			if (!matches) return [];
			const bytes = new TextEncoder().encode(patched.text);
			if (!bytes.byteLength)
				throw new FeishuFlowInputError('The patch would leave the file empty; nothing was changed');
			if (bytes.byteLength > s.FEISHU_DRIVE_UPLOAD_LIMIT)
				throw new FeishuFlowInputError(
					`The patched file exceeds ${s.FEISHU_DRIVE_UPLOAD_LIMIT / MIB} MiB; patch it locally and upload it with a replacing upload`,
				);
			let fileName = typeof download.filename === 'string' ? download.filename.trim() : '';
			if (!fileName) {
				const metas = feishuAsRecord(
					await read('batchGetDriveMetadata', { files: [{ token: fileToken, type: 'file' }] }),
				).metas;
				const title = feishuAsRecord(Array.isArray(metas) ? metas[0] : undefined).title;
				fileName = typeof title === 'string' ? title.trim() : '';
			}
			if (!fileName || /[\\/]/u.test(fileName))
				throw new FeishuFlowInputError('The current file name could not be read; nothing was changed');
			bytesAfter = bytes.byteLength;
			// The last check before the write: someone else's change since the read is never overwritten silently.
			const current = await newestVersion(read, fileToken);
			if (current !== versionBefore) {
				conflict = { read: versionBefore, current };
				return [];
			}
			replacement = { fileToken, fileName, file: bytes };
			return [write];
		},
		preview: () => ({
			steps: [write],
			info: {
				reads: [
					{ method: 'GET', path: '/open-apis/drive/v1/files/{file_token}/history' },
					{ method: 'GET', path: '/open-apis/drive/v1/files/{file_token}/download' },
					{ method: 'GET', path: '/open-apis/drive/v1/files/{file_token}/history' },
				],
				note:
					'The newest version is read, the file downloaded and patched locally, and the version read again; it is ' +
					'replaced only when the text matches and the version did not change',
			},
		}),
		finalize: {
			run: async ({ steps, output }) => {
				const version = feishuAsRecord(output).version;
				return {
					fileToken,
					updated: steps > 0,
					matches,
					bytesBefore,
					bytesAfter,
					...(versionBefore === undefined ? {} : { versionBefore }),
					...(conflict ? { conflict } : {}),
					...(steps > 0 && (typeof version === 'string' || typeof version === 'number')
						? { version: String(version) }
						: {}),
				} satisfies FeishuPatchDriveTextResult;
			},
			skipped: ({ steps }, reason) => ({
				reason,
				fileToken,
				updated: steps > 0,
				matches,
				...(versionBefore === undefined ? {} : { versionBefore }),
			}),
		},
	};
}

export const FEISHU_PATCH_DRIVE_TEXT_TOOLS = [
	'listDriveFileVersions',
	'downloadDriveFile',
	'batchGetDriveMetadata',
	'replaceDriveFile',
] as const;

/**
 * Patch a Markdown (or other UTF-8 text) file in Drive: download it, replace every match locally, and replace the file
 * with the result when something matched; the replacement is a high-risk write (Feishu adds a version). A dry run
 * previews the replacement and reads nothing.
 */
export async function feishuPatchDriveText(
	service: IFeishuService,
	input: FeishuPatchDriveTextInput,
	options: FeishuFlowOptions = {},
): Promise<FeishuPatchDriveTextResult | FeishuFlowPreview> {
	return (await feishuRunPlan(
		service,
		'drive markdown patch',
		feishuPatchDriveTextPlan(input),
		FEISHU_PATCH_DRIVE_TEXT_TOOLS,
		options,
	)) as FeishuPatchDriveTextResult | FeishuFlowPreview;
}
