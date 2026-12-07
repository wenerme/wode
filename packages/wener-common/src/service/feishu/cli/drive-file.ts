import { isFeishuLink, parseFeishuRef, type FeishuRefKind } from '@wener/client/feishu/resolve';
import { type ServiceCliInputContext, serviceCliString } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { FeishuCliCommand } from '../IFeishuService';
import * as s from '../schema';
import { feishuPatchDriveTextPlan, feishuRenameDriveFilePlan } from '../flows/drive-file';
import { feishuCommand } from './command';
import { feishuLocalPath, feishuWriteRefused } from './docs-render';
import { feishuArg, feishuEnum, feishuInteger, feishuOptions, feishuPageInput, feishuRequired } from './input';
import { feishuAssertBrand, feishuRefArg, feishuRefToken } from './ref';

/**
 * Drive file edits and versions: `drive rename` (keeping a file's extension), `drive version list|revert|delete`, and
 * Drive Markdown files (`drive markdown fetch|patch`, as lark-cli `markdown +fetch` and `+patch`; creating and
 * overwriting one are `drive upload` and `drive upload --replace`).
 */

const MIB = 1024 * 1024;
/** Link kinds a rename takes, besides a wiki node. */
const RENAME_KINDS = [
	'docx',
	'sheet',
	'bitable',
	'slides',
	'file',
	'folder',
] as const satisfies readonly FeishuRefKind[];

/** The object a rename targets: a link names its type (a wiki link its node), a bare token needs `--type`. */
function renameTarget(context: ServiceCliInputContext) {
	const declared = feishuEnum(context.options, 'type', s.FeishuDriveRenameTypeSchema.options);
	const value = feishuArg(context.args, 0, 'File token');
	let token: string;
	let kind: string | undefined;
	const ref = isFeishuLink(value.trim()) ? parseFeishuRef(value.trim()) : undefined;
	if (ref?.kind === 'wiki') {
		// A wiki node is renamed by its node token, which the link carries.
		if (!ref.supported || !ref.token) throw new ServiceCliInputError('File token must be a whole wiki link');
		feishuAssertBrand(context, ref.brand);
		token = ref.token;
		kind = 'wiki';
	} else ({ token, kind } = feishuRefToken(context, value, 'File token', RENAME_KINDS));
	if (kind !== undefined && declared !== undefined && kind !== declared)
		throw new ServiceCliInputError(`--type ${declared} does not match the ${kind} link`);
	const type = (kind ?? declared) as (typeof s.FeishuDriveRenameTypeSchema.options)[number] | undefined;
	if (!type)
		throw new ServiceCliInputError(
			`--type is required for a token: ${s.FeishuDriveRenameTypeSchema.options.join(', ')}`,
		);
	return { fileToken: token, type };
}

const renameCommand = feishuCommand(['batchGetDriveMetadata', 'renameDriveFile'], {
	group: 'drive',
	name: 'rename',
	argument: 'file-token',
	description:
		'Rename a Drive file, folder, Docx, sheet, Base, slides or wiki node (by its node token); a file title is its ' +
		"whole name: the current name is read first, a title without an extension keeps the file's, another extension is " +
		'refused unless --exact',
	examples: [
		{ command: 'woctl feishu drive rename https://acme.feishu.cn/docx/doxcnXXXX --title "Plan v2" --yes' },
		{ command: 'woctl feishu drive rename box_xxx --type file --title "report-final" --yes' },
	],
	options: [
		{ name: 'type', description: `Type for a bare token: ${s.FeishuDriveRenameTypeSchema.options.join(', ')}` },
		{ name: 'title', description: 'Required new title' },
		{
			name: 'exact',
			type: 'boolean',
			description: "With --type file: rename to the title as given, without reading or keeping the file's extension",
		},
	],
	// Only a file under the extension rule reads its current name first.
	select(context) {
		const { type } = renameTarget(context);
		return type === 'file' && context.options.exact !== true
			? ['batchGetDriveMetadata', 'renameDriveFile']
			: 'renameDriveFile';
	},
	steps(context) {
		const target = renameTarget(context);
		if (context.options.exact === true && target.type !== 'file')
			throw new ServiceCliInputError('--exact applies to --type file only');
		return feishuRenameDriveFilePlan({
			...target,
			title: feishuRequired(context.options, 'title'),
			...(target.type === 'file' ? { extension: context.options.exact === true ? 'exact' : 'keep' } : {}),
		});
	},
});

const fileArg = (context: ServiceCliInputContext) => feishuRefArg(context, 0, 'File token', ['file']);
const versionOption = { name: 'version', description: 'Required version, as drive version list shows it' } as const;
const version = (context: ServiceCliInputContext) => {
	const value = feishuRequired(context.options, 'version').trim();
	if (!/^\d{1,19}$/u.test(value)) throw new ServiceCliInputError('--version must be a version number');
	return value;
};

const versionCommands = [
	feishuCommand('listDriveFileVersions', {
		pagination: {},
		group: 'drive version',
		name: 'list',
		argument: 'file-token',
		description:
			'List the versions of an uploaded Drive file, newest first (a replacing upload adds one); download one with ' +
			'drive download --version',
		examples: [{ command: 'woctl feishu drive version list box_xxx --json' }],
		options: [...feishuOptions.page(200)],
		input: (context) => {
			const { pageSize, pageToken } = feishuPageInput(context.options, 200);
			if (pageToken !== undefined && !/^\d{1,19}$/u.test(pageToken))
				throw new ServiceCliInputError('--page-token must be the pageToken of a previous result');
			return { fileToken: fileArg(context), pageSize, pageToken };
		},
	}),
	feishuCommand('revertDriveFileVersion', {
		group: 'drive version',
		name: 'revert',
		argument: 'file-token',
		description: "Make a version an uploaded file's current content again (Feishu adds a version)",
		examples: [{ command: 'woctl feishu drive version revert box_xxx --version 7xxxx --yes --confirm-high-risk' }],
		options: [versionOption],
		input: (context) => ({ fileToken: fileArg(context), version: version(context) }),
	}),
	feishuCommand('deleteDriveFileVersion', {
		group: 'drive version',
		name: 'delete',
		argument: 'file-token',
		description: 'Delete one version of an uploaded file for good',
		examples: [{ command: 'woctl feishu drive version delete box_xxx --version 7xxxx --yes --confirm-high-risk' }],
		options: [versionOption],
		input: (context) => ({ fileToken: fileArg(context), version: version(context) }),
	}),
];

const OVERWRITE = '; pass --overwrite to replace it';

const markdownCommands = [
	feishuCommand('downloadDriveFile', {
		group: 'drive markdown',
		name: 'fetch',
		argument: 'file-token',
		description:
			'Read a Markdown (or other UTF-8 text) file in Drive, or one of its versions, as text, or write it to a new ' +
			`local file with --out; create one with ${FeishuCliCommand} drive upload, overwrite it with drive upload --replace`,
		examples: [
			{ command: 'woctl feishu drive markdown fetch box_xxx --output value --format content' },
			{ command: 'woctl feishu drive markdown fetch box_xxx --version 7xxxx --out notes.md' },
		],
		options: [
			{ name: 'version', description: 'A version from drive version list (the current content when omitted)' },
			{ name: 'out', description: 'Write the file to this new local path instead of returning its text' },
			{
				name: 'overwrite',
				type: 'boolean',
				description: 'Replace an existing --out file in one step; a link or anything but a regular file is refused',
			},
			{ name: 'max-bytes', description: `Largest file read, at most ${s.FEISHU_MAX_RESOURCE_BYTES / MIB} MiB` },
		],
		requires: [
			{ when: ['out'], ports: ['writeBytes'], writePolicies: ['refuse'] },
			{ when: ['overwrite'], writePolicies: ['replace'] },
		],
		input(context) {
			const { options } = context;
			const value = serviceCliString(options, 'version');
			if (value !== undefined && !/^\d{1,19}$/u.test(value.trim()))
				throw new ServiceCliInputError('--version must be a version number');
			if (options.overwrite === true && options.out === undefined)
				throw new ServiceCliInputError('--overwrite applies only with --out');
			feishuLocalPath(serviceCliString(options, 'out'), 'out');
			return {
				fileToken: fileArg(context),
				maxBytes: feishuInteger(options, 'max-bytes', 1, s.FEISHU_MAX_RESOURCE_BYTES),
				...(value === undefined ? {} : { version: value.trim() }),
			};
		},
		run(context) {
			const out = feishuLocalPath(serviceCliString(context.options, 'out'), 'out');
			const overwrite = context.options.overwrite === true;
			return async (client, input, { signal }) => {
				const { data, filename } = await client.downloadDriveFile(input, { signal });
				const metadata = {
					fileToken: input.fileToken,
					...(input.version === undefined ? {} : { version: input.version }),
					...(filename === undefined ? {} : { filename }),
					bytes: data.byteLength,
				};
				if (out !== undefined) {
					signal?.throwIfAborted();
					try {
						await context.writeBytes!(out, data, { existing: overwrite ? 'replace' : 'refuse', signal });
					} catch (error) {
						signal?.throwIfAborted();
						throw feishuWriteRefused(error, '--out', overwrite ? '' : OVERWRITE);
					}
					return { ...metadata, path: out };
				}
				let content: string;
				try {
					content = new TextDecoder('utf-8', { fatal: true }).decode(data);
				} catch {
					throw new ServiceCliInputError(
						`The file is not UTF-8 text; download it with ${FeishuCliCommand} drive download`,
					);
				}
				return { ...metadata, content };
			};
		},
	}),
	feishuCommand(['listDriveFileVersions', 'downloadDriveFile', 'batchGetDriveMetadata', 'replaceDriveFile'], {
		group: 'drive markdown',
		name: 'patch',
		argument: 'file-token',
		description:
			'Patch a Markdown (or other UTF-8 text) file in Drive: read its newest version, download it, replace every ' +
			'match of --find with --replace locally, read the version again and replace the file with the result (Feishu ' +
			'adds a version; versionBefore names the one replaced). Nothing is written when nothing matches, or when the ' +
			'file changed meanwhile (conflict, exit 1); a change in the moment between the last check and the write is ' +
			'still overwritten (it stays in the version history)',
		exitCode: (value) => ((value as { conflict?: unknown } | undefined)?.conflict ? 1 : 0),
		examples: [
			{
				command:
					'woctl feishu drive markdown patch box_xxx --find "Status: draft" --replace "Status: final" --yes --confirm-high-risk',
			},
			{ command: "woctl feishu drive markdown patch box_xxx --regex --find 'v(\\d+)' --replace 'v$1.1' --dry-run" },
		],
		options: [
			{ name: 'find', description: 'Required text to find (exact, case-sensitive), @file or - for stdin' },
			{ name: 'replace', description: 'Required replacement text (may be empty), @file or - for stdin' },
			{
				name: 'regex',
				type: 'boolean',
				description: 'Read --find as a JavaScript regular expression; --replace may then use $1 and $<name>',
			},
			{ name: 'max-bytes', description: `Largest file read, at most ${s.FEISHU_MAX_RESOURCE_BYTES / MIB} MiB` },
		],
		async steps(context) {
			const { options } = context;
			const fileToken = fileArg(context);
			const find = serviceCliString(options, 'find');
			const replace = serviceCliString(options, 'replace');
			if (!find) throw new ServiceCliInputError('--find is required');
			if (replace === undefined) throw new ServiceCliInputError('--replace is required');
			const maxBytes = feishuInteger(options, 'max-bytes', 1, s.FEISHU_MAX_RESOURCE_BYTES);
			// Files and stdin are read last, after every other check; the text is taken exactly as read.
			const read = (value: string, label: string) => context.readText(value, { label, maxBytes: MIB });
			return feishuPatchDriveTextPlan({
				fileToken,
				find: await read(find, 'Feishu --find'),
				replace: await read(replace, 'Feishu --replace'),
				regex: options.regex === true,
				...(maxBytes === undefined ? {} : { maxBytes }),
			});
		},
	}),
];

export const feishuDriveFileCommands = [renameCommand, ...versionCommands, ...markdownCommands];
