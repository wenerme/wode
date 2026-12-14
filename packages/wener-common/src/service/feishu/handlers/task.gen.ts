// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { feishuSpecTransforms } from '../spec-runtime';
import type { FeishuHandlers } from './types';

export type FeishuTaskGeneratedHandlerName = 'createTask' | 'getTask' | 'deleteTask' | 'listTasks' | 'listRelatedTasks' | 'searchTasks' | 'addTaskMembers' | 'removeTaskMembers' | 'addTaskReminder' | 'removeTaskReminders' | 'setTaskAncestor' | 'createTaskComment' | 'listTaskComments' | 'addTaskToTasklist' | 'removeTaskFromTasklist' | 'listTasklists' | 'getTasklist' | 'createTasklist' | 'deleteTasklist' | 'listTasklistTasks' | 'searchTasklists' | 'addTasklistMembers' | 'removeTasklistMembers';
export type FeishuTaskCustomHandlerName = 'updateTask';

export const feishuTaskGeneratedHandlers: FeishuHandlers<FeishuTaskGeneratedHandlerName> = {
	createTask(client, input, { call }) {
		const _val0 = (input.assignees !== undefined || input.followers !== undefined) ? feishuSpecTransforms.taskMembers({ assignees: input.assignees, followers: input.followers }) : undefined;
		const _val1 = (input.tasklistGuid !== undefined || input.sectionGuid !== undefined) ? feishuSpecTransforms.singleTasklist({ tasklistGuid: input.tasklistGuid, sectionGuid: input.sectionGuid }) : undefined;
		const body = {
			...(input.summary === undefined ? {} : { summary: input.summary }),
			...(input.description === undefined ? {} : { description: input.description }),
			...(input.due === undefined ? {} : { due: feishuSpecTransforms.taskTime(input.due) }),
			...(input.start === undefined ? {} : { start: feishuSpecTransforms.taskTime(input.start) }),
			...(_val0 !== undefined && (!Array.isArray(_val0) || _val0.length) ? { members: _val0 } : {}),
			...(_val1 !== undefined && (!Array.isArray(_val1) || _val1.length) ? { tasklists: _val1 } : {}),
			...(input.isMilestone === undefined ? {} : { is_milestone: input.isMilestone }),
			...(input.clientToken === undefined ? {} : { client_token: input.clientToken }),
		};
		return client.task.createTask({ userIdType: input.userIdType, body }, call);
	},
	getTask: (client, input, { call }) => client.task.getTask({ taskGuid: input.taskGuid, userIdType: input.userIdType }, call),
	deleteTask: (client, input, { call }) => client.task.deleteTask({ taskGuid: input.taskGuid }, call),
	listTasks: (client, input, { call }) => client.task.listTasks({ userIdType: input.userIdType, completed: input.completed, pageSize: input.pageSize, pageToken: input.pageToken }, call),
	listRelatedTasks: (client, input, { call }) => client.task.listRelatedTasks({ userIdType: input.userIdType, completed: input.completed, pageSize: input.pageSize, pageToken: input.pageToken }, call),
	searchTasks(client, input, { call }) {
		const _val0 = (input.dueFrom !== undefined || input.dueTo !== undefined) ? feishuSpecTransforms.taskTimeRange({ from: input.dueFrom, to: input.dueTo }) : undefined;
		const _obj1 = {
			...(input.creatorIds === undefined ? {} : { creator_ids: input.creatorIds }),
			...(input.assigneeIds === undefined ? {} : { assignee_ids: input.assigneeIds }),
			...(input.followerIds === undefined ? {} : { follower_ids: input.followerIds }),
			...(input.completed === undefined ? {} : { is_completed: input.completed }),
			...(_val0 === undefined ? {} : { due_time: _val0 }),
		};
		const body = {
			query: input.query ?? '',
			...(Object.keys(_obj1).length ? { filter: _obj1 } : {}),
		};
		return client.task.searchTasks({ pageSize: input.pageSize, pageToken: input.pageToken, body }, call);
	},
	addTaskMembers(client, input, { call }) {
		const _val0 = (input.assignees !== undefined || input.followers !== undefined) ? feishuSpecTransforms.taskMembers({ assignees: input.assignees, followers: input.followers }) : undefined;
		const body = {
			...(_val0 === undefined ? {} : { members: _val0 }),
			...(input.clientToken === undefined ? {} : { client_token: input.clientToken }),
		};
		return client.task.addMembers({ taskGuid: input.taskGuid, userIdType: input.userIdType, body }, call);
	},
	removeTaskMembers(client, input, { call }) {
		const _val0 = (input.assignees !== undefined || input.followers !== undefined) ? feishuSpecTransforms.taskMembers({ assignees: input.assignees, followers: input.followers }) : undefined;
		const body = {
			...(_val0 === undefined ? {} : { members: _val0 }),
		};
		return client.task.removeMembers({ taskGuid: input.taskGuid, userIdType: input.userIdType, body }, call);
	},
	addTaskReminder(client, input, { call }) {
		const body = {
			...(input.minutes === undefined ? {} : { reminders: feishuSpecTransforms.reminderMinutes(input.minutes) }),
		};
		return client.task.addReminders({ taskGuid: input.taskGuid, userIdType: input.userIdType, body }, call);
	},
	removeTaskReminders(client, input, { call }) {
		const body = {
			...(input.reminderIds === undefined ? {} : { reminder_ids: input.reminderIds }),
		};
		return client.task.removeReminders({ taskGuid: input.taskGuid, userIdType: input.userIdType, body }, call);
	},
	setTaskAncestor(client, input, { call }) {
		const body = {
			...(input.ancestorGuid === undefined ? {} : { ancestor_guid: input.ancestorGuid }),
		};
		return client.task.setAncestor({ taskGuid: input.taskGuid, userIdType: input.userIdType, body }, call);
	},
	createTaskComment(client, input, { call }) {
		const body = {
			...(input.content === undefined ? {} : { content: input.content }),
			resource_type: 'task',
			...(input.taskGuid === undefined ? {} : { resource_id: input.taskGuid }),
			...(input.replyToCommentId === undefined ? {} : { reply_to_comment_id: input.replyToCommentId }),
		};
		return client.task.createComment({ userIdType: input.userIdType, body }, call);
	},
	listTaskComments: (client, input, { call }) => client.task.listComments({ userIdType: input.userIdType, taskGuid: input.taskGuid, direction: input.direction, pageSize: input.pageSize, pageToken: input.pageToken }, call),
	addTaskToTasklist(client, input, { call }) {
		const body = {
			...(input.tasklistGuid === undefined ? {} : { tasklist_guid: input.tasklistGuid }),
			...(input.sectionGuid === undefined ? {} : { section_guid: input.sectionGuid }),
		};
		return client.task.addToTasklist({ taskGuid: input.taskGuid, userIdType: input.userIdType, body }, call);
	},
	removeTaskFromTasklist(client, input, { call }) {
		const body = {
			...(input.tasklistGuid === undefined ? {} : { tasklist_guid: input.tasklistGuid }),
		};
		return client.task.removeFromTasklist({ taskGuid: input.taskGuid, userIdType: input.userIdType, body }, call);
	},
	listTasklists: (client, input, { call }) => client.task.listTasklists({ userIdType: input.userIdType, pageSize: input.pageSize, pageToken: input.pageToken }, call),
	getTasklist: (client, input, { call }) => client.task.getTasklist({ tasklistGuid: input.tasklistGuid, userIdType: input.userIdType }, call),
	createTasklist(client, input, { call }) {
		const _val0 = (input.editors !== undefined || input.viewers !== undefined) ? feishuSpecTransforms.tasklistMembers({ editors: input.editors, viewers: input.viewers }) : undefined;
		const body = {
			...(input.name === undefined ? {} : { name: input.name }),
			...(_val0 !== undefined && (!Array.isArray(_val0) || _val0.length) ? { members: _val0 } : {}),
		};
		return client.task.createTasklist({ userIdType: input.userIdType, body }, call);
	},
	deleteTasklist: (client, input, { call }) => client.task.deleteTasklist({ tasklistGuid: input.tasklistGuid }, call),
	listTasklistTasks: (client, input, { call }) => client.task.listTasklistTasks({ tasklistGuid: input.tasklistGuid, userIdType: input.userIdType, completed: input.completed, pageSize: input.pageSize, pageToken: input.pageToken }, call),
	searchTasklists(client, input, { call }) {
		const _val0 = (input.createdFrom !== undefined || input.createdTo !== undefined) ? feishuSpecTransforms.taskTimeRange({ from: input.createdFrom, to: input.createdTo }) : undefined;
		const _obj1 = {
			...(input.creatorIds === undefined ? {} : { user_id: input.creatorIds }),
			...(_val0 === undefined ? {} : { create_time: _val0 }),
		};
		const body = {
			query: input.query ?? '',
			...(Object.keys(_obj1).length ? { filter: _obj1 } : {}),
		};
		return client.task.searchTasklists({ pageSize: input.pageSize, pageToken: input.pageToken, body }, call);
	},
	addTasklistMembers(client, input, { call }) {
		const _val0 = (input.editors !== undefined || input.viewers !== undefined) ? feishuSpecTransforms.tasklistMembers({ editors: input.editors, viewers: input.viewers }) : undefined;
		const body = {
			...(_val0 === undefined ? {} : { members: _val0 }),
		};
		return client.task.addTasklistMembers({ tasklistGuid: input.tasklistGuid, userIdType: input.userIdType, body }, call);
	},
	removeTasklistMembers(client, input, { call }) {
		const _val0 = (input.editors !== undefined || input.viewers !== undefined) ? feishuSpecTransforms.tasklistMembers({ editors: input.editors, viewers: input.viewers }) : undefined;
		const body = {
			...(_val0 === undefined ? {} : { members: _val0 }),
		};
		return client.task.removeTasklistMembers({ tasklistGuid: input.tasklistGuid, userIdType: input.userIdType, body }, call);
	},
};
