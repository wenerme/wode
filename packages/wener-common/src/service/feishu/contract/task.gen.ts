// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { previewable } from '../schema/common';
import * as s from '../schema/task.gen';
import { both, feishu, highRisk, read, write } from './meta';

const user = ['user'] as const;

export const FeishuTaskContract = {
	createTask: feishu
		.input(s.FeishuCreateTaskInputSchema)
		.output(previewable(s.FeishuTaskOutputSchema))
		.meta(write(both, 'Create a task, optionally with assignees, followers, times and a tasklist.', { catalog: 'task.tasks.create' })),
	getTask: feishu
		.input(s.FeishuGetTaskInputSchema)
		.output(s.FeishuTaskOutputSchema)
		.meta(read(both, 'Get a task by GUID.', { catalog: 'task.tasks.get' })),
	updateTask: feishu
		.input(s.FeishuUpdateTaskInputSchema)
		.output(previewable(s.FeishuTaskOutputSchema))
		.meta(write(both, 'Update named task fields (clear empties due, start or description); completed true completes the task now (a completed task gets the new time), false reopens it.', { catalog: 'task.tasks.patch' })),
	deleteTask: feishu
		.input(s.FeishuDeleteTaskInputSchema)
		.output(previewable(s.FeishuTaskDeleteOutputSchema))
		.meta(highRisk(both, 'Delete a task; a high-risk write.', { catalog: 'task.tasks.delete' })),
	listTasks: feishu
		.input(s.FeishuListTasksInputSchema)
		.output(s.FeishuTaskPageOutputSchema)
		.meta(read(both, 'List the caller\'s own tasks (type my_tasks), paginated with pageToken; as the bot, the tasks assigned to the app.', { catalog: 'task.tasks.list' })),
	listRelatedTasks: feishu
		.input(s.FeishuListRelatedTasksInputSchema)
		.output(s.FeishuTaskPageOutputSchema)
		.meta(read(user, 'List the tasks related to the signed-in user, paginated with pageToken.')),
	searchTasks: feishu
		.input(s.FeishuSearchTasksInputSchema)
		.output(s.FeishuTaskSearchOutputSchema)
		.meta(read(user, 'Search tasks by keyword and/or filters as the signed-in user, paginated with pageToken.')),
	addTaskMembers: feishu
		.input(s.FeishuAddTaskMembersInputSchema)
		.output(previewable(s.FeishuTaskOutputSchema))
		.meta(write(both, 'Add assignees and/or followers to a task.', { catalog: 'task.members.add' })),
	removeTaskMembers: feishu
		.input(s.FeishuRemoveTaskMembersInputSchema)
		.output(previewable(s.FeishuTaskOutputSchema))
		.meta(highRisk(both, 'Remove assignees and/or followers from a task; a high-risk write.', { catalog: 'task.members.remove' })),
	addTaskReminder: feishu
		.input(s.FeishuAddTaskReminderInputSchema)
		.output(previewable(s.FeishuTaskOutputSchema))
		.meta(write(both, 'Add a reminder some minutes before the due time of a task (at most one per task).')),
	removeTaskReminders: feishu
		.input(s.FeishuRemoveTaskRemindersInputSchema)
		.output(previewable(s.FeishuTaskOutputSchema))
		.meta(write(both, 'Remove task reminders by ID.')),
	setTaskAncestor: feishu
		.input(s.FeishuSetTaskAncestorInputSchema)
		.output(previewable(s.FeishuSetTaskAncestorOutputSchema))
		.meta(write(both, 'Make a task a subtask of another, or independent without an ancestor.')),
	createTaskComment: feishu
		.input(s.FeishuCreateTaskCommentInputSchema)
		.output(previewable(s.FeishuCreateTaskCommentOutputSchema))
		.meta(write(both, 'Comment on a task, or reply to one of its comments.')),
	listTaskComments: feishu
		.input(s.FeishuListTaskCommentsInputSchema)
		.output(s.FeishuListTaskCommentsOutputSchema)
		.meta(read(both, 'List the comments of a task, paginated with pageToken.')),
	addTaskToTasklist: feishu
		.input(s.FeishuAddTaskToTasklistInputSchema)
		.output(previewable(s.FeishuTaskOutputSchema))
		.meta(write(both, 'Put a task into a tasklist (and section).')),
	removeTaskFromTasklist: feishu
		.input(s.FeishuTaskTasklistInputSchema)
		.output(previewable(s.FeishuTaskOutputSchema))
		.meta(write(both, 'Take a task out of a tasklist; the task itself is kept.')),
	listTasklists: feishu
		.input(s.FeishuListTasklistsInputSchema)
		.output(s.FeishuTasklistPageOutputSchema)
		.meta(read(both, 'List the tasklists the caller can see, paginated with pageToken.', { catalog: 'task.tasklists.list' })),
	getTasklist: feishu
		.input(s.FeishuGetTasklistInputSchema)
		.output(s.FeishuTasklistOutputSchema)
		.meta(read(both, 'Get a tasklist by GUID.', { catalog: 'task.tasklists.get' })),
	createTasklist: feishu
		.input(s.FeishuCreateTasklistInputSchema)
		.output(previewable(s.FeishuTasklistOutputSchema))
		.meta(write(both, 'Create a tasklist owned by the caller, optionally with editors and viewers.', { catalog: 'task.tasklists.create' })),
	deleteTasklist: feishu
		.input(s.FeishuDeleteTasklistInputSchema)
		.output(previewable(s.FeishuTaskDeleteOutputSchema))
		.meta(highRisk(both, 'Delete a tasklist (its tasks are kept); a high-risk write.', { catalog: 'task.tasklists.delete' })),
	listTasklistTasks: feishu
		.input(s.FeishuListTasklistTasksInputSchema)
		.output(s.FeishuTaskPageOutputSchema)
		.meta(read(both, 'List the tasks of a tasklist, paginated with pageToken.', { catalog: 'task.tasklists.tasks' })),
	searchTasklists: feishu
		.input(s.FeishuSearchTasklistsInputSchema)
		.output(s.FeishuTaskSearchOutputSchema)
		.meta(read(user, 'Search tasklists by keyword and/or filters as the signed-in user, paginated with pageToken.')),
	addTasklistMembers: feishu
		.input(s.FeishuAddTasklistMembersInputSchema)
		.output(previewable(s.FeishuTasklistOutputSchema))
		.meta(write(both, 'Add editors and/or viewers to a tasklist.', { catalog: 'task.tasklists.add_members' })),
	removeTasklistMembers: feishu
		.input(s.FeishuRemoveTasklistMembersInputSchema)
		.output(previewable(s.FeishuTasklistOutputSchema))
		.meta(highRisk(both, 'Remove editors and/or viewers from a tasklist; a high-risk write.', { catalog: 'task.tasklists.remove_members' })),
};
