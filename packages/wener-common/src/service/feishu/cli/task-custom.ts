import { feishuTaskGuid } from './spec-runtime';
import { feishuCommand, feishuStep } from './command';
import { feishuArg, feishuOptions, feishuUserIdType } from './input';
import { feishuCliTable } from './output';

/** Whether a task read is completed: a `completed_at` other than 0 (Feishu sends `"0"` while open). */
export function feishuTaskCompleted(task: unknown): boolean {
	const at = task !== null && typeof task === 'object' ? (task as { completed_at?: unknown }).completed_at : undefined;
	return (typeof at === 'string' && at !== '' && at !== '0') || (typeof at === 'number' && at > 0);
}

/**
 * `task complete` / `task reopen`: read the task first, then send `updateTask` only when its state differs,
 * as lark-cli `+complete`/`+reopen`, both as the same caller. A dry run reads nothing.
 */
function feishuTaskStateCommand(complete: boolean) {
	const state = complete ? 'completed' : 'open';
	return feishuCommand(['getTask', 'updateTask'], {
		group: 'task',
		name: complete ? 'complete' : 'reopen',
		argument: 'task-guid',
		description: complete
			? 'Complete a task now (completed_at); a task already completed is left as is, keeping its completion time'
			: 'Reopen a completed task (completed_at 0); a task already open is left as is',
		examples: [{ command: `woctl feishu task ${complete ? 'complete' : 'reopen'} <guid> --yes` }],
		options: [feishuOptions.userIdType],
		table: feishuCliTable('task'),
		steps(context) {
			const taskGuid = feishuTaskGuid(feishuArg(context.args, 0, 'Task GUID'), 'Task GUID');
			const userIdType = feishuUserIdType(context.options);
			const write = feishuStep({ tool: 'updateTask', input: () => ({ taskGuid, completed: complete, userIdType }) });
			let read: Record<string, unknown> = {};
			return {
				async build(get) {
					read = (await get('getTask', { taskGuid, userIdType })) as Record<string, unknown>;
					return feishuTaskCompleted(read.task) === complete ? [] : [write];
				},
				preview: () => ({
					steps: [write],
					info: {
						reads: [{ method: 'GET', path: '/open-apis/task/v2/tasks/{task_guid}' }],
						note: `The task is read first; the update is skipped when it is already ${state}`,
					},
				}),
				finalize: {
					run: async ({ steps, output }) =>
						steps
							? { ...(output as Record<string, unknown>), changed: true }
							: { ...read, changed: false, note: `The task is already ${state}; nothing was changed` },
					skipped: ({ steps }, reason) => ({ reason, changed: steps > 0 }),
				},
			};
		},
	});
}

export const feishuTaskCustomCommands = {
	taskComplete: feishuTaskStateCommand(true),
	taskReopen: feishuTaskStateCommand(false),
};
