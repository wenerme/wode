import { getFeishuApiSummary } from '@wener/client/feishu/openapi';
import { describe, expect, it } from 'vitest';
import { type FeishuOperationName, FeishuServiceContract } from './FeishuServiceContract';
import { FeishuSpecUncataloguedScopes } from './specs/meta.gen';
import {
	FEISHU_LOGIN_SCOPES_MAX,
	FEISHU_RECOMMENDED_USER_SCOPES,
	isFeishuOAuthScope,
	parseFeishuScopes,
} from './scopes';

/**
 * The user scopes of operations the generated catalog does not list (the catalog gives "any one of" lists for the
 * others). Each requirement is a list of alternatives, any one of which grants it. Sources: lark-cli shortcut scopes
 * (`shortcuts/*`: UserScopes, else Scopes) where a shortcut does the same call, else the Feishu API page's
 * "权限要求（满足任一）". A new user operation outside the catalog must be added here or to `NO_SCOPE`.
 */
const UNCATALOGUED: Partial<Record<FeishuOperationName, readonly (readonly string[])[]>> = {
	// lark-cli `im +messages-send` and `+messages-reply` UserScopes.
	sendMessage: [['im:message.send_as_user'], ['im:message']],
	replyMessage: [['im:message.send_as_user'], ['im:message']],
	// lark-cli `im +chat-messages-list` and `+messages-mget` UserScopes (the reaction scope there is for enrichment).
	listMessage: [['im:message.group_msg:get_as_user'], ['im:message.p2p_msg:get_as_user']],
	getMessage: [['im:message.group_msg:get_as_user'], ['im:message.p2p_msg:get_as_user']],
	mgetMessages: [['im:message.group_msg:get_as_user'], ['im:message.p2p_msg:get_as_user']],
	// `im/v1/chat_p2p/batch_query`: lark-cli `+chat-messages-list --user-id` declares the chat read scopes for it.
	getP2pChats: [['im:chat:read', 'im:chat:readonly', 'im:chat']],
	// lark-cli `im +messages-search`.
	searchMessages: [['search:message']],
	// lark-cli `im +messages-resources-download`.
	downloadMessageResource: [['im:message:readonly', 'im:message']],
	// lark-cli `im +chat-list` and `+chat-search`.
	listChat: [['im:chat:read', 'im:chat:readonly', 'im:chat']],
	searchChat: [['im:chat:read', 'im:chat:readonly', 'im:chat']],
	// Feishu "解散群": 获取与更新群组信息 or 解散群.
	deleteChat: [['im:chat', 'im:chat:delete']],
	// Feishu "群公告概述": 查看群公告信息 to read, 更新群公告内容 to write.
	getChatAnnouncement: [['im:chat.announcement:read']],
	listChatAnnouncementBlocks: [['im:chat.announcement:read']],
	createChatAnnouncementBlocks: [['im:chat.announcement:write_only']],
	deleteChatAnnouncementBlocks: [['im:chat.announcement:write_only']],
	// contact/v3 users and departments (basic information).
	getUser: [['contact:user.base:readonly', 'contact:contact.base:readonly']],
	getDepartment: [['contact:contact.base:readonly', 'contact:department.base:readonly']],
	listDepartments: [['contact:contact.base:readonly', 'contact:department.base:readonly']],
	listDepartmentUsers: [['contact:contact.base:readonly', 'contact:user.base:readonly']],
	// lark-cli `contact +search-user` Scopes, and `+get-user` UserScopes (basic_batch as user).
	searchUsers: [['contact:user:search']],
	batchGetUserBasics: [['contact:user.basic_profile:readonly']],
	// JSON-spec domains export their uncatalogued user scope requirements automatically via `specs/meta.gen.ts`.
	...(FeishuSpecUncataloguedScopes as Partial<Record<FeishuOperationName, readonly (readonly string[])[]>>),
	// lark-cli `calendar +rsvp`, `+freebusy`, `+room-find` and `+suggestion` Scopes; the free/busy pages also accept
	// calendar read or write access.
	replyCalendarEvent: [['calendar:calendar.event:reply', 'calendar:calendar']],
	batchGetCalendarFreebusy: [['calendar:calendar.free_busy:read', 'calendar:calendar:readonly', 'calendar:calendar']],
	findCalendarRooms: [['calendar:calendar.free_busy:read']],
	suggestCalendarTimes: [['calendar:calendar.free_busy:read']],
	// lark-cli `drive +search`, `+download`, `docs +media-download`, `drive +upload`.
	searchDriveFiles: [['search:docs:read']],
	downloadDriveFile: [['drive:file:download', 'drive:drive', 'drive:drive:readonly']],
	downloadDriveMedia: [['docs:document.media:download']],
	uploadDriveFile: [['drive:file:upload', 'drive:drive']],
	prepareDriveUpload: [['drive:file:upload', 'drive:drive']],
	uploadDriveFilePart: [['drive:file:upload', 'drive:drive']],
	finishDriveUpload: [['drive:file:upload', 'drive:drive']],
	// lark-cli `drive +move`, `+delete`, `+member-list`, `+member-remove` (`+task_result` declares none).
	moveDriveFile: [['space:document:move']],
	deleteDriveFile: [['space:document:delete'], ['drive:drive.metadata:readonly']],
	listDriveMembers: [['docs:permission.member:retrieve']],
	removeDriveMember: [['docs:permission.member:delete']],
	// Docx v1 (lark-cli `docs +create`, `+update`, `+media-insert`); the conversion has one scope only.
	getDocxDocument: [['docx:document:readonly', 'docx:document']],
	getDocxRawContent: [['docx:document:readonly', 'docx:document']],
	listDocxBlocks: [['docx:document:readonly', 'docx:document']],
	getDocxBlock: [['docx:document:readonly', 'docx:document']],
	createDocxDocument: [['docx:document:create', 'docx:document']],
	convertDocxMarkdown: [['docx:document.block:convert']],
	createDocxBlockDescendants: [['docx:document:write_only', 'docx:document']],
	deleteDocxBlockChildren: [['docx:document:write_only', 'docx:document']],
	uploadDocxImage: [['docs:document.media:upload']],
	replaceDocxImage: [['docx:document:write_only', 'docx:document']],
	// Sheets v2 values, v3 sheets/query and sheets_batch_update (lark-cli `sheets +…` read and write_only).
	listSheets: [['sheets:spreadsheet:read', 'sheets:spreadsheet:readonly', 'sheets:spreadsheet']],
	readSpreadsheetValues: [['sheets:spreadsheet:read', 'sheets:spreadsheet:readonly', 'sheets:spreadsheet']],
	writeSpreadsheetValues: [['sheets:spreadsheet:write_only', 'sheets:spreadsheet']],
	appendSpreadsheetValues: [['sheets:spreadsheet:write_only', 'sheets:spreadsheet']],
	addSheet: [['sheets:spreadsheet:write_only', 'sheets:spreadsheet']],
	// Bitable v1 (Feishu "多维表格概述": 查看、评论和导出多维表格 = bitable:app:readonly, or bitable:app).
	getBaseApp: [['bitable:app:readonly', 'bitable:app']],
	listBaseTables: [['bitable:app:readonly', 'bitable:app']],
	listBaseFields: [['bitable:app:readonly', 'bitable:app']],
	searchBaseRecords: [['bitable:app:readonly', 'bitable:app', 'base:record:retrieve']],
	// lark-cli `drive +import` (media upload and import task), `+export` (all four of its Scopes), `+export-download`,
	// and `+task_result` (import/export: drive.metadata readonly; wiki: wiki:space:read).
	uploadDriveMedia: [['docs:document.media:upload']],
	prepareDriveMediaUpload: [['docs:document.media:upload']],
	uploadDriveMediaPart: [['docs:document.media:upload']],
	finishDriveMediaUpload: [['docs:document.media:upload']],
	createDriveImportTask: [['docs:document:import']],
	getDriveImportTask: [['drive:drive.metadata:readonly']],
	createDriveExportTask: [
		['docs:document:export'],
		['docs:document.content:read'],
		['docx:document:readonly'],
		['drive:drive.metadata:readonly'],
	],
	getDriveExportTask: [['drive:drive.metadata:readonly']],
	downloadDriveExport: [['docs:document:export']],
	getWikiTask: [['wiki:space:read']],
	// lark-cli `drive +upload --file-token` (replacing upload), `+version-history`, `+version-revert`, `+version-delete`.
	replaceDriveFile: [['drive:file:upload', 'drive:drive']],
	prepareDriveReplace: [['drive:file:upload', 'drive:drive']],
	listDriveFileVersions: [['drive:file:download', 'drive:drive', 'drive:drive:readonly']],
	revertDriveFileVersion: [['drive:file:upload', 'drive:drive']],
	deleteDriveFileVersion: [['drive:file:upload', 'drive:drive']],
	// lark-cli `wiki +move` (node and docs-to-wiki; its node lookup needs wiki:node:read), `+move-to-drive` (an OR-set of
	// wiki:wiki, wiki:node:move, space:document:move), `+node-delete` (wiki:node:create, and wiki:node:retrieve for its
	// lookup), `+delete-space` (wiki:space:write_only); renaming follows the Feishu page ("更新知识空间节点标题":
	// wiki:wiki or wiki:node:update).
	moveWikiNode: [['wiki:node:move', 'wiki:wiki']],
	moveDocsToWiki: [['wiki:node:move', 'wiki:wiki']],
	moveWikiNodeToDrive: [['space:document:move', 'wiki:node:move', 'wiki:wiki']],
	renameWikiNode: [['wiki:node:update', 'wiki:wiki']],
	deleteWikiNode: [['wiki:node:create', 'wiki:wiki']],
	deleteWikiSpace: [['wiki:space:write_only', 'wiki:wiki']],
	// lark-cli `drive +search` and `docs +search`.
	searchDocs: [['search:docs:read']],
};

/** User operations that need no scope of their own, and why. */
const NO_SCOPE: Partial<Record<FeishuOperationName, string>> = {
	whoami: 'authen/v1/user_info answers for any user token',
	getCurrentUser: 'authen/v1/user_info answers for any user token (lark-cli +get-user without an ID)',
	getDriveTask: 'lark-cli drive +task_result declares no scope; the task belongs to the caller',
	request: 'raw OpenAPI requests need the scopes of whatever API they call',
	listApi: 'reads the local catalog only',
	describeApi: 'reads the local catalog only',
	callReadApi: 'catalog calls need the scopes of the API called (api describe lists them)',
	callWriteApi: 'catalog calls need the scopes of the API called (api describe lists them)',
};

describe('Feishu recommended user scopes', () => {
	const recommended = new Set(FEISHU_RECOMMENDED_USER_SCOPES);
	const operations = Object.entries(FeishuServiceContract) as [
		FeishuOperationName,
		{ '~orpc': { meta: { identities: readonly string[]; catalog?: string } } },
	][];

	it('covers every typed operation a user may run, or names why it needs no scope', () => {
		const uncovered: string[] = [];
		for (const [name, procedure] of operations) {
			const { identities, catalog } = procedure['~orpc'].meta;
			if (!identities.includes('user') || Object.hasOwn(NO_SCOPE, name)) continue;
			const catalogScopes = catalog ? getFeishuApiSummary(catalog)?.scopes : undefined;
			const requirements = catalogScopes?.length ? [catalogScopes] : UNCATALOGUED[name];
			if (!requirements) {
				uncovered.push(`${name} has no known user scope`);
				continue;
			}
			for (const alternatives of requirements)
				if (!alternatives.some((scope) => recommended.has(scope)))
					uncovered.push(`${name} needs one of ${alternatives.join(', ')}`);
		}
		expect(uncovered).toEqual([]);
	});

	it('keeps its tables in step with the contract', () => {
		const names = new Set(operations.map(([name]) => name));
		for (const name of [...Object.keys(UNCATALOGUED), ...Object.keys(NO_SCOPE)])
			expect(names.has(name as never)).toBe(true);
		// The table is only for operations outside the catalog, which users may run.
		for (const name of Object.keys(UNCATALOGUED) as FeishuOperationName[]) {
			const { identities, catalog } = FeishuServiceContract[name]['~orpc'].meta;
			expect({ name, catalog, user: identities.includes('user') }).toEqual({ name, catalog: undefined, user: true });
		}
	});

	it('holds valid, distinct scopes within one authorization request, offline access included', () => {
		expect(FEISHU_RECOMMENDED_USER_SCOPES.every(isFeishuOAuthScope)).toBe(true);
		expect(new Set(FEISHU_RECOMMENDED_USER_SCOPES).size).toBe(FEISHU_RECOMMENDED_USER_SCOPES.length);
		expect(FEISHU_RECOMMENDED_USER_SCOPES.length).toBeLessThanOrEqual(FEISHU_LOGIN_SCOPES_MAX);
		expect(FEISHU_RECOMMENDED_USER_SCOPES).toContain('offline_access');
		// wode-feishu-cli's list comes first and whole, so a context it signed in keeps working.
		expect(FEISHU_RECOMMENDED_USER_SCOPES.slice(0, 3)).toEqual([
			'auth:user.id:read',
			'contact:contact.base:readonly',
			'contact:user.base:readonly',
		]);
		expect(FEISHU_RECOMMENDED_USER_SCOPES).toHaveLength(128);
		// Guard uncatalogued user-only spec operations against self-referential scope drift.
		for (const scope of [
			'task:task:read',
			'task:tasklist:read',
			'task:comment:write',
			'bitable:app',
			'mail:user_mailbox:readonly',
		]) {
			expect(FEISHU_RECOMMENDED_USER_SCOPES).toContain(scope);
		}
		for (const op of ['searchTasks', 'listRelatedTasks', 'searchTasklists', 'listMailSignatures'] as const) {
			expect(FeishuServiceContract[op]['~orpc'].meta.identities).toEqual(['user']);
			expect(UNCATALOGUED[op]?.length).toBeGreaterThan(0);
		}
	});

	it('parses scopes from option values: comma or space separated, once each, in order', () => {
		expect(parseFeishuScopes(['a:b,c:d  a:b', ' e:f\t', ''])).toEqual(['a:b', 'c:d', 'e:f']);
		for (const scope of ['offline_access', 'user_profile', 'im:message', 'docx:document.block:convert'])
			expect(isFeishuOAuthScope(scope)).toBe(true);
		for (const scope of ['invalid', 'a b', 'im:', ':x', `a:${'x'.repeat(256)}`, 'im:message?x'])
			expect(isFeishuOAuthScope(scope)).toBe(false);
	});
});
