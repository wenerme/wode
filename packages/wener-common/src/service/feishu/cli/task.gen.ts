// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { serviceCliString, serviceCliStrings, type ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import type { IFeishuService } from '../IFeishuService';
import { feishuCliBoolChoice, feishuCliEnumArray, feishuCliTaskTime, feishuReminderMinutes, feishuTaskGuid } from './spec-runtime';
import { feishuCommand } from './command';
import { feishuArg, feishuEnum, feishuFlag, feishuOptions, feishuPageInput, feishuReadText, feishuRequired, feishuUserIdType } from './input';
import { feishuCliTable } from './output';

export const feishuTaskGeneratedCommands = {
	createTask: feishuCommand('createTask', {
		group: 'task',
		name: 'create',
		description: 'Create a task, optionally with assignees, followers, due and start times and a tasklist',
		examples: [
			{ command: 'woctl feishu --as user task create --summary "Review" --due 2026-12-01 --yes' },
			{ command: 'woctl feishu task create --summary "Ship" --assignee ou_xxx --due 2026-12-01T18:00:00+08:00 --tasklist <guid> --yes' },
		],
		options: [
			{ name: 'summary', description: 'Task title, at most 3000 characters' },
			{ name: 'description', description: 'Task description: text, @file or - for stdin; at most 3000 characters' },
			{ name: 'due', description: 'Due time: epoch seconds (10 digits) or milliseconds (13 digits), an RFC 3339 date-time with a UTC offset, or YYYY-MM-DD for all day' },
			{ name: 'start', description: 'Start time, in the same form; all-day like --due' },
			{ name: 'assignee', description: 'Assignee: a user in --user-id-type, or an app by cli_ app ID; repeat for each', repeatable: true },
			{ name: 'follower', description: 'Follower: a user in --user-id-type, or an app by cli_ app ID; repeat for each', repeatable: true },
			{ name: 'tasklist', description: 'Put the task into this tasklist (GUID or applink)' },
			{ name: 'section', description: 'With --tasklist: the section GUID' },
			{ name: 'milestone', description: 'Mark the task as a milestone', type: 'boolean' },
			{ name: 'idempotency-key', description: 'Client token: a repeated request with it is applied once' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('task'),
		async input(context) {
			const summary = feishuRequired(context.options, 'summary');
			const due = feishuCliTaskTime(context.options, 'due');
			const start = feishuCliTaskTime(context.options, 'start');
			const assignees = serviceCliStrings(context.options, 'assignee');
			const followers = serviceCliStrings(context.options, 'follower');
			const _raw_tasklistGuid = serviceCliString(context.options, 'tasklist');
			const tasklistGuid = _raw_tasklistGuid === undefined ? undefined : feishuTaskGuid(_raw_tasklistGuid, 'Tasklist GUID');
			const sectionGuid = serviceCliString(context.options, 'section');
			const isMilestone = feishuFlag(context.options, 'milestone');
			const clientToken = serviceCliString(context.options, 'idempotency-key');
			const _raw_description = serviceCliString(context.options, 'description');
			if (sectionGuid !== undefined && tasklistGuid === undefined) throw new ServiceCliInputError('--section requires --tasklist');
			const description = _raw_description === undefined ? undefined : await feishuReadText(context, _raw_description, 'Feishu task description', 16384);
			return { summary, due, start, assignees, followers, tasklistGuid, sectionGuid, isMilestone, clientToken, description, userIdType: feishuUserIdType(context.options) };
		},
	}),
	getTask: feishuCommand('getTask', {
		group: 'task',
		name: 'get',
		argument: 'task-guid',
		description: 'Get a task by GUID or applink',
		examples: [
			{ command: 'woctl feishu task get 8f0e2c4a-0000-0000-0000-000000000000 --json' },
		],
		options: [
			feishuOptions.userIdType,
		],
		table: feishuCliTable('task'),
		input(context) {
			const taskGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Task GUID'), 'Task GUID');
			return { taskGuid, userIdType: feishuUserIdType(context.options) };
		},
	}),
	updateTask: feishuCommand('updateTask', {
		group: 'task',
		name: 'update',
		argument: 'task-guid',
		description: 'Change the given task fields; --clear empties due, start or description',
		examples: [
			{ command: 'woctl feishu task update <guid> --summary "Review v2" --due 2026-12-02 --yes' },
			{ command: 'woctl feishu task update <guid> --clear due --yes' },
		],
		options: [
			{ name: 'summary', description: 'New title' },
			{ name: 'description', description: 'New description: text, @file or - for stdin' },
			{ name: 'due', description: 'New due time: epoch seconds (10 digits) or milliseconds (13 digits), an RFC 3339 date-time with a UTC offset, or YYYY-MM-DD for all day' },
			{ name: 'start', description: 'New start time, in the same form' },
			{ name: 'clear', description: 'Field to empty: due, start or description; repeatable', repeatable: true },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('task'),
		async input(context) {
			const taskGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Task GUID'), 'Task GUID');
			const clear = feishuCliEnumArray(context.options, 'clear', ['due', 'start', 'description'] as const, '--clear must be due, start or description');
			for (const _field of clear ?? []) {
				if (serviceCliString(context.options, _field) !== undefined) throw new ServiceCliInputError(`--${_field} cannot be combined with --clear ${_field}`);
			}
			const summary = serviceCliString(context.options, 'summary');
			const due = feishuCliTaskTime(context.options, 'due');
			const start = feishuCliTaskTime(context.options, 'start');
			const _raw_description = serviceCliString(context.options, 'description');
			if (summary === undefined && _raw_description === undefined && due === undefined && start === undefined && clear === undefined) throw new ServiceCliInputError('Provide at least one field to change');
			const description = _raw_description === undefined ? undefined : await feishuReadText(context, _raw_description, 'Feishu task description', 16384);
			return { taskGuid, clear, summary, due, start, description, userIdType: feishuUserIdType(context.options) };
		},
	}),
	deleteTask: feishuCommand('deleteTask', {
		group: 'task',
		name: 'delete',
		argument: 'task-guid',
		description: 'Delete a task',
		examples: [
			{ command: 'woctl feishu task delete <guid> --yes --confirm-high-risk' },
		],
		input(context) {
			const taskGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Task GUID'), 'Task GUID');
			return { taskGuid };
		},
	}),
	listTasks: feishuCommand('listTasks', {
		pagination: {},
		group: 'task',
		name: 'list',
		description: 'List the caller\'s own tasks (my_tasks): yours only with --as user; without --as the bot is used and lists the tasks assigned to the app, usually none',
		examples: [
			{ command: 'woctl feishu --as user task list --completed false --page-all --output jsonl' },
			{ command: 'woctl feishu --as bot task list --json', description: 'Tasks assigned to the app itself' },
		],
		options: [
			{ name: 'completed', description: 'Only completed (true) or open (false) tasks' },
			feishuOptions.userIdType,
			...feishuOptions.page(100),
		],
		table: feishuCliTable('tasks'),
		input(context) {
			const completed = feishuCliBoolChoice(context.options, 'completed');
			return { completed, userIdType: feishuUserIdType(context.options), ...feishuPageInput(context.options, 100) };
		},
	}),
	listRelatedTasks: feishuCommand('listRelatedTasks', {
		pagination: {},
		group: 'task',
		name: 'related',
		description: 'List the tasks related to you (created, assigned or followed); user identity only',
		examples: [
			{ command: 'woctl feishu task related --completed false --page-all --json' },
		],
		options: [
			{ name: 'completed', description: 'Only completed (true) or open (false) tasks' },
			feishuOptions.userIdType,
			...feishuOptions.page(100),
		],
		table: feishuCliTable('tasks'),
		input(context) {
			const completed = feishuCliBoolChoice(context.options, 'completed');
			return { completed, userIdType: feishuUserIdType(context.options), ...feishuPageInput(context.options, 100) };
		},
	}),
	searchTasks: feishuCommand('searchTasks', {
		pagination: {},
		group: 'task',
		name: 'search',
		arguments: '[query]',
		description: 'Search tasks by keyword and/or filters; user identity only',
		examples: [
			{ command: 'woctl feishu task search \'release\' --json' },
			{ command: 'woctl feishu task search --assignee ou_xxx --completed false --page-all --output jsonl' },
		],
		options: [
			{ name: 'creator', description: 'Creator open_id; repeatable', repeatable: true },
			{ name: 'assignee', description: 'Assignee open_id; repeatable', repeatable: true },
			{ name: 'follower', description: 'Follower open_id; repeatable', repeatable: true },
			{ name: 'completed', description: 'Only completed (true) or open (false) tasks' },
			{ name: 'due-from', description: 'Due on or after: epoch seconds (10 digits) or milliseconds (13 digits), an RFC 3339 date-time with a UTC offset, or YYYY-MM-DD (from 00:00:00Z of that day)' },
			{ name: 'due-to', description: 'Due on or before, in the same form; a date includes that whole UTC day (until 23:59:59Z)' },
			...feishuOptions.page(30),
		],
		table: feishuCliTable('taskSearch'),
		input(context) {
			if (context.args.length > 1) throw new ServiceCliInputError('Quote a query with spaces as one argument');
			const query = context.args[0]?.trim() || undefined;
			const creatorIds = serviceCliStrings(context.options, 'creator');
			const assigneeIds = serviceCliStrings(context.options, 'assignee');
			const followerIds = serviceCliStrings(context.options, 'follower');
			const completed = feishuCliBoolChoice(context.options, 'completed');
			const dueFrom = feishuCliTaskTime(context.options, 'due-from');
			const dueTo = feishuCliTaskTime(context.options, 'due-to');
			if (query === undefined && creatorIds === undefined && assigneeIds === undefined && followerIds === undefined && completed === undefined && dueFrom === undefined && dueTo === undefined) throw new ServiceCliInputError('Provide a query or at least one filter');
			return { query, creatorIds, assigneeIds, followerIds, completed, dueFrom, dueTo, ...feishuPageInput(context.options, 30) };
		},
	}),
	addTaskMembers: feishuCommand('addTaskMembers', {
		group: 'task member',
		name: 'add',
		argument: 'task-guid',
		description: 'Add assignees and/or followers to a task',
		examples: [
			{ command: 'woctl feishu task member add <guid> --follower ou_xxx --yes' },
		],
		options: [
			{ name: 'assignee', description: 'Assignee: a user in --user-id-type, or an app by cli_ app ID; repeat for each', repeatable: true },
			{ name: 'follower', description: 'Follower: a user in --user-id-type, or an app by cli_ app ID; repeat for each', repeatable: true },
			{ name: 'idempotency-key', description: 'Client token: a repeated request with it is applied once' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('task'),
		input(context) {
			const taskGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Task GUID'), 'Task GUID');
			const assignees = serviceCliStrings(context.options, 'assignee');
			const followers = serviceCliStrings(context.options, 'follower');
			const clientToken = serviceCliString(context.options, 'idempotency-key');
			if (assignees === undefined && followers === undefined) throw new ServiceCliInputError('Provide at least one --assignee or --follower');
			return { taskGuid, assignees, followers, clientToken, userIdType: feishuUserIdType(context.options) };
		},
	}),
	removeTaskMembers: feishuCommand('removeTaskMembers', {
		group: 'task member',
		name: 'remove',
		argument: 'task-guid',
		description: 'Remove assignees and/or followers from a task',
		examples: [
			{ command: 'woctl feishu task member remove <guid> --follower ou_xxx --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'assignee', description: 'Assignee: a user in --user-id-type, or an app by cli_ app ID; repeat for each', repeatable: true },
			{ name: 'follower', description: 'Follower: a user in --user-id-type, or an app by cli_ app ID; repeat for each', repeatable: true },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('task'),
		input(context) {
			const taskGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Task GUID'), 'Task GUID');
			const assignees = serviceCliStrings(context.options, 'assignee');
			const followers = serviceCliStrings(context.options, 'follower');
			if (assignees === undefined && followers === undefined) throw new ServiceCliInputError('Provide at least one --assignee or --follower');
			return { taskGuid, assignees, followers, userIdType: feishuUserIdType(context.options) };
		},
	}),
	addTaskReminder: feishuCommand('addTaskReminder', {
		group: 'task reminder',
		name: 'add',
		argument: 'task-guid',
		description: 'Remind before the due time of a task; a task keeps at most one reminder, so remove the current first',
		examples: [
			{ command: 'woctl feishu task reminder add <guid> --before 30m --yes' },
		],
		options: [
			{ name: 'before', description: 'How long before the due time: minutes, or 30m, 2h, 1d (0 is at the due time)' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('task'),
		input(context) {
			const taskGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Task GUID'), 'Task GUID');
			const minutes = feishuReminderMinutes(context.options, 'before');
			return { taskGuid, minutes, userIdType: feishuUserIdType(context.options) };
		},
	}),
	removeTaskReminders: feishuCommand('removeTaskReminders', {
		group: 'task reminder',
		name: 'remove',
		argument: 'task-guid',
		description: 'Remove reminders by ID (from the task\'s reminders)',
		examples: [
			{ command: 'woctl feishu task reminder remove <guid> --reminder 7000000000000000000 --yes' },
		],
		options: [
			{ name: 'reminder', description: 'Reminder ID; repeatable', repeatable: true },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('task'),
		input(context) {
			const taskGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Task GUID'), 'Task GUID');
			const reminderIds = serviceCliStrings(context.options, 'reminder');
			if (!reminderIds?.length) throw new ServiceCliInputError('Provide at least one --reminder');
			return { taskGuid, reminderIds, userIdType: feishuUserIdType(context.options) };
		},
	}),
	setTaskAncestor: feishuCommand('setTaskAncestor', {
		group: 'task',
		name: 'set-ancestor',
		arguments: '<task-guid> [ancestor-guid]',
		description: 'Make a task a subtask of another, or independent when no ancestor is given',
		examples: [
			{ command: 'woctl feishu task set-ancestor <guid> <parent-guid> --yes' },
		],
		options: [
			feishuOptions.userIdType,
		],
		input(context) {
			const taskGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Task GUID'), 'Task GUID');
			const ancestorGuid = context.args[1]?.trim() ? feishuTaskGuid(context.args[1]!, 'Task GUID') : undefined;
			return { taskGuid, ancestorGuid, userIdType: feishuUserIdType(context.options) };
		},
	}),
	createTaskComment: feishuCommand('createTaskComment', {
		group: 'task comment',
		name: 'create',
		argument: 'task-guid',
		description: 'Comment on a task, or reply to one of its comments',
		examples: [
			{ command: 'woctl feishu task comment create <guid> --content "Done, please check" --yes' },
		],
		options: [
			{ name: 'content', description: 'Comment text: text, @file or - for stdin; at most 3000 characters' },
			{ name: 'reply-to', description: 'Comment ID to reply to' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('taskComment'),
		async input(context) {
			const taskGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Task GUID'), 'Task GUID');
			const replyToCommentId = serviceCliString(context.options, 'reply-to');
			const _raw_content = serviceCliString(context.options, 'content');
			if (_raw_content === undefined) throw new ServiceCliInputError('--content is required');
			const content = await feishuReadText(context, _raw_content, 'Feishu task comment', 16384);
			return { taskGuid, replyToCommentId, content, userIdType: feishuUserIdType(context.options) };
		},
	}),
	listTaskComments: feishuCommand('listTaskComments', {
		pagination: {},
		group: 'task comment',
		name: 'list',
		argument: 'task-guid',
		description: 'List the comments of a task',
		examples: [
			{ command: 'woctl feishu task comment list <guid> --direction desc --json' },
		],
		options: [
			{ name: 'direction', description: 'Order by creation time: asc (Feishu default) or desc' },
			feishuOptions.userIdType,
			...feishuOptions.page(100),
		],
		table: feishuCliTable('taskComments'),
		input(context) {
			const taskGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Task GUID'), 'Task GUID');
			const direction = feishuEnum(context.options, 'direction', ['asc', 'desc'] as const);
			return { taskGuid, direction, userIdType: feishuUserIdType(context.options), ...feishuPageInput(context.options, 100) };
		},
	}),
	addTaskToTasklist: feishuCommand('addTaskToTasklist', {
		group: 'tasklist',
		name: 'add-task',
		arguments: '<tasklist-guid> <task-guid>',
		description: 'Put a task into a tasklist (and section)',
		examples: [
			{ command: 'woctl feishu tasklist add-task <tasklist-guid> <task-guid> --yes' },
		],
		options: [
			{ name: 'section', description: 'Section GUID in the tasklist' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('task'),
		input(context) {
			const tasklistGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Tasklist GUID'), 'Tasklist GUID');
			const taskGuid = feishuTaskGuid(feishuArg(context.args, 1, 'Task GUID'), 'Task GUID');
			const sectionGuid = serviceCliString(context.options, 'section');
			return { tasklistGuid, taskGuid, sectionGuid, userIdType: feishuUserIdType(context.options) };
		},
	}),
	removeTaskFromTasklist: feishuCommand('removeTaskFromTasklist', {
		group: 'tasklist',
		name: 'remove-task',
		arguments: '<tasklist-guid> <task-guid>',
		description: 'Take a task out of a tasklist; the task itself is kept',
		examples: [
			{ command: 'woctl feishu tasklist remove-task <tasklist-guid> <task-guid> --yes' },
		],
		options: [
			feishuOptions.userIdType,
		],
		table: feishuCliTable('task'),
		input(context) {
			const tasklistGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Tasklist GUID'), 'Tasklist GUID');
			const taskGuid = feishuTaskGuid(feishuArg(context.args, 1, 'Task GUID'), 'Task GUID');
			return { tasklistGuid, taskGuid, userIdType: feishuUserIdType(context.options) };
		},
	}),
	listTasklists: feishuCommand('listTasklists', {
		pagination: {},
		group: 'tasklist',
		name: 'list',
		description: 'List the tasklists the caller can see',
		examples: [
			{ command: 'woctl feishu tasklist list --page-all --json' },
		],
		options: [
			feishuOptions.userIdType,
			...feishuOptions.page(100),
		],
		table: feishuCliTable('tasklists'),
		input: (context) => ({ userIdType: feishuUserIdType(context.options), ...feishuPageInput(context.options, 100) }),
	}),
	getTasklist: feishuCommand('getTasklist', {
		group: 'tasklist',
		name: 'get',
		argument: 'tasklist-guid',
		description: 'Get a tasklist by GUID or applink',
		options: [
			feishuOptions.userIdType,
		],
		table: feishuCliTable('tasklist'),
		input(context) {
			const tasklistGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Tasklist GUID'), 'Tasklist GUID');
			return { tasklistGuid, userIdType: feishuUserIdType(context.options) };
		},
	}),
	createTasklist: feishuCommand('createTasklist', {
		group: 'tasklist',
		name: 'create',
		description: 'Create a tasklist owned by the caller (the app as the bot), optionally with editors and viewers',
		examples: [
			{ command: 'woctl feishu --as user tasklist create --name "Q4" --editor ou_xxx --yes' },
		],
		options: [
			{ name: 'name', description: 'Tasklist name, at most 100 characters' },
			{ name: 'editor', description: 'Editor: a user in --user-id-type, or an app by cli_ app ID; repeat for each', repeatable: true },
			{ name: 'viewer', description: 'Viewer: a user in --user-id-type, or an app by cli_ app ID; repeat for each', repeatable: true },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('tasklist'),
		input(context) {
			const name = feishuRequired(context.options, 'name');
			const editors = serviceCliStrings(context.options, 'editor');
			const viewers = serviceCliStrings(context.options, 'viewer');
			return { name, editors, viewers, userIdType: feishuUserIdType(context.options) };
		},
	}),
	deleteTasklist: feishuCommand('deleteTasklist', {
		group: 'tasklist',
		name: 'delete',
		argument: 'tasklist-guid',
		description: 'Delete a tasklist; its tasks are kept',
		examples: [
			{ command: 'woctl feishu tasklist delete <guid> --yes --confirm-high-risk' },
		],
		input(context) {
			const tasklistGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Tasklist GUID'), 'Tasklist GUID');
			return { tasklistGuid };
		},
	}),
	listTasklistTasks: feishuCommand('listTasklistTasks', {
		pagination: {},
		group: 'tasklist',
		name: 'tasks',
		argument: 'tasklist-guid',
		description: 'List the tasks of a tasklist',
		examples: [
			{ command: 'woctl feishu tasklist tasks <guid> --completed false --page-all --json' },
		],
		options: [
			{ name: 'completed', description: 'Only completed (true) or open (false) tasks' },
			feishuOptions.userIdType,
			...feishuOptions.page(100),
		],
		table: feishuCliTable('tasks'),
		input(context) {
			const tasklistGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Tasklist GUID'), 'Tasklist GUID');
			const completed = feishuCliBoolChoice(context.options, 'completed');
			return { tasklistGuid, completed, userIdType: feishuUserIdType(context.options), ...feishuPageInput(context.options, 100) };
		},
	}),
	searchTasklists: feishuCommand('searchTasklists', {
		pagination: {},
		group: 'tasklist',
		name: 'search',
		arguments: '[query]',
		description: 'Search tasklists by keyword and/or filters; user identity only',
		examples: [
			{ command: 'woctl feishu tasklist search \'Q4\' --json' },
		],
		options: [
			{ name: 'creator', description: 'Creator open_id; repeatable', repeatable: true },
			{ name: 'created-from', description: 'Created on or after: epoch seconds (10 digits) or milliseconds (13 digits), an RFC 3339 date-time with a UTC offset, or YYYY-MM-DD (from 00:00:00Z of that day)' },
			{ name: 'created-to', description: 'Created on or before, in the same form; a date includes that whole UTC day (until 23:59:59Z)' },
			...feishuOptions.page(100),
		],
		table: feishuCliTable('taskSearch'),
		input(context) {
			if (context.args.length > 1) throw new ServiceCliInputError('Quote a query with spaces as one argument');
			const query = context.args[0]?.trim() || undefined;
			const creatorIds = serviceCliStrings(context.options, 'creator');
			const createdFrom = feishuCliTaskTime(context.options, 'created-from');
			const createdTo = feishuCliTaskTime(context.options, 'created-to');
			if (query === undefined && creatorIds === undefined && createdFrom === undefined && createdTo === undefined) throw new ServiceCliInputError('Provide a query or at least one filter');
			return { query, creatorIds, createdFrom, createdTo, ...feishuPageInput(context.options, 100) };
		},
	}),
	addTasklistMembers: feishuCommand('addTasklistMembers', {
		group: 'tasklist member',
		name: 'add',
		argument: 'tasklist-guid',
		description: 'Add editors and/or viewers to a tasklist',
		examples: [
			{ command: 'woctl feishu tasklist member add <guid> --viewer ou_xxx --yes' },
		],
		options: [
			{ name: 'editor', description: 'Editor: a user in --user-id-type, or an app by cli_ app ID; repeat for each', repeatable: true },
			{ name: 'viewer', description: 'Viewer: a user in --user-id-type, or an app by cli_ app ID; repeat for each', repeatable: true },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('tasklist'),
		input(context) {
			const tasklistGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Tasklist GUID'), 'Tasklist GUID');
			const editors = serviceCliStrings(context.options, 'editor');
			const viewers = serviceCliStrings(context.options, 'viewer');
			if (editors === undefined && viewers === undefined) throw new ServiceCliInputError('Provide at least one --editor or --viewer');
			return { tasklistGuid, editors, viewers, userIdType: feishuUserIdType(context.options) };
		},
	}),
	removeTasklistMembers: feishuCommand('removeTasklistMembers', {
		group: 'tasklist member',
		name: 'remove',
		argument: 'tasklist-guid',
		description: 'Remove editors and/or viewers from a tasklist',
		examples: [
			{ command: 'woctl feishu tasklist member remove <guid> --viewer ou_xxx --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'editor', description: 'Editor: a user in --user-id-type, or an app by cli_ app ID; repeat for each', repeatable: true },
			{ name: 'viewer', description: 'Viewer: a user in --user-id-type, or an app by cli_ app ID; repeat for each', repeatable: true },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('tasklist'),
		input(context) {
			const tasklistGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Tasklist GUID'), 'Tasklist GUID');
			const editors = serviceCliStrings(context.options, 'editor');
			const viewers = serviceCliStrings(context.options, 'viewer');
			if (editors === undefined && viewers === undefined) throw new ServiceCliInputError('Provide at least one --editor or --viewer');
			return { tasklistGuid, editors, viewers, userIdType: feishuUserIdType(context.options) };
		},
	}),
};

export function createFeishuTaskCommands(custom: {
	taskComplete: ServiceCliOperation<IFeishuService>;
	taskReopen: ServiceCliOperation<IFeishuService>;
}): ServiceCliOperation<IFeishuService>[] {
	return [
		feishuTaskGeneratedCommands.listTasks,
		feishuTaskGeneratedCommands.getTask,
		feishuTaskGeneratedCommands.createTask,
		feishuTaskGeneratedCommands.updateTask,
		custom.taskComplete,
		custom.taskReopen,
		feishuTaskGeneratedCommands.deleteTask,
		feishuTaskGeneratedCommands.searchTasks,
		feishuTaskGeneratedCommands.listRelatedTasks,
		feishuTaskGeneratedCommands.setTaskAncestor,
		feishuTaskGeneratedCommands.addTaskMembers,
		feishuTaskGeneratedCommands.removeTaskMembers,
		feishuTaskGeneratedCommands.createTaskComment,
		feishuTaskGeneratedCommands.listTaskComments,
		feishuTaskGeneratedCommands.addTaskReminder,
		feishuTaskGeneratedCommands.removeTaskReminders,
		feishuTaskGeneratedCommands.listTasklists,
		feishuTaskGeneratedCommands.getTasklist,
		feishuTaskGeneratedCommands.createTasklist,
		feishuTaskGeneratedCommands.deleteTasklist,
		feishuTaskGeneratedCommands.listTasklistTasks,
		feishuTaskGeneratedCommands.searchTasklists,
		feishuTaskGeneratedCommands.addTaskToTasklist,
		feishuTaskGeneratedCommands.removeTaskFromTasklist,
		feishuTaskGeneratedCommands.addTasklistMembers,
		feishuTaskGeneratedCommands.removeTasklistMembers,
	];
}
