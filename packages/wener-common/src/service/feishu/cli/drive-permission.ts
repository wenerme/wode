import { type ServiceCliInputContext, serviceCliString } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import * as s from '../schema';
import { feishuCommand } from './command';
import { feishuArg, feishuChoice, feishuEnum, feishuFlag, feishuRequired } from './input';
import { feishuCliTable } from './output';
import { feishuRefToken } from './ref';

/**
 * Drive collaborators, after lark-cli `drive +member-list`, `+member-add` and `+member-remove`: one member per call,
 * named by `--member-type` and `--member-id`. The resource is a token with `--type`, or a link whose kind is the type.
 */

const TARGETS = s.FeishuDrivePermissionTargetSchema.options;
const targetOptions = [
	{ name: 'type', description: `Resource type for a bare token: ${TARGETS.join(', ')}; a link names its own` },
];
const memberOptions = (types: readonly string[]) => [
	{
		name: 'member-type',
		description:
			`How --member-id is read: ${types.join(', ')}; the IM spellings ` +
			`(${Object.keys(aliasesFor(types)).join(', ')}) are accepted too`,
	},
	{ name: 'member-id', description: 'One collaborator ID or email' },
];
/** The aliases that name one of `types`. */
function aliasesFor<T extends string>(types: readonly T[]): Record<string, T> {
	return Object.fromEntries(
		Object.entries(s.FEISHU_DRIVE_MEMBER_TYPE_ALIASES).filter(([, value]) => types.includes(value as T)),
	) as Record<string, T>;
}

/** The resource: a link decides its type, and `--type` must agree; a bare token needs `--type`. */
function target(context: ServiceCliInputContext) {
	const explicit = feishuEnum(context.options, 'type', TARGETS);
	const { token, kind } = feishuRefToken(context, feishuArg(context.args, 0, 'Token'), 'Token', TARGETS);
	if (kind && explicit && kind !== explicit)
		throw new ServiceCliInputError(`--type ${explicit} does not match the ${kind} link`);
	const type = kind ?? explicit;
	if (!type) throw new ServiceCliInputError(`--type is required for a bare token: ${TARGETS.join(', ')}`);
	return { token, type };
}

/**
 * One member, checked as the service checks it (an ID whose shape names another type, a department or a notification
 * without the user identity), with the CLI's own remedy. The ID is never echoed.
 */
function member<T extends string>(context: ServiceCliInputContext, types: readonly T[], needNotification?: boolean) {
	const accepted = { ...Object.fromEntries(types.map((type) => [type, type])), ...aliasesFor(types) } as Record<
		string,
		T
	>;
	const memberType = feishuChoice(context.options, 'member-type', accepted);
	if (!memberType) throw new ServiceCliInputError(`--member-type is required: ${types.join(', ')}`);
	const memberId = feishuRequired(context.options, 'member-id').trim();
	if (memberId.includes(',')) throw new ServiceCliInputError('--member-id takes one collaborator per call');
	const refused = s.feishuDriveMemberRefusal({ memberType, memberId, needNotification }, context.identity);
	if (refused) throw new ServiceCliInputError(context.identity === 'user' ? refused : `${refused}; pass --as user`);
	return { memberType, memberId };
}

export const feishuDrivePermissionCommands = [
	feishuCommand('listDriveMembers', {
		group: 'drive',
		name: 'members',
		argument: 'token',
		description: 'List the collaborators of a Drive document, file or folder (a token with --type, or a link)',
		examples: [
			{ command: 'woctl feishu drive members https://acme.feishu.cn/docx/doxcnXXXX --json' },
			{ command: 'woctl feishu drive members fld_xxx --type folder --fields name,type' },
		],
		options: [
			...targetOptions,
			{ name: 'fields', description: 'Extra member fields: name, type, avatar, external_label (comma-separated) or *' },
		],
		input: (context) => ({ ...target(context), fields: serviceCliString(context.options, 'fields') }),
		table: feishuCliTable('driveMembers'),
	}),
	feishuCommand('addDriveMember', {
		group: 'drive',
		name: 'share',
		argument: 'token',
		description:
			'Grant one collaborator view (default), edit or full access to a Drive document, file or folder; --notify ' +
			'(user identity only) has Feishu notify them',
		examples: [
			{
				command:
					'woctl feishu drive share https://acme.feishu.cn/docx/doxcnXXXX --member-type openid --member-id ou_xxx ' +
					'--perm edit --yes --confirm-high-risk',
			},
		],
		options: [
			...targetOptions,
			...memberOptions(s.FeishuDriveShareMemberTypeSchema.options),
			{ name: 'perm', description: `${s.FeishuDrivePermSchema.options.join(', ')} (default view)` },
			{ name: 'notify', type: 'boolean', description: 'Have Feishu notify the collaborator in-app; off by default' },
		],
		input(context) {
			const resource = target(context);
			const needNotification = feishuFlag(context.options, 'notify');
			return {
				...resource,
				...member(context, s.FeishuDriveShareMemberTypeSchema.options, needNotification),
				perm: feishuEnum(context.options, 'perm', s.FeishuDrivePermSchema.options) ?? 'view',
				...(needNotification ? { needNotification } : {}),
			};
		},
	}),
	feishuCommand('removeDriveMember', {
		group: 'drive',
		name: 'unshare',
		argument: 'token',
		description: 'Remove one collaborator from a Drive document, file or folder',
		examples: [
			{
				command:
					'woctl feishu drive unshare doxcnXXXX --type docx --member-type email --member-id a@example.com --yes ' +
					'--confirm-high-risk',
			},
		],
		options: [...targetOptions, ...memberOptions(s.FeishuDriveMemberTypeSchema.options)],
		input: (context) => ({ ...target(context), ...member(context, s.FeishuDriveMemberTypeSchema.options) }),
	}),
];
