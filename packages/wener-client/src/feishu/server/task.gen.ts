// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { recordPage, withRecord } from './response';
import { type FeishuCallOptions, type FeishuRecord, type FeishuUserIdType } from './types';

export class FeishuTaskApi extends FeishuApiBase {
	#json(
		method: string,
		template: string,
		params: Record<string, string>,
		query: Record<string, string | number | boolean | undefined>,
		json: unknown,
		options: FeishuCallOptions,
	) {
		return this.transport.json(
			{
				method,
				...feishuRoute(template, params),
				query,
				...(json === undefined ? {} : { json }),
			},
			options,
		);
	}

	/** `POST task/v2/tasks`. */
	async createTask(params: { userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'task/v2/tasks', {}, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
		return withRecord(data, 'task');
	}

	/** `GET task/v2/tasks/{task_guid}`. */
	async getTask(params: { taskGuid: string; userIdType?: FeishuUserIdType }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'task/v2/tasks/{task_guid}', { task_guid: params.taskGuid }, { user_id_type: params.userIdType ?? 'open_id' }, undefined, options);
		return withRecord(data, 'task');
	}

	/** `PATCH task/v2/tasks/{task_guid}`. */
	async updateTask(params: { taskGuid: string; userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('PATCH', 'task/v2/tasks/{task_guid}', { task_guid: params.taskGuid }, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
		return withRecord(data, 'task');
	}

	/** `DELETE task/v2/tasks/{task_guid}`. */
	deleteTask(params: { taskGuid: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'task/v2/tasks/{task_guid}', { task_guid: params.taskGuid }, {}, undefined, options);
	}

	/** `GET task/v2/tasks`. */
	async listTasks(params: { userIdType?: FeishuUserIdType; completed?: boolean; pageSize?: number; pageToken?: string } = {}, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'task/v2/tasks', {}, { user_id_type: params.userIdType ?? 'open_id', type: 'my_tasks', completed: params.completed, page_size: params.pageSize, page_token: params.pageToken }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `GET task/v2/task_v2/list_related_task`. */
	async listRelatedTasks(params: { userIdType?: FeishuUserIdType; completed?: boolean; pageSize?: number; pageToken?: string } = {}, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'task/v2/task_v2/list_related_task', {}, { user_id_type: params.userIdType ?? 'open_id', completed: params.completed, page_size: params.pageSize, page_token: params.pageToken }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `POST task/v2/tasks/search`. */
	async searchTasks(params: { pageSize?: number; pageToken?: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'task/v2/tasks/search', {}, { page_size: params.pageSize, page_token: params.pageToken }, params.body, options);
		return recordPage(data, 'items');
	}

	/** `POST task/v2/tasks/{task_guid}/add_members`. */
	async addMembers(params: { taskGuid: string; userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'task/v2/tasks/{task_guid}/add_members', { task_guid: params.taskGuid }, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
		return withRecord(data, 'task');
	}

	/** `POST task/v2/tasks/{task_guid}/remove_members`. */
	async removeMembers(params: { taskGuid: string; userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'task/v2/tasks/{task_guid}/remove_members', { task_guid: params.taskGuid }, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
		return withRecord(data, 'task');
	}

	/** `POST task/v2/tasks/{task_guid}/add_reminders`. */
	async addReminders(params: { taskGuid: string; userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'task/v2/tasks/{task_guid}/add_reminders', { task_guid: params.taskGuid }, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
		return withRecord(data, 'task');
	}

	/** `POST task/v2/tasks/{task_guid}/remove_reminders`. */
	async removeReminders(params: { taskGuid: string; userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'task/v2/tasks/{task_guid}/remove_reminders', { task_guid: params.taskGuid }, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
		return withRecord(data, 'task');
	}

	/** `POST task/v2/tasks/{task_guid}/set_ancestor_task`. */
	setAncestor(params: { taskGuid: string; userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'task/v2/tasks/{task_guid}/set_ancestor_task', { task_guid: params.taskGuid }, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
	}

	/** `POST task/v2/comments`. */
	async createComment(params: { userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'task/v2/comments', {}, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
		return withRecord(data, 'comment');
	}

	/** `GET task/v2/comments`. */
	async listComments(params: { userIdType?: FeishuUserIdType; taskGuid: string; direction?: 'asc' | 'desc'; pageSize?: number; pageToken?: string }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'task/v2/comments', {}, { user_id_type: params.userIdType ?? 'open_id', resource_type: 'task', resource_id: params.taskGuid, direction: params.direction, page_size: params.pageSize, page_token: params.pageToken }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `POST task/v2/tasks/{task_guid}/add_tasklist`. */
	async addToTasklist(params: { taskGuid: string; userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'task/v2/tasks/{task_guid}/add_tasklist', { task_guid: params.taskGuid }, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
		return withRecord(data, 'task');
	}

	/** `POST task/v2/tasks/{task_guid}/remove_tasklist`. */
	async removeFromTasklist(params: { taskGuid: string; userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'task/v2/tasks/{task_guid}/remove_tasklist', { task_guid: params.taskGuid }, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
		return withRecord(data, 'task');
	}

	/** `GET task/v2/tasklists`. */
	async listTasklists(params: { userIdType?: FeishuUserIdType; pageSize?: number; pageToken?: string } = {}, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'task/v2/tasklists', {}, { user_id_type: params.userIdType ?? 'open_id', page_size: params.pageSize, page_token: params.pageToken }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `GET task/v2/tasklists/{tasklist_guid}`. */
	async getTasklist(params: { tasklistGuid: string; userIdType?: FeishuUserIdType }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'task/v2/tasklists/{tasklist_guid}', { tasklist_guid: params.tasklistGuid }, { user_id_type: params.userIdType ?? 'open_id' }, undefined, options);
		return withRecord(data, 'tasklist');
	}

	/** `POST task/v2/tasklists`. */
	async createTasklist(params: { userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'task/v2/tasklists', {}, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
		return withRecord(data, 'tasklist');
	}

	/** `DELETE task/v2/tasklists/{tasklist_guid}`. */
	deleteTasklist(params: { tasklistGuid: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'task/v2/tasklists/{tasklist_guid}', { tasklist_guid: params.tasklistGuid }, {}, undefined, options);
	}

	/** `GET task/v2/tasklists/{tasklist_guid}/tasks`. */
	async listTasklistTasks(params: { tasklistGuid: string; userIdType?: FeishuUserIdType; completed?: boolean; pageSize?: number; pageToken?: string }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'task/v2/tasklists/{tasklist_guid}/tasks', { tasklist_guid: params.tasklistGuid }, { user_id_type: params.userIdType ?? 'open_id', completed: params.completed, page_size: params.pageSize, page_token: params.pageToken }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `POST task/v2/tasklists/search`. */
	async searchTasklists(params: { pageSize?: number; pageToken?: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'task/v2/tasklists/search', {}, { page_size: params.pageSize, page_token: params.pageToken }, params.body, options);
		return recordPage(data, 'items');
	}

	/** `POST task/v2/tasklists/{tasklist_guid}/add_members`. */
	async addTasklistMembers(params: { tasklistGuid: string; userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'task/v2/tasklists/{tasklist_guid}/add_members', { tasklist_guid: params.tasklistGuid }, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
		return withRecord(data, 'tasklist');
	}

	/** `POST task/v2/tasklists/{tasklist_guid}/remove_members`. */
	async removeTasklistMembers(params: { tasklistGuid: string; userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'task/v2/tasklists/{tasklist_guid}/remove_members', { tasklist_guid: params.tasklistGuid }, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
		return withRecord(data, 'tasklist');
	}
}
