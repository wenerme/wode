import type { FeishuTaskContract } from '../contract/task';
import { feishuTaskTime } from '../spec-runtime';
import { type FeishuTaskCustomHandlerName, feishuTaskGeneratedHandlers } from './task.gen';
import type { FeishuHandlers } from './types';

/** Field names of `updateTask` input and the Task API fields they set. */
const UPDATE_FIELDS = {
	summary: 'summary',
	description: 'description',
	due: 'due',
	start: 'start',
	completed: 'completed_at',
	isMilestone: 'is_milestone',
} as const;

const customHandlers: FeishuHandlers<FeishuTaskCustomHandlerName> = {
	updateTask(client, input, { call }) {
		const task: Record<string, unknown> = {};
		const updateFields: string[] = [];
		for (const [key, field] of Object.entries(UPDATE_FIELDS) as [keyof typeof UPDATE_FIELDS, string][]) {
			const value = input[key];
			if (value === undefined) continue;
			updateFields.push(field);
			// Feishu stores completed_at in whole seconds (live): send it so, and the answer matches later reads.
			if (key === 'completed') task[field] = value ? String(Math.floor(Date.now() / 1000) * 1000) : '0';
			else if (key === 'due' || key === 'start') task[field] = feishuTaskTime(value as string | number)!;
			else task[field] = value;
		}
		// A field named in update_fields but absent from task is emptied.
		for (const key of new Set(input.clear)) updateFields.push(UPDATE_FIELDS[key]);
		return client.task.updateTask(
			{ taskGuid: input.taskGuid, userIdType: input.userIdType, body: { task, update_fields: updateFields } },
			call,
		);
	},
};

export const feishuTaskHandlers: FeishuHandlers<keyof typeof FeishuTaskContract> = {
	...feishuTaskGeneratedHandlers,
	...customHandlers,
};
