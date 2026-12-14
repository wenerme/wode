import type { CliTable } from '../../../cli/render/CliTable';

function record(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function at(value: unknown, path: string): unknown {
	let current: unknown = value;
	for (const key of path.split('.')) current = record(current)[key];
	return current;
}

export type FeishuCliOutputKind =
	| 'chats'
	| 'chatSearch'
	| 'chat'
	| 'members'
	| 'user'
	| 'userBasics'
	| 'userSearch'
	| 'batchUsers'
	| 'messages'
	| 'message'
	| 'readers'
	| 'reaction'
	| 'pins'
	| 'resource'
	| 'driveMembers'
	| 'baseApp'
	| 'baseTables'
	| 'baseFields'
	| 'baseField'
	| 'baseViews'
	| 'baseView'
	| 'baseRecord'
	| 'spreadsheet'
	| 'wikiSpaces'
	| 'wikiNodes'
	| 'wikiNode'
	| 'wikiSpace'
	| 'wikiMembers'
	| 'docSearch'
	| 'calendars'
	| 'calendar'
	| 'calendarEvents'
	| 'calendarEvent'
	| 'calendarAttendees'
	| 'calendarRooms'
	| 'calendarSearch'
	| 'tasks'
	| 'task'
	| 'taskSearch'
	| 'taskComments'
	| 'taskComment'
	| 'tasklists'
	| 'tasklist'
	| 'chatBots'
	| 'chatSettings'
	| 'readStatus'
	| 'okrCategories'
	| 'okrCycles'
	| 'okrObjectives'
	| 'okrObjective'
	| 'okrKeyResults'
	| 'okrKeyResult'
	| 'okrAlignments'
	| 'okrAlignment'
	| 'okrProgresses'
	| 'okrComments'
	| 'okrComment'
	| 'approvalDefinition'
	| 'approvalInstance'
	| 'mailProfile'
	| 'mailMailboxes'
	| 'mailFolders'
	| 'mailFolder'
	| 'mailLabels'
	| 'mailLabel'
	| 'mailMessage'
	| 'mailMessageDetails'
	| 'mailSearch'
	| 'mailAttachmentUrls'
	| 'mailThreads'
	| 'mailThread'
	| 'mailRules'
	| 'mailRule'
	| 'mailSignatures'
	| 'mailDrafts'
	| 'mailDraft'
	| 'mailSendStatus';

export const FeishuCliOutputColumns: Record<FeishuCliOutputKind, readonly string[]> = {
	chats: ['chat_id', 'name', 'owner_id', 'external', 'chat_status'],
	chatSearch: ['chat_id', 'name', 'owner_id', 'external', 'chat_status'],
	chat: ['chat_id', 'name', 'description', 'owner_id', 'external', 'chat_status'],
	members: ['member_id', 'member_id_type', 'name'],
	user: ['open_id', 'user_id', 'name', 'email', 'department_ids'],
	userBasics: ['user_id', 'name'],
	userSearch: ['id', 'meta_data.i18n_names.zh_cn', 'meta_data.i18n_names.en_us', 'meta_data.enterprise_mail_address'],
	batchUsers: ['user_id', 'email', 'mobile', 'status.is_resigned'],
	messages: ['message_id', 'msg_type', 'create_time', 'sender.id', 'parent_id', 'thread_id'],
	message: ['message_id', 'msg_type', 'create_time', 'sender.id', 'chat_id'],
	readers: ['user_id', 'user_id_type', 'timestamp'],
	reaction: ['reaction_id', 'reaction_type.emoji_type', 'action_time'],
	pins: ['message_id', 'chat_id', 'operator_id', 'create_time'],
	resource: ['filename', 'contentType', 'byteLength', 'path'],
	driveMembers: ['member_type', 'member_id', 'perm', 'type', 'name'],
	baseApp: ['app.app_token', 'app.name', 'app.revision', 'app.is_advanced', 'app.time_zone'],
	baseTables: ['table_id', 'name', 'revision'],
	baseFields: ['field_id', 'field_name', 'type', 'ui_type', 'is_primary'],
	baseField: ['field.field_id', 'field.field_name', 'field.type', 'field.ui_type', 'field.is_primary'],
	baseViews: ['view_id', 'view_name', 'view_type'],
	baseView: ['view.view_id', 'view.view_name', 'view.view_type'],
	baseRecord: ['record.record_id', 'record.record_url'],
	spreadsheet: ['spreadsheet.spreadsheet_token', 'spreadsheet.title', 'spreadsheet.folder_token', 'spreadsheet.url'],
	wikiSpaces: ['space_id', 'name', 'space_type', 'visibility'],
	wikiNodes: ['node_token', 'obj_type', 'obj_token', 'title', 'has_child'],
	wikiNode: ['node.node_token', 'node.obj_type', 'node.obj_token', 'node.title', 'node.space_id', 'node.has_child'],
	wikiSpace: ['space.space_id', 'space.name', 'space.space_type', 'space.visibility'],
	wikiMembers: ['member_type', 'member_id', 'member_role'],
	docSearch: [
		'entity_type',
		'result_meta.doc_types',
		'title_highlighted',
		'result_meta.update_time',
		'result_meta.url',
	],
	calendars: ['calendar_id', 'summary', 'type', 'role', 'permissions'],
	calendar: ['calendar_id', 'summary', 'type', 'role', 'permissions'],
	calendarEvents: [
		'event_id',
		'summary',
		'start_time.timestamp',
		'start_time.date',
		'end_time.timestamp',
		'end_time.date',
		'status',
	],
	calendarEvent: [
		'event.event_id',
		'event.summary',
		'event.start_time.timestamp',
		'event.start_time.date',
		'event.end_time.timestamp',
		'event.end_time.date',
		'event.status',
	],
	calendarAttendees: [
		'attendee_id',
		'type',
		'display_name',
		'rsvp_status',
		'user_id',
		'chat_id',
		'room_id',
		'third_party_email',
	],
	calendarRooms: ['room_id', 'room_name', 'capacity', 'reserve_until_time'],
	calendarSearch: [
		'meta_data.event_id',
		'meta_data.summary',
		'meta_data.start.date_time',
		'meta_data.start.date',
		'meta_data.end.date_time',
		'meta_data.end.date',
	],
	tasks: ['guid', 'summary', 'status', 'completed_at', 'due.timestamp', 'due.is_all_day'],
	task: ['task.guid', 'task.summary', 'task.status', 'task.completed_at', 'task.due.timestamp', 'task.url'],
	taskSearch: ['id', 'display_info', 'meta_data.app_link'],
	taskComments: ['id', 'content', 'creator.id', 'created_at', 'reply_to_comment_id'],
	taskComment: ['comment.id', 'comment.content', 'comment.creator.id', 'comment.created_at'],
	tasklists: ['guid', 'name', 'owner.id', 'url'],
	tasklist: ['tasklist.guid', 'tasklist.name', 'tasklist.owner.id', 'tasklist.url'],
	chatBots: ['bot_id', 'bot_name'],
	chatSettings: ['chat_id', 'is_muted', 'is_mute_at_all'],
	readStatus: ['message_id', 'is_read'],
	okrCategories: ['id', 'category_type', 'enabled', 'color', 'name.zh', 'name.en'],
	okrCycles: ['id', 'tenant_cycle_id', 'cycle_status', 'score', 'start_time', 'end_time'],
	okrObjectives: ['id', 'cycle_id', 'position', 'weight', 'score', 'deadline'],
	okrObjective: ['objective.id', 'objective.cycle_id', 'objective.position', 'objective.weight', 'objective.score'],
	okrKeyResults: ['id', 'objective_id', 'position', 'weight', 'score', 'deadline'],
	okrKeyResult: ['key_result.id', 'key_result.objective_id', 'key_result.position', 'key_result.score'],
	okrAlignments: ['id', 'from_entity_id', 'to_entity_id', 'create_time'],
	okrAlignment: ['alignment.id', 'alignment.from_entity_id', 'alignment.to_entity_id'],
	okrProgresses: ['id', 'modify_time', 'progress_rate.percent', 'progress_rate.status'],
	okrComments: ['id', 'user_id', 'created_at', 'solved'],
	okrComment: ['comment.id', 'comment.user_id', 'comment.created_at', 'comment.solved'],
	approvalDefinition: ['approval_name'],
	approvalInstance: ['instance_code', 'definition_name', 'status', 'user_id', 'start_time', 'end_time'],
	mailProfile: ['primary_email_address', 'not_found_reason'],
	mailMailboxes: ['email_address', 'email_type'],
	mailFolders: ['id', 'name', 'parent_folder_id', 'folder_type', 'unread_message_count', 'unread_thread_count'],
	mailFolder: ['folder.id', 'folder.name', 'folder.parent_folder_id', 'folder.folder_type'],
	mailLabels: ['id', 'name', 'background_color', 'messages_unread'],
	mailLabel: ['label.id', 'label.name', 'label.background_color'],
	mailMessage: [
		'message.message_id',
		'message.thread_id',
		'message.subject',
		'message.head_from.mail_address',
		'message.internal_date',
		'message.folder_id',
	],
	mailMessageDetails: ['message_id', 'thread_id', 'subject', 'head_from.mail_address', 'internal_date', 'folder_id'],
	mailSearch: ['id', 'meta_data.title', 'meta_data.from.mail_address', 'meta_data.create_time', 'meta_data.thread_id'],
	mailAttachmentUrls: ['attachment_id', 'download_url'],
	mailThreads: ['id', 'body_preview'],
	mailThread: ['thread.id', 'thread.body_preview'],
	mailRules: ['id', 'name', 'is_enable', 'ignore_the_rest_of_rules'],
	mailRule: ['rule.id', 'rule.name', 'rule.is_enable', 'rule.ignore_the_rest_of_rules'],
	mailSignatures: ['id', 'name', 'signature_type', 'signature_device'],
	mailDrafts: ['id'],
	mailDraft: ['draft.id', 'draft.message.subject', 'draft.message.thread_id'],
	mailSendStatus: ['recipient.mail_address', 'status', 'last_updated_time'],
};

/**
 * Table projection for people; JSON keeps the complete result, including unknown fields. A list is read from
 * `listKey` (`items` unless the API names it otherwise, such as `calendar_list`).
 */
export function feishuCliTable(kind: FeishuCliOutputKind, listKey = 'items'): (value: unknown) => CliTable {
	const headers = FeishuCliOutputColumns[kind];
	return (value) => {
		const source = record(value);
		const entries = source[listKey];
		const list = Array.isArray(entries) ? entries : [value];
		const pageToken = typeof source.pageToken === 'string' ? source.pageToken : undefined;
		return {
			kind: Array.isArray(entries) ? 'list' : 'detail',
			headers,
			rows: list.map((item) =>
				headers.map((path) => {
					const cell = at(kind === 'chatSearch' ? at(item, 'meta_data') : item, path);
					return Array.isArray(cell) ? cell.join(',') : cell;
				}),
			),
			...(source.hasMore === true ? { pagination: { hasNext: true } } : {}),
			// Some lists hand a cursor on their last page too (calendar search_event, live 2026-11-28): only more results
			// get a hint.
			...(pageToken && source.hasMore === true ? { footer: `Next page: --page-token ${pageToken}` } : {}),
		};
	};
}
