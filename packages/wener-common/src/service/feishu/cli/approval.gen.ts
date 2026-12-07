// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { serviceCliString, serviceCliStrings } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuCommand } from './command';
import { feishuArg, feishuEnum, feishuInteger, feishuOptions, feishuPageInput, feishuReadText, feishuRequired } from './input';
import { feishuCliTable } from './output';

export const feishuApprovalGeneratedCommands = {
	searchApprovalDefinitions: feishuCommand('searchApprovalDefinitions', {
		group: 'approval definition',
		name: 'search',
		description: 'Search launchable approval definitions (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user approval definition search --keyword "Leave" --yes' },
		],
		options: [
			{ name: 'keyword', description: 'Search keyword' },
			{ name: 'locale', description: 'Locale: zh-CN, en-US or ja-JP' },
			{ name: 'page-size', description: 'Page size, 1..100' },
			{ name: 'page-token', description: 'Page token from a previous result' },
		],
		input(context) {
			const keyword = serviceCliString(context.options, 'keyword');
			const locale = feishuEnum(context.options, 'locale', ['zh-CN', 'en-US', 'ja-JP'] as const);
			const pageSize = feishuInteger(context.options, 'page-size', 1, 100);
			const pageToken = serviceCliString(context.options, 'page-token');
			return { keyword, locale, pageSize, pageToken };
		},
	}),
	getApprovalDefinition: feishuCommand('getApprovalDefinition', {
		group: 'approval definition',
		name: 'get',
		argument: 'approval-code',
		description: 'Get approval definition details (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user approval definition get 7C468A54-8745-2245-9675-08B7C63E7A85' },
		],
		options: [
			{ name: 'locale', description: 'Locale such as zh-CN, en-US or ja-JP' },
		],
		table: feishuCliTable('approvalDefinition'),
		input(context) {
			const approvalCode = feishuArg(context.args, 0, 'Approval code');
			const locale = feishuEnum(context.options, 'locale', ['zh-CN', 'en-US', 'ja-JP', 'zh-HK', 'zh-TW', 'de-DE', 'es-ES', 'fr-FR', 'id-ID', 'it-IT', 'ko-KR', 'pt-BR', 'th-TH', 'vi-VN', 'ms-MY', 'ru-RU'] as const);
			return { approvalCode, locale };
		},
	}),
	getApprovalInstance: feishuCommand('getApprovalInstance', {
		group: 'approval instance',
		name: 'get',
		argument: 'instance-code',
		description: 'Get approval instance details (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user approval instance get 81D31358-93AF-92D6-7425-01A5D67C4E71' },
		],
		options: [
			{ name: 'locale', description: 'Locale such as zh-CN, en-US or ja-JP' },
			{ name: 'user-id-type', description: 'User ID type: open_id, union_id, user_id or user_key' },
		],
		table: feishuCliTable('approvalInstance'),
		input(context) {
			const instanceCode = feishuArg(context.args, 0, 'Instance code');
			const locale = feishuEnum(context.options, 'locale', ['zh-CN', 'en-US', 'ja-JP', 'zh-HK', 'zh-TW', 'de-DE', 'es-ES', 'fr-FR', 'id-ID', 'it-IT', 'ko-KR', 'pt-BR', 'th-TH', 'vi-VN', 'ms-MY', 'ru-RU'] as const);
			const userIdType = feishuEnum(context.options, 'user-id-type', ['open_id', 'union_id', 'user_id', 'user_key'] as const);
			return { instanceCode, locale, userIdType };
		},
	}),
	listInitiatedApprovalInstances: feishuCommand('listInitiatedApprovalInstances', {
		pagination: { itemsKey: 'instances' },
		group: 'approval instance',
		name: 'list',
		description: 'List approval instances initiated by the current user (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user approval instance list --page-size 20' },
		],
		options: [
			{ name: 'definition-code', description: 'Filter by approval definition code' },
			{ name: 'keyword', description: 'Search keyword' },
			{ name: 'start', description: 'Start timestamp (Unix seconds/milliseconds)' },
			{ name: 'end', description: 'End timestamp (Unix seconds/milliseconds)' },
			{ name: 'locale', description: 'Locale: zh-CN, en-US or ja-JP' },
			{ name: 'user-id-type', description: 'User ID type: open_id, union_id, user_id or user_key' },
			...feishuOptions.page(100),
		],
		input(context) {
			const definitionCode = serviceCliString(context.options, 'definition-code');
			const keyword = serviceCliString(context.options, 'keyword');
			const startTimestamp = serviceCliString(context.options, 'start');
			const endTimestamp = serviceCliString(context.options, 'end');
			const locale = feishuEnum(context.options, 'locale', ['zh-CN', 'en-US', 'ja-JP'] as const);
			const userIdType = feishuEnum(context.options, 'user-id-type', ['open_id', 'union_id', 'user_id', 'user_key'] as const);
			return { definitionCode, keyword, startTimestamp, endTimestamp, locale, userIdType, ...feishuPageInput(context.options, 100) };
		},
	}),
	createApprovalInstance: feishuCommand('createApprovalInstance', {
		group: 'approval instance',
		name: 'create',
		description: 'Initiate an approval instance (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user approval instance create --approval-code 7C468A54-8745-2245-9675-08B7C63E7A85 --form @form.json --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'approval-code', description: 'Approval definition code' },
			{ name: 'form', description: 'Form JSON string, @file or -' },
			{ name: 'node-approver-list', description: 'Node approvers JSON array, @file or -' },
			{ name: 'node-cc-list', description: 'Node CC JSON array, @file or -' },
			{ name: 'uuid', description: 'Idempotency UUID' },
		],
		async input(context) {
			const approvalCode = feishuRequired(context.options, 'approval-code');
			const uuid = serviceCliString(context.options, 'uuid');
			const _raw_form = serviceCliString(context.options, 'form');
			const _raw_nodeApproverList = serviceCliString(context.options, 'node-approver-list');
			const _raw_nodeCcList = serviceCliString(context.options, 'node-cc-list');
			const form = _raw_form === undefined ? undefined : await feishuReadText(context, _raw_form, 'Feishu form', 262144);
			const nodeApproverList = _raw_nodeApproverList === undefined ? undefined : await feishuReadText(context, _raw_nodeApproverList, 'Feishu node-approver-list', 16384);
			const nodeCcList = _raw_nodeCcList === undefined ? undefined : await feishuReadText(context, _raw_nodeCcList, 'Feishu node-cc-list', 16384);
			return { approvalCode, uuid, form, nodeApproverList, nodeCcList };
		},
	}),
	cancelApprovalInstance: feishuCommand('cancelApprovalInstance', {
		group: 'approval instance',
		name: 'cancel',
		argument: 'instance-code',
		description: 'Recall (cancel) an approval instance (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user approval instance cancel 81D31358-93AF-92D6-7425-01A5D67C4E71 --yes --confirm-high-risk' },
		],
		input(context) {
			const instanceCode = feishuArg(context.args, 0, 'Instance code');
			return { instanceCode };
		},
	}),
	ccApprovalInstance: feishuCommand('ccApprovalInstance', {
		group: 'approval instance',
		name: 'cc',
		argument: 'instance-code',
		description: 'Add CC users to an approval instance (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user approval instance cc 81D31358-93AF-92D6-7425-01A5D67C4E71 --user ou_xxx --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'user', description: 'CC user ID; repeat for each', repeatable: true },
			{ name: 'comment', description: 'Optional CC comment' },
			{ name: 'user-id-type', description: 'User ID type: open_id, union_id, user_id or user_key' },
		],
		input(context) {
			const instanceCode = feishuArg(context.args, 0, 'Instance code');
			const ccUserIds = serviceCliStrings(context.options, 'user');
			if (!ccUserIds?.length) throw new ServiceCliInputError('Provide at least one --user');
			const comment = serviceCliString(context.options, 'comment');
			const userIdType = feishuEnum(context.options, 'user-id-type', ['open_id', 'union_id', 'user_id', 'user_key'] as const);
			return { instanceCode, ccUserIds, comment, userIdType };
		},
	}),
	queryApprovalTasks: feishuCommand('queryApprovalTasks', {
		pagination: { itemsKey: 'tasks' },
		group: 'approval task',
		name: 'list',
		description: 'Query approval tasks by topic (1=todo, 2=done, 17=cc-unread, 18=cc-read; requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user approval task list --topic 1' },
		],
		options: [
			{ name: 'topic', description: 'Task topic: 1 (todo), 2 (done), 17 (CC unread), 18 (CC read)' },
			{ name: 'definition-code', description: 'Filter by approval definition code' },
			{ name: 'keyword', description: 'Search keyword' },
			{ name: 'start', description: 'Start timestamp (Unix seconds/milliseconds)' },
			{ name: 'end', description: 'End timestamp (Unix seconds/milliseconds)' },
			{ name: 'locale', description: 'Locale: zh-CN, en-US or ja-JP' },
			{ name: 'user-id-type', description: 'User ID type: open_id, union_id, user_id or user_key' },
			...feishuOptions.page(100),
		],
		input(context) {
			const topic = feishuRequired(context.options, 'topic');
			const definitionCode = serviceCliString(context.options, 'definition-code');
			const keyword = serviceCliString(context.options, 'keyword');
			const startTimestamp = serviceCliString(context.options, 'start');
			const endTimestamp = serviceCliString(context.options, 'end');
			const locale = feishuEnum(context.options, 'locale', ['zh-CN', 'en-US', 'ja-JP'] as const);
			const userIdType = feishuEnum(context.options, 'user-id-type', ['open_id', 'union_id', 'user_id', 'user_key'] as const);
			return { topic, definitionCode, keyword, startTimestamp, endTimestamp, locale, userIdType, ...feishuPageInput(context.options, 100) };
		},
	}),
	approveApprovalTask: feishuCommand('approveApprovalTask', {
		group: 'approval task',
		name: 'approve',
		arguments: '<instance-code> <task-id>',
		description: 'Approve an approval task (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user approval task approve 81D31358-93AF-92D6-7425-01A5D67C4E71 12345 --comment "Approved" --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'comment', description: 'Approval comment' },
			{ name: 'form', description: 'Updated form JSON string, @file or -' },
		],
		async input(context) {
			const instanceCode = feishuArg(context.args, 0, 'Instance code');
			const taskId = feishuArg(context.args, 1, 'Task ID');
			const comment = serviceCliString(context.options, 'comment');
			const _raw_form = serviceCliString(context.options, 'form');
			const form = _raw_form === undefined ? undefined : await feishuReadText(context, _raw_form, 'Feishu form', 262144);
			return { instanceCode, taskId, comment, form };
		},
	}),
	rejectApprovalTask: feishuCommand('rejectApprovalTask', {
		group: 'approval task',
		name: 'reject',
		arguments: '<instance-code> <task-id>',
		description: 'Reject an approval task (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user approval task reject 81D31358-93AF-92D6-7425-01A5D67C4E71 12345 --comment "Declined" --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'comment', description: 'Rejection comment' },
		],
		input(context) {
			const instanceCode = feishuArg(context.args, 0, 'Instance code');
			const taskId = feishuArg(context.args, 1, 'Task ID');
			const comment = serviceCliString(context.options, 'comment');
			return { instanceCode, taskId, comment };
		},
	}),
	transferApprovalTask: feishuCommand('transferApprovalTask', {
		group: 'approval task',
		name: 'transfer',
		arguments: '<instance-code> <task-id>',
		description: 'Transfer an approval task to another user (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user approval task transfer 81D31358-93AF-92D6-7425-01A5D67C4E71 12345 --to ou_xxx --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'to', description: 'Target user ID to transfer to' },
			{ name: 'comment', description: 'Transfer comment' },
			{ name: 'user-id-type', description: 'User ID type: open_id, union_id, user_id or user_key' },
		],
		input(context) {
			const instanceCode = feishuArg(context.args, 0, 'Instance code');
			const taskId = feishuArg(context.args, 1, 'Task ID');
			const transferUserId = feishuRequired(context.options, 'to');
			const comment = serviceCliString(context.options, 'comment');
			const userIdType = feishuEnum(context.options, 'user-id-type', ['open_id', 'union_id', 'user_id', 'user_key'] as const);
			return { instanceCode, taskId, transferUserId, comment, userIdType };
		},
	}),
	remindApprovalTasks: feishuCommand('remindApprovalTasks', {
		group: 'approval task',
		name: 'remind',
		argument: 'instance-code',
		description: 'Remind approvers for pending tasks (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user approval task remind 81D31358-93AF-92D6-7425-01A5D67C4E71 --task-id 12345 --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'task-id', description: 'Task ID to remind; repeat for each', repeatable: true },
			{ name: 'comment', description: 'Reminder message' },
		],
		input(context) {
			const instanceCode = feishuArg(context.args, 0, 'Instance code');
			const taskIds = serviceCliStrings(context.options, 'task-id');
			if (!taskIds?.length) throw new ServiceCliInputError('Provide at least one --task-id');
			const comment = serviceCliString(context.options, 'comment');
			return { instanceCode, taskIds, comment };
		},
	}),
	addSignApprovalTask: feishuCommand('addSignApprovalTask', {
		group: 'approval task',
		name: 'add-sign',
		arguments: '<instance-code> <task-id>',
		description: 'Add signers to an approval task (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user approval task add-sign 81D31358-93AF-92D6-7425-01A5D67C4E71 12345 --user ou_xxx --type 1 --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'user', description: 'Signer user ID; repeat for each', repeatable: true },
			{ name: 'type', description: 'Add-sign type: 1 (before), 2 (after), 3 (parallel)' },
			{ name: 'method', description: 'Approval method: 1 (AND), 2 (OR), 3 (sequential)' },
			{ name: 'comment', description: 'Comment' },
			{ name: 'user-id-type', description: 'User ID type: open_id, union_id, user_id or user_key' },
		],
		input(context) {
			const instanceCode = feishuArg(context.args, 0, 'Instance code');
			const taskId = feishuArg(context.args, 1, 'Task ID');
			const addSignUserIds = serviceCliStrings(context.options, 'user');
			if (!addSignUserIds?.length) throw new ServiceCliInputError('Provide at least one --user');
			const addSignType = feishuRequired(context.options, 'type');
			const approvalMethod = feishuInteger(context.options, 'method', 1, 3);
			const comment = serviceCliString(context.options, 'comment');
			const userIdType = feishuEnum(context.options, 'user-id-type', ['open_id', 'union_id', 'user_id', 'user_key'] as const);
			return { instanceCode, taskId, addSignUserIds, addSignType, approvalMethod, comment, userIdType };
		},
	}),
	rollbackApprovalTask: feishuCommand('rollbackApprovalTask', {
		group: 'approval task',
		name: 'rollback',
		arguments: '<instance-code> <task-id>',
		description: 'Roll back an approval task to earlier node(s) (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user approval task rollback 81D31358-93AF-92D6-7425-01A5D67C4E71 12345 --node-id node_1 --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'node-id', description: 'Target node ID to roll back to; repeat for each', repeatable: true },
			{ name: 'comment', description: 'Rollback reason' },
		],
		input(context) {
			const instanceCode = feishuArg(context.args, 0, 'Instance code');
			const taskId = feishuArg(context.args, 1, 'Task ID');
			const nodeIds = serviceCliStrings(context.options, 'node-id');
			if (!nodeIds?.length) throw new ServiceCliInputError('Provide at least one --node-id');
			const comment = serviceCliString(context.options, 'comment');
			return { instanceCode, taskId, nodeIds, comment };
		},
	}),
};

export const feishuApprovalCommands = [
	feishuApprovalGeneratedCommands.searchApprovalDefinitions,
	feishuApprovalGeneratedCommands.getApprovalDefinition,
	feishuApprovalGeneratedCommands.getApprovalInstance,
	feishuApprovalGeneratedCommands.listInitiatedApprovalInstances,
	feishuApprovalGeneratedCommands.createApprovalInstance,
	feishuApprovalGeneratedCommands.cancelApprovalInstance,
	feishuApprovalGeneratedCommands.ccApprovalInstance,
	feishuApprovalGeneratedCommands.queryApprovalTasks,
	feishuApprovalGeneratedCommands.approveApprovalTask,
	feishuApprovalGeneratedCommands.rejectApprovalTask,
	feishuApprovalGeneratedCommands.transferApprovalTask,
	feishuApprovalGeneratedCommands.remindApprovalTasks,
	feishuApprovalGeneratedCommands.addSignApprovalTask,
	feishuApprovalGeneratedCommands.rollbackApprovalTask,
];
