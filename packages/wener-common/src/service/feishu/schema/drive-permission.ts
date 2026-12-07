import { z } from 'zod';
import { cloudToken, dryRun } from './common';

/**
 * Drive collaborators, as lark-cli `drive +member-list`, `+member-add` and `+member-remove` model them: one member at
 * a time, identified by `memberType` and `memberId`. Wiki nodes and wiki-space members are not covered here.
 */
export const FeishuDrivePermissionTargetSchema = z.enum([
	'docx',
	'doc',
	'sheet',
	'bitable',
	'file',
	'folder',
	'mindnote',
	'slides',
	'minutes',
]);
/** Who a member ID names; `userid` is accepted for removal only (lark-cli `+member-add` does not offer it). */
export const FeishuDriveShareMemberTypeSchema = z.enum([
	'email',
	'openid',
	'unionid',
	'openchat',
	'opendepartmentid',
	'groupid',
	'appid',
]);
export const FeishuDriveMemberTypeSchema = z.enum([...FeishuDriveShareMemberTypeSchema.options, 'userid']);
/**
 * The ID-type words the IM and contact commands use (`open_id`, `union_id`, `user_id`, `chat_id` …), mapped to the
 * permission API's own values, so the same spelling works everywhere.
 */
export const FEISHU_DRIVE_MEMBER_TYPE_ALIASES: Readonly<Record<string, z.infer<typeof FeishuDriveMemberTypeSchema>>> = {
	open_id: 'openid',
	union_id: 'unionid',
	user_id: 'userid',
	chat_id: 'openchat',
	open_chat_id: 'openchat',
	department_id: 'opendepartmentid',
	open_department_id: 'opendepartmentid',
	group_id: 'groupid',
	app_id: 'appid',
};
export const FeishuDrivePermSchema = z.enum(['view', 'edit', 'full_access']);

/**
 * The member type an ID's own shape implies (`ou_` open ID, `on_` union ID, `oc_` chat, `od-` department, an email),
 * as lark-cli checks it against `--member-type`; `undefined` when the shape does not tell.
 */
export function feishuDriveMemberTypeOf(memberId: string): string | undefined {
	if (memberId.includes('@')) return 'email';
	if (memberId.startsWith('ou_')) return 'openid';
	if (memberId.startsWith('on_')) return 'unionid';
	if (memberId.startsWith('oc_')) return 'openchat';
	if (/^od[-_]/u.test(memberId)) return 'opendepartmentid';
	return undefined;
}

/**
 * The fixed refusal for a member the requested identity or ID cannot name, or `undefined`. lark-cli refuses
 * department collaborators and notifications for bots, and IDs whose shape names another member type.
 */
export function feishuDriveMemberRefusal(
	member: { memberType: string; memberId: string; needNotification?: boolean },
	identity: string | undefined,
): string | undefined {
	const implied = feishuDriveMemberTypeOf(member.memberId);
	if (implied && implied !== member.memberType)
		return `The member ID has the shape of ${implied}, not ${member.memberType}`;
	if (identity === 'user') return undefined;
	if (member.memberType === 'opendepartmentid') return 'A department collaborator needs the user identity';
	if (member.needNotification !== undefined) return 'Notifying a collaborator needs the user identity';
	return undefined;
}
/** A member ID ends up in a path for removal; the client refuses separators and dot segments there as well. */
const memberId = z
	.string()
	.trim()
	.min(1)
	.max(256)
	.regex(/^[^\s/\\?#%]+$/u, 'Member ID must not contain whitespace, separators or escapes');
const target = { token: cloudToken, type: FeishuDrivePermissionTargetSchema };
const member = z.looseObject({
	member_type: z.string().optional(),
	member_id: z.string().optional(),
	perm: z.string().optional(),
	type: z.string().optional(),
});

/** `name,type,avatar,external_label` or `*`: extra member fields to return. */
export const FeishuDriveMemberFieldsSchema = z
	.string()
	.regex(/^(?:\*|(?:name|type|avatar|external_label)(?:,(?:name|type|avatar|external_label))*)$/u);
export const FeishuListDriveMembersInputSchema = z.strictObject({
	...target,
	fields: FeishuDriveMemberFieldsSchema.optional(),
});
export const FeishuListDriveMembersOutputSchema = z.looseObject({ items: z.array(member).optional() });

export const FeishuAddDriveMemberInputSchema = z.strictObject({
	dryRun,
	...target,
	memberType: FeishuDriveShareMemberTypeSchema,
	memberId,
	perm: FeishuDrivePermSchema,
	/** Feishu notifies the member in-app; only a user may ask for it. */
	needNotification: z.boolean().optional(),
});
export const FeishuAddDriveMemberOutputSchema = z.looseObject({ member });

export const FeishuRemoveDriveMemberInputSchema = z.strictObject({
	dryRun,
	...target,
	memberType: FeishuDriveMemberTypeSchema,
	memberId,
});
export const FeishuRemoveDriveMemberOutputSchema = z.looseObject({});
