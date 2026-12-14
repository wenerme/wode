import type { FeishuRefKind } from '@wener/client/feishu/resolve';
import { type ServiceCliInputContext, type ServiceCliOptions, serviceCliString } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { FEISHU_TASK_POLLS } from '../flows/wait';
import { FeishuCliCommand } from '../IFeishuService';
import * as s from '../schema';
import { encodeFeishuBase64 } from '../transport';
import { type FeishuFollow, feishuCommand } from './command';
import { feishuDriveCommentCommands } from './drive-comment';
import { feishuDriveFileCommands } from './drive-file';
import { feishuDriveExportDownloadCommand } from './drive-media';
import { feishuDriveTransferCommands } from './drive-transfer';
import {
	feishuDriveMediaUploadAliasCommand,
	feishuDriveMediaUploadCommand,
	feishuDriveUploadCommand,
} from './drive-upload';
import {
	feishuArg,
	feishuBoolean,
	feishuDownloadOptions,
	feishuDownloadTarget,
	feishuEnum,
	feishuInteger,
	feishuList,
	feishuOptions,
	feishuPageInput,
	feishuRequired,
	feishuUserIdType,
} from './input';
import { feishuCliTable } from './output';
import { feishuRefArg, feishuRefOption, feishuRefToken } from './ref';

const LISTING = ['folder', 'page-size', 'page-token', 'user-id-type', 'page-all', 'page-limit'];
/** Drive object types whose links name the same kind. */
const DRIVE_REF_KINDS = [
	'docx',
	'doc',
	'sheet',
	'bitable',
	'mindnote',
	'slides',
	'file',
	'folder',
] as const satisfies readonly FeishuRefKind[];

/**
 * The object a Drive write targets: its `--type`, and its token or a link. A link must name that same type; types
 * no link names (such as `shortcut`) take only an ID or token.
 */
function driveObject<T extends string>(context: ServiceCliInputContext, types: readonly T[]) {
	const type = driveType(context.options, types);
	const { token, kind } = feishuRefToken(
		context,
		feishuArg(context.args, 0, 'File token'),
		'File token',
		DRIVE_REF_KINDS,
	);
	if (kind !== undefined && kind !== type)
		throw new ServiceCliInputError(
			DRIVE_REF_KINDS.some((entry) => entry === type)
				? `File token must be a ${type} link or ID`
				: `File token must be an ID or token for --type ${type}`,
		);
	return { fileToken: token, type };
}
const folder = (context: Parameters<typeof feishuRefOption>[0], name: string) =>
	feishuRefOption(context, name, ['folder']);
function driveType<T extends string>(options: ServiceCliOptions, types: readonly T[]): T {
	const type = feishuEnum(options, 'type', types);
	if (!type) throw new ServiceCliInputError(`--type is required: ${types.join(', ')}`);
	return type;
}

/** `drive task --kind`: which status read a task ID or ticket goes to. */
const TASK_KINDS = ['task', 'import', 'export', 'wiki'] as const;
const TASK_TOOLS = {
	task: 'getDriveTask',
	import: 'getDriveImportTask',
	export: 'getDriveExportTask',
	wiki: 'getWikiTask',
} as const;
const EXPORT_REF_KINDS = ['docx', 'doc', 'sheet', 'bitable', 'slides'] as const satisfies readonly FeishuRefKind[];

/** The flow layer's Drive task poll (`success` done, `failed`/`fail` failed), from the task ID a write answers. */
const driveTaskFollow: FeishuFollow = {
	...FEISHU_TASK_POLLS.drive,
	input(output) {
		const taskId =
			output !== null && typeof output === 'object' ? (output as { task_id?: unknown }).task_id : undefined;
		return typeof taskId === 'string' && taskId ? { id: taskId, input: { taskId } } : undefined;
	},
	// A task ID may hold shell characters (a docx deletion's has `|`), so the suggested command quotes it.
	hint: (id) =>
		`${FeishuCliCommand} drive task ${/^[A-Za-z0-9_-]+$/u.test(id) ? id : `'${id.replaceAll("'", "'\\''")}'`}`,
};

/** Drive files: list or search, metadata, download, upload, folders, copy, move, delete and tasks. */
export const feishuDriveCommands = [
	feishuCommand(['listDriveFiles', 'searchDriveFiles'], {
		// Folder listings page through `files`; the search mode pages by count and offset instead.
		pagination: { tools: ['listDriveFiles'], itemsKey: 'files' },
		group: 'drive',
		name: 'list',
		description: 'List a Drive folder, or search visible documents with --query as a user',
		examples: [
			{ command: 'woctl feishu drive list --folder fld_xxx --page-size 50 --json' },
			{ command: 'woctl feishu drive list --query "Release notes" --count 20 --offset 0 --json' },
		],
		options: [
			{ name: 'folder', description: 'Folder token (not used with --query)' },
			...feishuOptions.page(200),
			feishuOptions.userIdType,
			{ name: 'query', description: 'Search text for the older user-only search; docs search has filters and the bot' },
			{ name: 'count', description: 'Search results per request, 1..50 (default 20)' },
			{ name: 'offset', description: 'Search offset (default 0); offset + count must be below 200' },
		],
		select: ({ options }) => (options.query === undefined ? 'listDriveFiles' : 'searchDriveFiles'),
		input(context, tool) {
			const { options } = context;
			if (tool === 'searchDriveFiles') {
				if (LISTING.some((key) => options[key] !== undefined))
					throw new ServiceCliInputError('--query cannot be combined with folder listing options');
				return {
					query: feishuRequired(options, 'query'),
					count: feishuInteger(options, 'count', 1, 50),
					offset: feishuInteger(options, 'offset', 0, 198),
				};
			}
			if (options.count !== undefined || options.offset !== undefined)
				throw new ServiceCliInputError('--count and --offset require --query');
			return {
				folderToken: options.folder === undefined ? undefined : folder(context, 'folder'),
				...feishuPageInput(options, 200),
				userIdType: feishuUserIdType(options),
			};
		},
	}),
	feishuCommand('batchGetDriveMetadata', {
		group: 'drive',
		name: 'stat',
		description: 'Get metadata for up to 200 Drive files',
		examples: [{ command: 'woctl feishu drive stat --file docx:doc_xxx --file sheet:sht_xxx --with-url --json' }],
		options: [
			{
				name: 'file',
				description: `Required, repeatable TYPE:TOKEN (${s.FeishuDriveMetadataTypeSchema.options.join(', ')})`,
				repeatable: true,
			},
			{ name: 'with-url', description: 'Request resource URLs', type: 'boolean' },
			feishuOptions.userIdType,
		],
		input({ options }) {
			const types = s.FeishuDriveMetadataTypeSchema.options;
			const files = feishuList(options, 'file').map((value) => {
				const [, type, token] = /^([^:]+):([^:]+)$/u.exec(value) ?? [];
				const known = types.find((entry) => entry === type);
				if (!known || !token)
					throw new ServiceCliInputError(`--file must be TYPE:TOKEN with TYPE one of ${types.join(', ')}`);
				return { type: known, token };
			});
			return { files, withUrl: feishuBoolean(options, 'with-url'), userIdType: feishuUserIdType(options) };
		},
	}),
	feishuCommand('downloadDriveFile', {
		group: 'drive',
		name: 'download',
		output: 'fixed',
		argument: 'file-token',
		description: 'Download an uploaded Drive file, or one of its versions, to --out, or return Base64 with --json',
		examples: [
			{ command: 'woctl feishu drive download file_xxx --out ./report.pdf' },
			{ command: 'woctl feishu drive download file_xxx --json' },
		],
		options: [
			...feishuDownloadOptions,
			{ name: 'version', description: 'A version from drive version list (the current content when omitted)' },
		],
		requires: [{ when: ['out'], ports: ['writeBytes'], writePolicies: ['refuse'] }],
		table: feishuCliTable('resource'),
		input(context) {
			feishuDownloadTarget(context);
			const version = serviceCliString(context.options, 'version')?.trim();
			if (version !== undefined && !/^\d{1,19}$/u.test(version))
				throw new ServiceCliInputError('--version must be a version number');
			return {
				fileToken: feishuRefArg(context, 0, 'File token', ['file']),
				maxBytes: feishuInteger(context.options, 'max-bytes', 1, s.FEISHU_MAX_RESOURCE_BYTES),
				...(version === undefined ? {} : { version }),
			};
		},
		run(context) {
			const out = feishuDownloadTarget(context);
			return async (client, input, { signal }) => {
				const { data, contentType, filename } = await client.downloadDriveFile(input, { signal });
				const metadata = { fileToken: input.fileToken, byteLength: data.byteLength, contentType, filename };
				if (out === undefined) return { ...metadata, contentBase64: encodeFeishuBase64(data) };
				signal?.throwIfAborted();
				await context.writeBytes!(out, data, { existing: 'refuse', signal });
				return { ...metadata, path: out };
			};
		},
	}),
	feishuDriveUploadCommand,
	feishuCommand('createDriveFolder', {
		group: 'drive',
		name: 'mkdir',
		description: 'Create a folder in a Drive folder',
		examples: [{ command: 'woctl feishu drive mkdir --parent fld_xxx --name "Reports" --yes' }],
		options: [
			{ name: 'parent', description: 'Required parent folder token' },
			{ name: 'name', description: 'Required folder name' },
		],
		input: (context) => ({ parentToken: folder(context, 'parent'), name: feishuRequired(context.options, 'name') }),
	}),
	feishuCommand('copyDriveFile', {
		group: 'drive',
		name: 'copy',
		argument: 'file-token',
		description: 'Copy a Drive document or file into a folder under a new name',
		examples: [{ command: 'woctl feishu drive copy doc_xxx --type docx --to fld_xxx --name "Copy" --yes' }],
		options: [
			{ name: 'type', description: `Required type: ${s.FeishuDriveCopyTypeSchema.options.join(', ')}` },
			{ name: 'to', description: 'Required destination folder token' },
			{ name: 'name', description: 'Required name of the copy' },
		],
		input: (context) => ({
			...driveObject(context, s.FeishuDriveCopyTypeSchema.options),
			folderToken: folder(context, 'to'),
			name: feishuRequired(context.options, 'name'),
		}),
	}),
	feishuCommand('moveDriveFile', {
		group: 'drive',
		name: 'move',
		argument: 'file-token',
		description: 'Move a Drive document, file or folder into another folder; folders move asynchronously',
		examples: [
			{ command: 'woctl feishu drive move doc_xxx --type docx --to fld_xxx --yes' },
			{ command: 'woctl feishu drive move fld_xxx --type folder --to fld_yyy --yes --wait' },
		],
		options: [
			{ name: 'type', description: `Required type: ${s.FeishuDriveMoveTypeSchema.options.join(', ')}` },
			{ name: 'to', description: 'Required destination folder token' },
		],
		follow: driveTaskFollow,
		input: (context) => ({
			...driveObject(context, s.FeishuDriveMoveTypeSchema.options),
			folderToken: folder(context, 'to'),
		}),
	}),
	feishuCommand('deleteDriveFile', {
		group: 'drive',
		name: 'delete',
		argument: 'file-token',
		description: 'Delete a Drive document, file or folder; the deletion may run asynchronously',
		examples: [{ command: 'woctl feishu drive delete file_xxx --type file --yes --confirm-high-risk --wait' }],
		options: [{ name: 'type', description: `Required type: ${s.FeishuDriveDeleteTypeSchema.options.join(', ')}` }],
		follow: driveTaskFollow,
		input: (context) => driveObject(context, s.FeishuDriveDeleteTypeSchema.options),
	}),
	feishuCommand(['getDriveTask', 'getDriveImportTask', 'getDriveExportTask', 'getWikiTask'], {
		group: 'drive',
		name: 'task',
		argument: 'task-id',
		description:
			'Check an asynchronous Drive move or delete (default), or with --kind an import or export ticket or a wiki task',
		examples: [
			{ command: 'woctl feishu drive task 7xxxx --json' },
			{ command: 'woctl feishu drive task 7xxxx --kind import --json' },
			{ command: 'woctl feishu drive task 7xxxx --kind export --token doc_xxx --json' },
			{ command: 'woctl feishu drive task 7xxxx --kind wiki --task-type move --json' },
		],
		options: [
			{ name: 'kind', description: `Task kind: ${TASK_KINDS.join(', ')} (default task: a move or delete)` },
			{ name: 'token', description: 'With --kind export: the exported document token or link' },
			{
				name: 'task-type',
				description: `With --kind wiki: ${s.FeishuWikiTaskTypeSchema.options.join(', ')} (default move)`,
			},
		],
		select: ({ options }) => TASK_TOOLS[feishuEnum(options, 'kind', TASK_KINDS) ?? 'task'],
		input(context, tool) {
			const { args, options } = context;
			const id = feishuArg(args, 0, 'Task id');
			if (options.token !== undefined && tool !== 'getDriveExportTask')
				throw new ServiceCliInputError('--token applies to --kind export only');
			if (options['task-type'] !== undefined && tool !== 'getWikiTask')
				throw new ServiceCliInputError('--task-type applies to --kind wiki only');
			switch (tool) {
				case 'getDriveImportTask':
					return { ticket: id };
				case 'getDriveExportTask':
					return { ticket: id, token: feishuRefOption(context, 'token', EXPORT_REF_KINDS) };
				case 'getWikiTask':
					return { taskId: id, taskType: feishuEnum(options, 'task-type', s.FeishuWikiTaskTypeSchema.options) };
				default:
					return { taskId: id };
			}
		},
	}),
	feishuDriveMediaUploadAliasCommand,
	feishuDriveMediaUploadCommand,
	feishuDriveExportDownloadCommand,
	...feishuDriveTransferCommands,
	...feishuDriveFileCommands,
	...feishuDriveCommentCommands,
];
