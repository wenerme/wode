import { getFeishuApiSummary } from '@wener/client/feishu/openapi';
import { describe, expect, it } from 'vitest';
import { type FeishuOperationName, FeishuServiceContract } from '../FeishuServiceContract';
import { FeishuSpecStricterThanCatalog, FeishuSpecUncataloguedAuth } from '../specs/meta.gen';

/**
 * Typed operations declare their generated catalog entry in the contract (`meta.catalog`). Operations missing from
 * the catalog (for example message send/reply/edit, Docx and Sheets v2 values) are checked against upstream
 * shortcuts below instead; see the 2026-11-20 review log.
 */
const names = Object.keys(FeishuServiceContract) as FeishuOperationName[];
const catalogued = names.flatMap((name) => {
	const id = FeishuServiceContract[name]['~orpc'].meta.catalog;
	return id ? [[name, id] as const] : [];
});
/**
 * Composite operations that call another operation's catalog API among other work, and declare its entry for scope
 * hints: `resolveRef` classifies a link offline and calls `wiki.spaces.get_node` (the API of `getWikiNode`) only for a
 * wiki node.
 */
const SharedCatalog: Partial<Record<FeishuOperationName, FeishuOperationName>> = { resolveRef: 'getWikiNode' };

const RiskOrder: Record<string, number> = { read: 0, write: 1, 'high-risk-write': 2 };
/**
 * Typed operations stricter than their catalog entry, with the catalog risk they override (so a catalog change fails
 * the entry). Interim rule (2026-11-28): when lark-cli shortcuts, the catalog and woctl disagree on a risk, a typed
 * operation takes the strictest of them, while a catalog call (`api call <id>`) keeps the catalog risk. Where a
 * shortcut is looser than the catalog (`im +chat-update` write, `im.chats.update` high-risk-write) the catalog is
 * already the strictest and nothing is recorded; identities always follow the catalog.
 */
const StricterThanCatalog: Partial<Record<FeishuOperationName, { catalog: string }>> = {
	// `im.chat.managers.delete_managers` is write and no shortcut covers it. Removing managers takes away rights the
	// way removing members does (`im.chat.members.delete`, high-risk-write), and woctl shipped it high-risk before the
	// catalog listed the API.
	removeChatManagers: { catalog: 'write' },
	// JSON-spec domains export their stricter-than-catalog overrides automatically via `specs/meta.gen.ts`.
	...(FeishuSpecStricterThanCatalog as Partial<Record<FeishuOperationName, { catalog: string }>>),
	// `im.chat.moderation.update` is write and no shortcut covers it. Setting `only_owner` (or a moderator list) silences
	// every other member at once, taking away their right to speak the way removing members takes away access.
	updateChatModeration: { catalog: 'write' },
	// `calendar.events.delete` is write, lark-cli `calendar +delete` high-risk-write (it removes the event for every
	// attendee). `calendar.event.attendees.batch_delete` is write, as is lark-cli `+update --remove-attendee-ids`;
	// removing attendees takes the event off their calendars, like removing chat or task members (high-risk).
	deleteCalendarEvent: { catalog: 'write' },
	removeCalendarEventAttendees: { catalog: 'write' },
	// `wiki.nodes.copy` is write; lark-cli `wiki +node-copy` declares high-risk-write (a copy can duplicate a document
	// into a space other people read). The member and space writes are already high-risk in the catalog (stricter than
	// lark-cli `+member-add|remove` and `+space-create`, write), so nothing is recorded for them.
	copyWikiNode: { catalog: 'write' },
};

/**
 * Catalogued operations whose identities differ from lark-cli or lark-openapi-mcp; the typed operation keeps the
 * catalog's. `listTasks` (`task.tasks.list`): `+get-my-tasks` and lark-openapi-mcp allow the user only, the catalog
 * also the tenant token, which lists the tasks assigned to the app (live 2026-11-28). Auto selects the bot, so the CLI
 * help tells people to pass `--as user` for their own tasks.
 */
const IdentitiesWiderThanShortcut: Partial<Record<FeishuOperationName, { shortcut: readonly string[] }>> = {
	listTasks: { shortcut: ['user'] },
};

describe('Feishu typed operations and the generated catalog', () => {
	it('declares catalog ids on the operations the catalog lists', () => {
		expect(catalogued.length).toBeGreaterThanOrEqual(26);
		// One catalog API backs at most one typed operation; a composite may share the entry of the one it calls.
		const own = catalogued.filter(([name]) => !Object.hasOwn(SharedCatalog, name));
		expect(new Set(own.map(([, id]) => id)).size).toBe(own.length);
		for (const [name, owner] of Object.entries(SharedCatalog) as [FeishuOperationName, FeishuOperationName][])
			expect(FeishuServiceContract[name]['~orpc'].meta.catalog, name).toBe(
				FeishuServiceContract[owner]['~orpc'].meta.catalog,
			);
	});

	it.each(catalogued)('%s declares the risk (or a recorded stricter one) and identities of %s', (name, id) => {
		const summary = getFeishuApiSummary(id);
		expect(summary, id).toBeDefined();
		const meta = FeishuServiceContract[name]['~orpc'].meta;
		const stricter = StricterThanCatalog[name];
		if (stricter) {
			expect(summary!.risk, `${id} risk recorded in StricterThanCatalog`).toBe(stricter.catalog);
			expect(RiskOrder[meta.risk]).toBeGreaterThan(RiskOrder[summary!.risk]);
		} else expect(meta.risk).toBe(summary!.risk);
		expect([...meta.identities].sort()).toEqual([...summary!.accessTokens].sort());
	});

	it('keeps catalog identities where a shortcut allows fewer', () => {
		for (const [name, { shortcut }] of Object.entries(IdentitiesWiderThanShortcut) as [
			FeishuOperationName,
			{ shortcut: readonly string[] },
		][]) {
			const meta = FeishuServiceContract[name]['~orpc'].meta;
			expect(getFeishuApiSummary(meta.catalog!)?.accessTokens.slice().sort(), name).toEqual(
				[...meta.identities].sort(),
			);
			expect(meta.identities.length, name).toBeGreaterThan(shortcut.length);
		}
	});

	it('records stricter risks only for catalogued operations', () => {
		const names = new Set(catalogued.map(([name]) => name));
		for (const name of Object.keys(StricterThanCatalog))
			expect(names.has(name as FeishuOperationName), name).toBe(true);
	});
});

/**
 * Operations the generated catalog does not list (`im.messages.create`, `reply`, `update`) follow lark-cli shortcuts
 * instead: `+messages-send` and `+messages-reply` declare AuthTypes bot and user, `+messages-edit` bot only (the edit
 * API refuses user tokens), all with risk write.
 */
const ShortcutAuth: Partial<Record<FeishuOperationName, { risk: string; identities: string[] }>> = {
	sendMessage: { risk: 'write', identities: ['tenant', 'user'] },
	replyMessage: { risk: 'write', identities: ['tenant', 'user'] },
	editMessage: { risk: 'write', identities: ['tenant'] },
	// lark-cli `shortcuts/drive`: `+move` is write, `+delete` high-risk-write, `+task_result` read; all declare AuthTypes
	// user and bot.
	moveDriveFile: { risk: 'write', identities: ['tenant', 'user'] },
	deleteDriveFile: { risk: 'high-risk-write', identities: ['tenant', 'user'] },
	getDriveTask: { risk: 'read', identities: ['tenant', 'user'] },
	// docx v1 is in neither the catalog nor the shortcuts (lark-cli `docs +create/+update` use `docs_ai`). Identities
	// follow lark-openapi-mcp `docx_v1` (accessTokens tenant and user for each); lark-cli `docs +create/+update` are
	// write with AuthTypes user and bot, and deleting blocks is high-risk here because it removes content.
	createDocxDocument: { risk: 'write', identities: ['tenant', 'user'] },
	convertDocxMarkdown: { risk: 'read', identities: ['tenant', 'user'] },
	getDocxBlock: { risk: 'read', identities: ['tenant', 'user'] },
	createDocxBlockDescendants: { risk: 'write', identities: ['tenant', 'user'] },
	deleteDocxBlockChildren: { risk: 'high-risk-write', identities: ['tenant', 'user'] },
	// Sheets v2 values and sheets_batch_update are not in the catalog; lark-cli `sheets +cells-set`, `+csv-put` and
	// `+sheet-create` are write with AuthTypes user and bot (they call `tools/invoke_write`), and the v2 pages
	// accept tenant and user tokens.
	writeSpreadsheetValues: { risk: 'write', identities: ['tenant', 'user'] },
	appendSpreadsheetValues: { risk: 'write', identities: ['tenant', 'user'] },
	addSheet: { risk: 'write', identities: ['tenant', 'user'] },
	// `sheets/v3/.../sheets/query` is not in the catalog either; lark-cli `sheets +workbook-info` lists the sheets as a read
	// with AuthTypes user and bot (through `get_workbook_structure`), and the v3 page accepts tenant and user tokens.
	listSheets: { risk: 'read', identities: ['tenant', 'user'] },
	// Chat disband and the upgraded announcement are in neither the catalog nor the shortcuts; identities follow
	// lark-openapi-mcp `im_v1.chat.delete` and `docx_v1.chatAnnouncement.get` (tenant and user). Disbanding mirrors
	// removing members (`chat.members.delete` is high-risk).
	deleteChat: { risk: 'high-risk-write', identities: ['tenant', 'user'] },
	getChatAnnouncement: { risk: 'read', identities: ['tenant', 'user'] },
	listChatAnnouncementBlocks: { risk: 'read', identities: ['tenant', 'user'] },
	createChatAnnouncementBlocks: { risk: 'write', identities: ['tenant', 'user'] },
	deleteChatAnnouncementBlocks: { risk: 'high-risk-write', identities: ['tenant', 'user'] },
	// The multipart upload APIs are not in the catalog; lark-cli `drive +upload` (risk write, AuthTypes user and bot)
	// calls them above 20 MiB.
	prepareDriveUpload: { risk: 'write', identities: ['tenant', 'user'] },
	uploadDriveFilePart: { risk: 'write', identities: ['tenant', 'user'] },
	finishDriveUpload: { risk: 'write', identities: ['tenant', 'user'] },
	// Member list and removal are not in the catalog; lark-cli `drive +member-list` is a read and `+member-remove` a
	// high-risk write, both with AuthTypes user and bot. (`+member-add` is catalogued: `permission.members.create`.)
	listDriveMembers: { risk: 'read', identities: ['tenant', 'user'] },
	// Document media download is not in the catalog; lark-cli `docs +media-download` is a read for user and bot.
	downloadDriveMedia: { risk: 'read', identities: ['tenant', 'user'] },
	removeDriveMember: { risk: 'high-risk-write', identities: ['tenant', 'user'] },
	// Base (bitable v1) is not in the catalog (the lark-cli API catalog has no Base service); lark-cli `base +base-get`,
	// `+table-list`, `+field-list` and `+record-list|+record-search` are reads with AuthTypes user and bot.
	getBaseApp: { risk: 'read', identities: ['tenant', 'user'] },
	listBaseTables: { risk: 'read', identities: ['tenant', 'user'] },
	listBaseFields: { risk: 'read', identities: ['tenant', 'user'] },
	searchBaseRecords: { risk: 'read', identities: ['tenant', 'user'] },
	// S0-c: Drive media, import/export and wiki tasks are not in the catalog. Media uploads follow lark-cli
	// `common.UploadDriveMedia*` callers (`docs +media-insert`, `drive +import`: write, user and bot); `drive +import`
	// is write, `+export` and `+export-download` read (creating an export task changes no document), `+task_result`
	// read; all declare AuthTypes user and bot (lark-openapi-mcp `drive_v1`/`wiki_v2` accessTokens tenant and user).
	uploadDriveMedia: { risk: 'write', identities: ['tenant', 'user'] },
	prepareDriveMediaUpload: { risk: 'write', identities: ['tenant', 'user'] },
	uploadDriveMediaPart: { risk: 'write', identities: ['tenant', 'user'] },
	finishDriveMediaUpload: { risk: 'write', identities: ['tenant', 'user'] },
	createDriveImportTask: { risk: 'write', identities: ['tenant', 'user'] },
	getDriveImportTask: { risk: 'read', identities: ['tenant', 'user'] },
	createDriveExportTask: { risk: 'read', identities: ['tenant', 'user'] },
	getDriveExportTask: { risk: 'read', identities: ['tenant', 'user'] },
	downloadDriveExport: { risk: 'read', identities: ['tenant', 'user'] },
	getWikiTask: { risk: 'read', identities: ['tenant', 'user'] },
	// lark-cli `contact +search-user` is a read for user only; `+get-user` reads `authen/v1/user_info` (user only) and,
	// with IDs as user, `basic_batch`, which also accepts a tenant token (live 2026-11-28).
	searchUsers: { risk: 'read', identities: ['user'] },
	getCurrentUser: { risk: 'read', identities: ['user'] },
	batchGetUserBasics: { risk: 'read', identities: ['tenant', 'user'] },
	// JSON-spec domains export their uncatalogued risk & identities automatically via `specs/meta.gen.ts`.
	...(FeishuSpecUncataloguedAuth as Partial<Record<FeishuOperationName, { risk: string; identities: string[] }>>),
	// P0-1 IM: `im/v1/chat_p2p/batch_query` is not in the catalog. lark-cli `+chat-messages-list --user-id` calls it as
	// the user only, but the API answers both tokens (live 2026-11-28): a user gets their single chat with a user or the
	// bot, a bot its single chat with a user. Reading it changes nothing, so both identities are kept.
	getP2pChats: { risk: 'read', identities: ['tenant', 'user'] },
	// lark-cli `shortcuts/calendar`: `+rsvp` is write, `+freebusy` (freebusy/batch), `+room-find` and `+suggestion` are
	// reads; all declare AuthTypes user and bot.
	replyCalendarEvent: { risk: 'write', identities: ['tenant', 'user'] },
	batchGetCalendarFreebusy: { risk: 'read', identities: ['tenant', 'user'] },
	findCalendarRooms: { risk: 'read', identities: ['tenant', 'user'] },
	suggestCalendarTimes: { risk: 'read', identities: ['tenant', 'user'] },
	// P0-3 Drive: a replacing upload (lark-cli `drive +upload --file-token`, `markdown +overwrite` and `+patch`: write)
	// and a version revert (`drive +version-revert`: write) are high-risk here, stricter than the shortcuts: each replaces
	// the current content in place for everyone holding the link, which only the file history keeps. `+version-history`
	// is a read and `+version-delete` a high-risk write; all declare AuthTypes user and bot. None is in the catalog.
	replaceDriveFile: { risk: 'high-risk-write', identities: ['tenant', 'user'] },
	prepareDriveReplace: { risk: 'high-risk-write', identities: ['tenant', 'user'] },
	listDriveFileVersions: { risk: 'read', identities: ['tenant', 'user'] },
	revertDriveFileVersion: { risk: 'high-risk-write', identities: ['tenant', 'user'] },
	deleteDriveFileVersion: { risk: 'high-risk-write', identities: ['tenant', 'user'] },
	// lark-cli `shortcuts/wiki`: `+move` (a node, or Drive documents into a space) and `+move-to-drive` are writes,
	// `+node-delete` and `+delete-space` high-risk writes, all for user and bot. Renaming has no shortcut; it follows
	// lark-openapi-mcp `wiki.v2.spaceNode.updateTitle` (tenant and user), a write.
	moveWikiNode: { risk: 'write', identities: ['tenant', 'user'] },
	moveDocsToWiki: { risk: 'write', identities: ['tenant', 'user'] },
	moveWikiNodeToDrive: { risk: 'write', identities: ['tenant', 'user'] },
	renameWikiNode: { risk: 'write', identities: ['tenant', 'user'] },
	deleteWikiNode: { risk: 'high-risk-write', identities: ['tenant', 'user'] },
	deleteWikiSpace: { risk: 'high-risk-write', identities: ['tenant', 'user'] },
	// Search v2 `doc_wiki/search` is not in the catalog; lark-cli `drive +search` is a read for user and bot (`docs
	// +search` declares the user only; the bot was confirmed live on 2026-11-28).
	searchDocs: { risk: 'read', identities: ['tenant', 'user'] },
};

describe('Feishu operations outside the catalog and the lark-cli shortcuts', () => {
	it('lists only operations without a catalog entry', () => {
		for (const name of Object.keys(ShortcutAuth) as FeishuOperationName[])
			expect(FeishuServiceContract[name]['~orpc'].meta.catalog, name).toBeUndefined();
	});

	it.each(Object.entries(ShortcutAuth))('%s matches the shortcut risk and auth types', (name, expected) => {
		const meta = FeishuServiceContract[name as FeishuOperationName]['~orpc'].meta;
		expect({ risk: meta.risk, identities: [...meta.identities].sort() }).toEqual(expected);
	});

	it('declares chat-setting preview fields with the operation, not in the provider', () => {
		for (const name of ['createChat', 'updateChat'] as const) {
			const fields = FeishuServiceContract[name]['~orpc'].meta.previewFields?.json ?? [];
			expect(fields).toContain('name');
			expect(fields).toContain('description');
		}
	});
});
