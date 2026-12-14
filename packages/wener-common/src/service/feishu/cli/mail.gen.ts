// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { serviceCliString, serviceCliStrings, type ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import type { IFeishuService } from '../IFeishuService';
import { feishuCliBoolChoice, feishuCliJsonObject, feishuCliTaskTime } from './spec-runtime';
import { feishuCommand } from './command';
import { feishuArg, feishuEnum, feishuFlag, feishuInteger, feishuOptions, feishuPageInput, feishuRequired } from './input';
import { feishuCliTable } from './output';

export const feishuMailGeneratedCommands = {
	getMailProfile: feishuCommand('getMailProfile', {
		group: 'mail',
		name: 'profile',
		description: 'Show the signed-in user\'s Feishu Mail primary email address (--as user)',
		examples: [
			{ command: 'woctl feishu --as user mail profile' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox identifier (default: me)' },
		],
		table: feishuCliTable('mailProfile'),
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			return { mailboxId };
		},
	}),
	listAccessibleMailboxes: feishuCommand('listAccessibleMailboxes', {
		group: 'mail mailbox',
		name: 'list',
		description: 'List mailboxes accessible to the user or target mailbox',
		examples: [
			{ command: 'woctl feishu --as user mail mailbox list' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
		],
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			return { mailboxId };
		},
	}),
	listMailFolders: feishuCommand('listMailFolders', {
		group: 'mail folder',
		name: 'list',
		description: 'List folders in a mailbox (1 = system, 2 = custom)',
		examples: [
			{ command: 'woctl feishu --as user mail folder list' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'folder-type', description: 'Filter by folder type: 1 (system) or 2 (custom)' },
		],
		table: feishuCliTable('mailFolders'),
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const folderType = feishuInteger(context.options, 'folder-type', 1, 2);
			return { mailboxId, folderType };
		},
	}),
	createMailFolder: feishuCommand('createMailFolder', {
		group: 'mail folder',
		name: 'create',
		description: 'Create a custom folder in a mailbox',
		examples: [
			{ command: 'woctl feishu --as user mail folder create --name Receipts --yes' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'name', description: 'Folder name' },
			{ name: 'parent-folder', description: 'Parent folder ID (default: 0 for root)' },
		],
		table: feishuCliTable('mailFolder'),
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const name = feishuRequired(context.options, 'name');
			const parentFolderId = serviceCliString(context.options, 'parent-folder');
			return { mailboxId, name, parentFolderId };
		},
	}),
	updateMailFolder: feishuCommand('updateMailFolder', {
		group: 'mail folder',
		name: 'update',
		argument: 'folder-id',
		description: 'Rename or move a custom mail folder',
		examples: [
			{ command: 'woctl feishu --as user mail folder update <folder-id> --name Archive2026 --yes' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'name', description: 'New folder name' },
			{ name: 'parent-folder', description: 'New parent folder ID' },
		],
		input(context) {
			const folderId = feishuArg(context.args, 0, 'Folder ID');
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const name = serviceCliString(context.options, 'name');
			const parentFolderId = serviceCliString(context.options, 'parent-folder');
			if (name === undefined && parentFolderId === undefined) throw new ServiceCliInputError('Provide at least one --name or --parent-folder');
			return { folderId, mailboxId, name, parentFolderId };
		},
	}),
	deleteMailFolder: feishuCommand('deleteMailFolder', {
		group: 'mail folder',
		name: 'delete',
		argument: 'folder-id',
		description: 'Delete a custom mail folder',
		examples: [
			{ command: 'woctl feishu --as user mail folder delete <folder-id> --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
		],
		input(context) {
			const folderId = feishuArg(context.args, 0, 'Folder ID');
			const mailboxId = serviceCliString(context.options, 'mailbox');
			return { folderId, mailboxId };
		},
	}),
	listMailLabels: feishuCommand('listMailLabels', {
		group: 'mail label',
		name: 'list',
		description: 'List labels in a mailbox',
		examples: [
			{ command: 'woctl feishu --as user mail label list' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
		],
		table: feishuCliTable('mailLabels'),
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			return { mailboxId };
		},
	}),
	createMailLabel: feishuCommand('createMailLabel', {
		group: 'mail label',
		name: 'create',
		description: 'Create a custom label in a mailbox',
		examples: [
			{ command: 'woctl feishu --as user mail label create --name Urgent --color red --yes' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'name', description: 'Label name' },
			{ name: 'color', description: 'Label background color' },
		],
		table: feishuCliTable('mailLabel'),
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const name = feishuRequired(context.options, 'name');
			const backgroundColor = serviceCliString(context.options, 'color');
			return { mailboxId, name, backgroundColor };
		},
	}),
	updateMailLabel: feishuCommand('updateMailLabel', {
		group: 'mail label',
		name: 'update',
		argument: 'label-id',
		description: 'Update a custom mail label',
		examples: [
			{ command: 'woctl feishu --as user mail label update <label-id> --name VIP --yes' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'name', description: 'New label name' },
			{ name: 'color', description: 'New label background color' },
		],
		table: feishuCliTable('mailLabel'),
		input(context) {
			const labelId = feishuArg(context.args, 0, 'Label ID');
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const name = serviceCliString(context.options, 'name');
			const backgroundColor = serviceCliString(context.options, 'color');
			if (name === undefined && backgroundColor === undefined) throw new ServiceCliInputError('Provide at least one --name or --color');
			return { labelId, mailboxId, name, backgroundColor };
		},
	}),
	deleteMailLabel: feishuCommand('deleteMailLabel', {
		group: 'mail label',
		name: 'delete',
		argument: 'label-id',
		description: 'Delete a custom mail label',
		examples: [
			{ command: 'woctl feishu --as user mail label delete <label-id> --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
		],
		input(context) {
			const labelId = feishuArg(context.args, 0, 'Label ID');
			const mailboxId = serviceCliString(context.options, 'mailbox');
			return { labelId, mailboxId };
		},
	}),
	listMailMessages: feishuCommand('listMailMessages', {
		pagination: {},
		group: 'mail message',
		name: 'list',
		description: 'List mail message IDs in a mailbox (supports --page-all)',
		examples: [
			{ command: 'woctl feishu --as user mail message list --folder INBOX --only-unread' },
			{ command: 'woctl feishu --as user mail message list --page-size 20 --page-all' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'folder', description: 'Folder ID (e.g. INBOX or custom folder ID)' },
			{ name: 'label', description: 'Label ID (e.g. FLAGGED or custom label ID)' },
			{ name: 'only-unread', description: 'Return only unread messages', type: 'boolean' },
			...feishuOptions.page(20),
		],
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const folderId = serviceCliString(context.options, 'folder');
			const labelId = serviceCliString(context.options, 'label');
			const onlyUnread = feishuFlag(context.options, 'only-unread');
			return { mailboxId, folderId, labelId, onlyUnread, ...feishuPageInput(context.options, 20) };
		},
	}),
	getMailMessage: feishuCommand('getMailMessage', {
		group: 'mail message',
		name: 'get',
		argument: 'message-id',
		description: 'Get a single mail message by ID',
		examples: [
			{ command: 'woctl feishu --as user mail message get <message-id> --format full' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'format', description: 'Message format: full, plain_text_full or metadata' },
		],
		table: feishuCliTable('mailMessage'),
		input(context) {
			const messageId = feishuArg(context.args, 0, 'Message ID');
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const format = feishuEnum(context.options, 'format', ['full', 'plain_text_full', 'metadata'] as const);
			return { messageId, mailboxId, format };
		},
	}),
	batchGetMailMessages: feishuCommand('batchGetMailMessages', {
		group: 'mail message',
		name: 'batch-get',
		description: 'Batch fetch up to 20 mail messages by ID',
		examples: [
			{ command: 'woctl feishu --as user mail message batch-get --id msg_1 --id msg_2 --yes' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'id', description: 'Message ID to fetch (repeat up to 20 times)', repeatable: true },
			{ name: 'format', description: 'Message format: full, plain_text_full or metadata' },
		],
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const messageIds = serviceCliStrings(context.options, 'id');
			if (!messageIds?.length) throw new ServiceCliInputError('Provide at least one --id');
			const format = feishuEnum(context.options, 'format', ['full', 'plain_text_full', 'metadata'] as const);
			return { mailboxId, messageIds, format };
		},
	}),
	searchMail: feishuCommand('searchMail', {
		group: 'mail message',
		name: 'search',
		argument: 'query?',
		description: 'Search mail messages by keyword or filters (page size 1..15)',
		examples: [
			{ command: 'woctl feishu --as user mail message search "invoice" --unread --yes' },
			{ command: 'woctl feishu --as user mail message search --from alice@example.com --has-attachment --yes' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'from', description: 'Filter by sender (repeatable)', repeatable: true },
			{ name: 'to', description: 'Filter by To recipient (repeatable)', repeatable: true },
			{ name: 'cc', description: 'Filter by CC recipient (repeatable)', repeatable: true },
			{ name: 'bcc', description: 'Filter by BCC recipient (repeatable)', repeatable: true },
			{ name: 'subject', description: 'Filter by subject text' },
			{ name: 'folder', description: 'Filter by folder name (repeatable)', repeatable: true },
			{ name: 'label', description: 'Filter by custom label name (repeatable)', repeatable: true },
			{ name: 'has-attachment', description: 'Only messages with attachments', type: 'boolean' },
			{ name: 'unread', description: 'Only unread messages', type: 'boolean' },
			{ name: 'start-time', description: 'Receive time lower bound (RFC 3339, YYYY-MM-DD or epoch)' },
			{ name: 'end-time', description: 'Receive time upper bound (RFC 3339, YYYY-MM-DD or epoch)' },
			{ name: 'page-size', description: 'Page size (1..15)' },
			{ name: 'page-token', description: 'Page cursor from the previous response' },
		],
		table: feishuCliTable('mailSearch'),
		input(context) {
			const query = context.args[0]?.trim() || undefined;
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const from = serviceCliStrings(context.options, 'from');
			const to = serviceCliStrings(context.options, 'to');
			const cc = serviceCliStrings(context.options, 'cc');
			const bcc = serviceCliStrings(context.options, 'bcc');
			const subject = serviceCliString(context.options, 'subject');
			const folder = serviceCliStrings(context.options, 'folder');
			const label = serviceCliStrings(context.options, 'label');
			const hasAttachment = feishuFlag(context.options, 'has-attachment');
			const isUnread = feishuFlag(context.options, 'unread');
			const startTime = feishuCliTaskTime(context.options, 'start-time');
			const endTime = feishuCliTaskTime(context.options, 'end-time');
			const pageSize = feishuInteger(context.options, 'page-size', 1, 15);
			const pageToken = serviceCliString(context.options, 'page-token');
			if (query === undefined && from === undefined && to === undefined && cc === undefined && bcc === undefined && subject === undefined && folder === undefined && label === undefined && hasAttachment === undefined && isUnread === undefined && startTime === undefined && endTime === undefined) throw new ServiceCliInputError('Provide a search query or at least one filter option');
			return { query, mailboxId, from, to, cc, bcc, subject, folder, label, hasAttachment, isUnread, startTime, endTime, pageSize, pageToken };
		},
	}),
	getMailAttachmentUrls: feishuCommand('getMailAttachmentUrls', {
		group: 'mail message',
		name: 'attachments',
		argument: 'message-id',
		description: 'Get time-limited download URLs for message attachments',
		examples: [
			{ command: 'woctl feishu --as user mail message attachments <message-id> --attachment-id <att-id>' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'attachment-id', description: 'Attachment ID (repeat up to 20 times)', repeatable: true },
		],
		input(context) {
			const messageId = feishuArg(context.args, 0, 'Message ID');
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const attachmentIds = serviceCliStrings(context.options, 'attachment-id');
			if (!attachmentIds?.length) throw new ServiceCliInputError('Provide at least one --attachment-id');
			return { messageId, mailboxId, attachmentIds };
		},
	}),
	modifyMailMessages: feishuCommand('modifyMailMessages', {
		group: 'mail message',
		name: 'modify',
		description: 'Mark messages read/unread, add/remove labels or move to a folder (up to 20 messages)',
		examples: [
			{ command: 'woctl feishu --as user mail message modify --id msg_1 --read --yes' },
			{ command: 'woctl feishu --as user mail message modify --id msg_1 --add-label FLAGGED --folder ARCHIVE --yes' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'id', description: 'Message ID to modify (repeat up to 20 times)', repeatable: true },
			{ name: 'add-label', description: 'Label ID to add (system labels unread/important/other/flagged normalized; repeatable)', repeatable: true },
			{ name: 'remove-label', description: 'Label ID to remove (repeatable)', repeatable: true },
			{ name: 'folder', description: 'Destination folder ID (inbox/sent/spam/archive normalized; TRASH refused, use trash)' },
			{ name: 'read', description: 'Mark messages as read (removes UNREAD)', type: 'boolean' },
			{ name: 'unread', description: 'Mark messages as unread (adds UNREAD)', type: 'boolean' },
		],
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const messageIds = serviceCliStrings(context.options, 'id');
			if (!messageIds?.length) throw new ServiceCliInputError('Provide at least one --id');
			const addLabelIds = serviceCliStrings(context.options, 'add-label');
			const removeLabelIds = serviceCliStrings(context.options, 'remove-label');
			const addFolder = serviceCliString(context.options, 'folder');
			const markRead = feishuFlag(context.options, 'read');
			const markUnread = feishuFlag(context.options, 'unread');
			if (addLabelIds === undefined && removeLabelIds === undefined && addFolder === undefined && markRead === undefined && markUnread === undefined) throw new ServiceCliInputError('Provide at least one change: --add-label, --remove-label, --folder, --read or --unread');
			return { mailboxId, messageIds, addLabelIds, removeLabelIds, addFolder, markRead, markUnread };
		},
	}),
	trashMailMessages: feishuCommand('trashMailMessages', {
		group: 'mail message',
		name: 'trash',
		description: 'Move up to 20 mail messages to trash',
		examples: [
			{ command: 'woctl feishu --as user mail message trash --id msg_1 --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'id', description: 'Message ID to trash (repeat up to 20 times)', repeatable: true },
		],
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const messageIds = serviceCliStrings(context.options, 'id');
			if (!messageIds?.length) throw new ServiceCliInputError('Provide at least one --id');
			return { mailboxId, messageIds };
		},
	}),
	listMailThreads: feishuCommand('listMailThreads', {
		pagination: {},
		group: 'mail thread',
		name: 'list',
		description: 'List mail threads in a mailbox (supports --page-all)',
		examples: [
			{ command: 'woctl feishu --as user mail thread list --folder INBOX --page-all' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'folder', description: 'Folder ID (e.g. INBOX)' },
			{ name: 'label', description: 'Label ID' },
			{ name: 'only-unread', description: 'Return only unread threads', type: 'boolean' },
			...feishuOptions.page(20),
		],
		table: feishuCliTable('mailThreads'),
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const folderId = serviceCliString(context.options, 'folder');
			const labelId = serviceCliString(context.options, 'label');
			const onlyUnread = feishuFlag(context.options, 'only-unread');
			return { mailboxId, folderId, labelId, onlyUnread, ...feishuPageInput(context.options, 20) };
		},
	}),
	getMailThread: feishuCommand('getMailThread', {
		group: 'mail thread',
		name: 'get',
		argument: 'thread-id',
		description: 'Get a mail thread and its messages',
		examples: [
			{ command: 'woctl feishu --as user mail thread get <thread-id>' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'format', description: 'Message format: full, plain_text_full or metadata' },
			{ name: 'include-spam-trash', description: 'Include messages in spam and trash', type: 'boolean' },
		],
		table: feishuCliTable('mailThread'),
		input(context) {
			const threadId = feishuArg(context.args, 0, 'Thread ID');
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const format = feishuEnum(context.options, 'format', ['full', 'plain_text_full', 'metadata'] as const);
			const includeSpamTrash = feishuFlag(context.options, 'include-spam-trash');
			return { threadId, mailboxId, format, includeSpamTrash };
		},
	}),
	modifyMailThreads: feishuCommand('modifyMailThreads', {
		group: 'mail thread',
		name: 'modify',
		description: 'Modify labels, read state or folder of up to 20 mail threads',
		examples: [
			{ command: 'woctl feishu --as user mail thread modify --id th_1 --read --folder ARCHIVE --yes' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'id', description: 'Thread ID to modify (repeat up to 20 times)', repeatable: true },
			{ name: 'add-label', description: 'Label ID to add (repeatable)', repeatable: true },
			{ name: 'remove-label', description: 'Label ID to remove (repeatable)', repeatable: true },
			{ name: 'folder', description: 'Destination folder ID (TRASH refused, use trash)' },
			{ name: 'read', description: 'Mark threads as read (removes UNREAD)', type: 'boolean' },
			{ name: 'unread', description: 'Mark threads as unread (adds UNREAD)', type: 'boolean' },
		],
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const threadIds = serviceCliStrings(context.options, 'id');
			if (!threadIds?.length) throw new ServiceCliInputError('Provide at least one --id');
			const addLabelIds = serviceCliStrings(context.options, 'add-label');
			const removeLabelIds = serviceCliStrings(context.options, 'remove-label');
			const addFolder = serviceCliString(context.options, 'folder');
			const markRead = feishuFlag(context.options, 'read');
			const markUnread = feishuFlag(context.options, 'unread');
			if (addLabelIds === undefined && removeLabelIds === undefined && addFolder === undefined && markRead === undefined && markUnread === undefined) throw new ServiceCliInputError('Provide at least one change: --add-label, --remove-label, --folder, --read or --unread');
			return { mailboxId, threadIds, addLabelIds, removeLabelIds, addFolder, markRead, markUnread };
		},
	}),
	trashMailThreads: feishuCommand('trashMailThreads', {
		group: 'mail thread',
		name: 'trash',
		description: 'Move up to 20 mail threads to trash',
		examples: [
			{ command: 'woctl feishu --as user mail thread trash --id th_1 --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'id', description: 'Thread ID to trash (repeat up to 20 times)', repeatable: true },
		],
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const threadIds = serviceCliStrings(context.options, 'id');
			if (!threadIds?.length) throw new ServiceCliInputError('Provide at least one --id');
			return { mailboxId, threadIds };
		},
	}),
	listMailRules: feishuCommand('listMailRules', {
		group: 'mail rule',
		name: 'list',
		description: 'List mailbox inbox rules',
		examples: [
			{ command: 'woctl feishu --as user mail rule list' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
		],
		table: feishuCliTable('mailRules'),
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			return { mailboxId };
		},
	}),
	createMailRule: feishuCommand('createMailRule', {
		group: 'mail rule',
		name: 'create',
		description: 'Create a mailbox inbox sorting rule',
		examples: [
			{ command: 'woctl feishu --as user mail rule create --name "Newsletters" --condition \'{"match_type":1,"items":[{"type":1,"operator":1,"input":"news@example.com"}]}\' --action \'{"items":[{"type":1}]}\' --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'name', description: 'Rule name' },
			{ name: 'condition', description: 'Rule condition JSON object or @file ({match_type, items})' },
			{ name: 'action', description: 'Rule action JSON object or @file ({items})' },
			{ name: 'enable', description: 'Whether the rule is enabled: true or false (default: true)' },
			{ name: 'stop-processing', description: 'Stop evaluating remaining rules when this rule matches', type: 'boolean' },
		],
		table: feishuCliTable('mailRule'),
		async input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const name = feishuRequired(context.options, 'name');
			const isEnable = feishuCliBoolChoice(context.options, 'enable');
			const ignoreTheRestOfRules = feishuFlag(context.options, 'stop-processing');
			const _raw_condition = serviceCliString(context.options, 'condition');
			if (_raw_condition === undefined) throw new ServiceCliInputError('--condition is required');
			const _raw_action = serviceCliString(context.options, 'action');
			if (_raw_action === undefined) throw new ServiceCliInputError('--action is required');
			const condition = await feishuCliJsonObject(context, _raw_condition, 'condition', 1048576);
			const action = await feishuCliJsonObject(context, _raw_action, 'action', 1048576);
			return { mailboxId, name, isEnable, ignoreTheRestOfRules, condition, action };
		},
	}),
	updateMailRule: feishuCommand('updateMailRule', {
		group: 'mail rule',
		name: 'update',
		argument: 'rule-id',
		description: 'Update an existing mailbox inbox rule',
		examples: [
			{ command: 'woctl feishu --as user mail rule update <rule-id> --name "Alerts" --condition @cond.json --action @act.json --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'name', description: 'Rule name' },
			{ name: 'condition', description: 'Rule condition JSON object or @file ({match_type, items})' },
			{ name: 'action', description: 'Rule action JSON object or @file ({items})' },
			{ name: 'enable', description: 'Whether the rule is enabled: true or false (default: true)' },
			{ name: 'stop-processing', description: 'Stop evaluating remaining rules when this rule matches', type: 'boolean' },
		],
		async input(context) {
			const ruleId = feishuArg(context.args, 0, 'Rule ID');
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const name = feishuRequired(context.options, 'name');
			const isEnable = feishuCliBoolChoice(context.options, 'enable');
			const ignoreTheRestOfRules = feishuFlag(context.options, 'stop-processing');
			const _raw_condition = serviceCliString(context.options, 'condition');
			if (_raw_condition === undefined) throw new ServiceCliInputError('--condition is required');
			const _raw_action = serviceCliString(context.options, 'action');
			if (_raw_action === undefined) throw new ServiceCliInputError('--action is required');
			const condition = await feishuCliJsonObject(context, _raw_condition, 'condition', 1048576);
			const action = await feishuCliJsonObject(context, _raw_action, 'action', 1048576);
			return { ruleId, mailboxId, name, isEnable, ignoreTheRestOfRules, condition, action };
		},
	}),
	deleteMailRule: feishuCommand('deleteMailRule', {
		group: 'mail rule',
		name: 'delete',
		argument: 'rule-id',
		description: 'Delete a mailbox inbox rule',
		examples: [
			{ command: 'woctl feishu --as user mail rule delete <rule-id> --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
		],
		input(context) {
			const ruleId = feishuArg(context.args, 0, 'Rule ID');
			const mailboxId = serviceCliString(context.options, 'mailbox');
			return { ruleId, mailboxId };
		},
	}),
	listMailSignatures: feishuCommand('listMailSignatures', {
		group: 'mail signature',
		name: 'list',
		description: 'List email signatures and default usage settings (--as user)',
		examples: [
			{ command: 'woctl feishu --as user mail signature list' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
		],
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			return { mailboxId };
		},
	}),
	listMailDrafts: feishuCommand('listMailDrafts', {
		pagination: {},
		group: 'mail draft',
		name: 'list',
		description: 'List drafts in a user mailbox (supports --page-all)',
		examples: [
			{ command: 'woctl feishu --as user mail draft list --page-all' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			...feishuOptions.page(100),
		],
		table: feishuCliTable('mailDrafts'),
		input(context) {
			const mailboxId = serviceCliString(context.options, 'mailbox');
			return { mailboxId, ...feishuPageInput(context.options, 100) };
		},
	}),
	getMailDraft: feishuCommand('getMailDraft', {
		group: 'mail draft',
		name: 'get',
		argument: 'draft-id',
		description: 'Get a mail draft by ID',
		examples: [
			{ command: 'woctl feishu --as user mail draft get <draft-id> --format raw' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'format', description: 'Draft format: metadata, raw or full' },
		],
		table: feishuCliTable('mailDraft'),
		input(context) {
			const draftId = feishuArg(context.args, 0, 'Draft ID');
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const format = feishuEnum(context.options, 'format', ['metadata', 'raw', 'full'] as const);
			return { draftId, mailboxId, format };
		},
	}),
	deleteMailDraft: feishuCommand('deleteMailDraft', {
		group: 'mail draft',
		name: 'delete',
		argument: 'draft-id',
		description: 'Permanently delete a mail draft',
		examples: [
			{ command: 'woctl feishu --as user mail draft delete <draft-id> --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
		],
		input(context) {
			const draftId = feishuArg(context.args, 0, 'Draft ID');
			const mailboxId = serviceCliString(context.options, 'mailbox');
			return { draftId, mailboxId };
		},
	}),
	sendMailDraft: feishuCommand('sendMailDraft', {
		group: 'mail draft',
		name: 'send',
		argument: 'draft-id',
		description: 'Send an existing mail draft (irreversible once delivered; optional --send-time for scheduled delivery)',
		examples: [
			{ command: 'woctl feishu --as user mail draft send <draft-id> --yes --confirm-high-risk' },
			{ command: 'woctl feishu --as user mail draft send <draft-id> --send-time 1798732800 --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
			{ name: 'send-time', description: 'Scheduled send time as Unix epoch seconds (10 digits) or milliseconds (13 digits)' },
		],
		input(context) {
			const draftId = feishuArg(context.args, 0, 'Draft ID');
			const mailboxId = serviceCliString(context.options, 'mailbox');
			const sendTime = serviceCliString(context.options, 'send-time');
			return { draftId, mailboxId, sendTime };
		},
	}),
	cancelScheduledMail: feishuCommand('cancelScheduledMail', {
		group: 'mail message',
		name: 'cancel-scheduled',
		argument: 'message-id',
		description: 'Cancel a scheduled outgoing mail before delivery',
		examples: [
			{ command: 'woctl feishu --as user mail message cancel-scheduled <message-id> --yes' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
		],
		input(context) {
			const messageId = feishuArg(context.args, 0, 'Message ID');
			const mailboxId = serviceCliString(context.options, 'mailbox');
			return { messageId, mailboxId };
		},
	}),
	getMailSendStatus: feishuCommand('getMailSendStatus', {
		group: 'mail message',
		name: 'send-status',
		argument: 'message-id',
		description: 'Check per-recipient delivery status of a sent mail message',
		examples: [
			{ command: 'woctl feishu --as user mail message send-status <message-id>' },
		],
		options: [
			{ name: 'mailbox', description: 'Mailbox email address or me (default: me)' },
		],
		input(context) {
			const messageId = feishuArg(context.args, 0, 'Message ID');
			const mailboxId = serviceCliString(context.options, 'mailbox');
			return { messageId, mailboxId };
		},
	}),
};

export function createFeishuMailCommands(custom: {
	mailDraftCreate: ServiceCliOperation<IFeishuService>;
	mailDraftUpdate: ServiceCliOperation<IFeishuService>;
	mailSend: ServiceCliOperation<IFeishuService>;
}): ServiceCliOperation<IFeishuService>[] {
	return [
		feishuMailGeneratedCommands.getMailProfile,
		feishuMailGeneratedCommands.listAccessibleMailboxes,
		feishuMailGeneratedCommands.listMailFolders,
		feishuMailGeneratedCommands.createMailFolder,
		feishuMailGeneratedCommands.updateMailFolder,
		feishuMailGeneratedCommands.deleteMailFolder,
		feishuMailGeneratedCommands.listMailLabels,
		feishuMailGeneratedCommands.createMailLabel,
		feishuMailGeneratedCommands.updateMailLabel,
		feishuMailGeneratedCommands.deleteMailLabel,
		feishuMailGeneratedCommands.listMailMessages,
		feishuMailGeneratedCommands.getMailMessage,
		feishuMailGeneratedCommands.batchGetMailMessages,
		feishuMailGeneratedCommands.searchMail,
		feishuMailGeneratedCommands.getMailAttachmentUrls,
		feishuMailGeneratedCommands.modifyMailMessages,
		feishuMailGeneratedCommands.trashMailMessages,
		feishuMailGeneratedCommands.getMailSendStatus,
		feishuMailGeneratedCommands.cancelScheduledMail,
		feishuMailGeneratedCommands.listMailThreads,
		feishuMailGeneratedCommands.getMailThread,
		feishuMailGeneratedCommands.modifyMailThreads,
		feishuMailGeneratedCommands.trashMailThreads,
		feishuMailGeneratedCommands.listMailRules,
		feishuMailGeneratedCommands.createMailRule,
		feishuMailGeneratedCommands.updateMailRule,
		feishuMailGeneratedCommands.deleteMailRule,
		feishuMailGeneratedCommands.listMailSignatures,
		feishuMailGeneratedCommands.listMailDrafts,
		feishuMailGeneratedCommands.getMailDraft,
		custom.mailDraftCreate,
		custom.mailDraftUpdate,
		feishuMailGeneratedCommands.deleteMailDraft,
		feishuMailGeneratedCommands.sendMailDraft,
		custom.mailSend,
	];
}
