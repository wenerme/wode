import { FeishuSpecUserScopes } from './specs/meta.gen';

/**
 * The OAuth scopes `woctl feishu auth login` asks a user for: the recommended set (`--recommend`) and the rules every
 * requested scope follows. Pure and browser-safe.
 */

export const FEISHU_OFFLINE_ACCESS = 'offline_access';

/**
 * At most this many scopes in one authorization request. Feishu's "obtain authorization code" page documents 200
 * (`scope`: "应用最多一次可以请求用户授予 200 个 scope"); older copies of the page said 50, which the 54 scopes
 * wode-feishu-cli's `--recommend` requested already exceeded. Not verified on a real tenant.
 */
export const FEISHU_LOGIN_SCOPES_MAX = 200;

/** A scope name as Feishu writes it (`domain:resource[:action]`), or one of the two special scopes. */
export function isFeishuOAuthScope(scope: string): boolean {
	return (
		scope.length <= 256 &&
		(scope === FEISHU_OFFLINE_ACCESS || scope === 'user_profile' || /^[a-z][\w.-]*(?::[\w.-]+)+$/iu.test(scope))
	);
}

/** Scopes from option values: comma or white space separated, in order, once each. */
export function parseFeishuScopes(values: readonly string[]): string[] {
	return [...new Set(values.flatMap((value) => value.split(/[\s,]+/u).filter(Boolean)))];
}

/** What wode-feishu-cli `auth login --recommend` requested (`src/commands/auth/scopes.ts`), unchanged. */
const WODE_FEISHU_CLI_SCOPES = [
	'auth:user.id:read',
	'contact:contact.base:readonly',
	'contact:user.base:readonly',
	'contact:user.basic_profile:readonly',
	'contact:user:search',
	'base:record:retrieve',
	'bitable:app:readonly',
	'docx:document',
	'docx:document:create',
	'docx:document:readonly',
	'docx:document:write_only',
	'docs:document.content:read',
	'docs:document.media:download',
	'docs:document.media:upload',
	'docs:document:copy',
	'docs:document:export',
	'docs:document:import',
	'docs:event:subscribe',
	'drive:drive',
	'drive:drive:readonly',
	'drive:drive.metadata:readonly',
	'drive:file:download',
	'drive:file:upload',
	'im:chat.members:read',
	'im:chat.members:write_only',
	'im:chat:create_by_user',
	'im:chat:read',
	'im:chat:update',
	'im:message',
	'im:message.group_msg:get_as_user',
	'im:message.p2p_msg:get_as_user',
	'im:message.reactions:read',
	'im:message.send_as_user',
	'im:message:readonly',
	'okr:okr',
	'okr:okr.content:readonly',
	'okr:okr:readonly',
	'search:docs:read',
	'search:message',
	'sheets:spreadsheet',
	'sheets:spreadsheet:readonly',
	'sheets:spreadsheet:create',
	'sheets:spreadsheet:read',
	'sheets:spreadsheet:write_only',
	'space:document:retrieve',
	'task:task:read',
	'task:task:write',
	'wiki:wiki',
	'wiki:node:create',
	'wiki:node:read',
	'wiki:node:retrieve',
	'wiki:space:read',
] as const;

/**
 * User scopes woctl's typed commands need that the list above lacks; `scopes.test.ts` checks every typed operation a
 * user may run against the whole set.
 */
const TYPED_COMMAND_SCOPES = [
	// Markdown into Docx blocks (docs create --markdown, docs write, docs push, docs diff --convert).
	'docx:document.block:convert',
	// Message images and files uploaded as the user.
	'im:resource',
	// Chat disband, managers and the upgraded announcement.
	'im:chat:delete',
	'im:chat.managers:write_only',
	'im:chat.announcement:read',
	'im:chat.announcement:write_only',
	// Drive move, delete and collaborators (as lark-cli `drive +move`, `+delete`, `+member-list`, `+member-remove`).
	'space:document:move',
	'space:document:delete',
	'docs:permission.member:retrieve',
	'docs:permission.member:delete',
	// Drive comments: creating needs its own scope; resolving, editing and deleting replies use write_only (as lark-cli
	// `drive +add-comment`, `+resolve-comment`, `+update-reply`, `+delete-reply`).
	'docs:document.comment:create',
	'docs:document.comment:write_only',
	// Calendars and events: reads, and event, attendee and RSVP writes and free/busy as lark-cli `calendar +create`,
	// `+update`, `+delete`, `+rsvp`, `+freebusy`, `+room-find` and `+suggestion` ask.
	'calendar:calendar:readonly',
	'calendar:calendar.event:create',
	'calendar:calendar.event:update',
	'calendar:calendar.event:delete',
	'calendar:calendar.event:reply',
	'calendar:calendar.free_busy:read',
	// The user's own chat settings (mute) and nickname, who may speak, and join requests (catalog `im.chat.*`; the
	// moderation and join request reads have no scope in the list above, live 99991679 on 2026-11-28).
	'im:chat.user_setting:write',
	'im:chat.nickname:write',
	'im:chat.moderation:read',
	'im:chat:moderation:write_only',
	'im:chat.membership_application:read',
	'im:chat.membership_application:write',
] as const;

/** `auth login --recommend`: wode-feishu-cli's list, the scopes typed commands need beyond it, and offline access. */
export const FEISHU_RECOMMENDED_USER_SCOPES: readonly string[] = [
	...new Set<string>([
		...WODE_FEISHU_CLI_SCOPES,
		...TYPED_COMMAND_SCOPES,
		...FeishuSpecUserScopes,
		FEISHU_OFFLINE_ACCESS,
	]),
];
