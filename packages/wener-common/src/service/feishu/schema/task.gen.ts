// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { z } from 'zod';
import { feishuSpecSchemaChecks, feishuSpecSchemas } from '../spec-runtime';
import { dryRun, pageOf, pageSize } from './common';

export const FeishuTaskSchema = z.looseObject({
	guid: z.string().optional(),
	summary: z.string().optional(),
});
export const FeishuTaskOutputSchema = z.looseObject({
	task: FeishuTaskSchema,
});
export const FeishuTaskPageOutputSchema = pageOf(FeishuTaskSchema);
export const FeishuTaskSearchHitSchema = z.looseObject({
	id: z.string().optional(),
	display_info: z.string().optional(),
	meta_data: z.looseObject({}).optional(),
});
export const FeishuTaskSearchOutputSchema = pageOf(FeishuTaskSearchHitSchema);
export const FeishuTasklistSchema = z.looseObject({
	guid: z.string().optional(),
	name: z.string().optional(),
});
export const FeishuTasklistOutputSchema = z.looseObject({
	tasklist: FeishuTasklistSchema,
});
export const FeishuTasklistPageOutputSchema = pageOf(FeishuTasklistSchema);
export const FeishuTaskCommentSchema = z.looseObject({
	id: z.string().optional(),
	content: z.string().optional(),
});
export const FeishuCreateTaskCommentOutputSchema = z.looseObject({
	comment: FeishuTaskCommentSchema,
});
export const FeishuListTaskCommentsOutputSchema = pageOf(FeishuTaskCommentSchema);
export const FeishuTaskDeleteOutputSchema = z.looseObject({});
export const FeishuSetTaskAncestorOutputSchema = z.looseObject({});

export const FeishuCreateTaskInputSchema = z.strictObject({
	dryRun,
	summary: z.string().trim().min(1).max(3000),
	description: z.string().min(1).max(3000).optional(),
	due: feishuSpecSchemas.taskTime.optional(),
	start: feishuSpecSchemas.taskTime.optional(),
	assignees: feishuSpecSchemas.taskMemberIds.optional(),
	followers: feishuSpecSchemas.taskMemberIds.optional(),
	tasklistGuid: feishuSpecSchemas.tasklistGuid.optional(),
	sectionGuid: feishuSpecSchemas.sectionGuid.optional(),
	isMilestone: z.boolean().optional(),
	clientToken: feishuSpecSchemas.clientToken.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
})
	.refine((value) => value.sectionGuid === undefined || value.tasklistGuid !== undefined, {
		path: ['sectionGuid'],
		message: 'needs tasklistGuid',
	})
	.refine(feishuSpecSchemaChecks.taskMemberLimit, 'At most 50 members per request');

export const FeishuGetTaskInputSchema = z.strictObject({
	taskGuid: feishuSpecSchemas.taskGuid,
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuUpdateTaskInputSchema = z.strictObject({
	dryRun,
	taskGuid: feishuSpecSchemas.taskGuid,
	summary: z.string().trim().min(1).max(3000).optional(),
	description: z.string().min(1).max(3000).optional(),
	due: feishuSpecSchemas.taskTime.optional(),
	start: feishuSpecSchemas.taskTime.optional(),
	completed: z.boolean().optional(),
	isMilestone: z.boolean().optional(),
	clear: z.array(z.enum(['due', 'start', 'description'])).min(1).max(3).optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
})
	.refine(
		(value) => (['summary', 'description', 'due', 'start', 'completed', 'isMilestone', 'clear'] as const).some((key) => value[key] !== undefined),
		'Provide at least one field to update',
	)
	.refine(
		(value) => !value.clear?.some((key) => value[key as keyof typeof value] !== undefined),
		{ path: ['clear'], message: 'must not name a field that is also set' },
	);

export const FeishuDeleteTaskInputSchema = z.strictObject({
	dryRun,
	taskGuid: feishuSpecSchemas.taskGuid,
});

export const FeishuListTasksInputSchema = z.strictObject({
	completed: z.boolean().optional(),
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
})
	.default({});

export const FeishuListRelatedTasksInputSchema = z.strictObject({
	completed: z.boolean().optional(),
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
})
	.default({});

export const FeishuSearchTasksInputSchema = z.strictObject({
	query: z.string().trim().min(1).max(200).optional(),
	creatorIds: feishuSpecSchemas.taskMemberIds.optional(),
	assigneeIds: feishuSpecSchemas.taskMemberIds.optional(),
	followerIds: feishuSpecSchemas.taskMemberIds.optional(),
	completed: z.boolean().optional(),
	dueFrom: feishuSpecSchemas.taskTime.optional(),
	dueTo: feishuSpecSchemas.taskTime.optional(),
	pageSize: pageSize(30),
	pageToken: feishuSpecSchemas.pageToken.optional(),
})
	.refine(
		(value) => (['query', 'creatorIds', 'assigneeIds', 'followerIds', 'completed', 'dueFrom', 'dueTo'] as const).some((key) => value[key] !== undefined),
		'Provide a query or at least one filter',
	);

export const FeishuAddTaskMembersInputSchema = z.strictObject({
	dryRun,
	taskGuid: feishuSpecSchemas.taskGuid,
	assignees: feishuSpecSchemas.taskMemberIds.optional(),
	followers: feishuSpecSchemas.taskMemberIds.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
	clientToken: feishuSpecSchemas.clientToken.optional(),
})
	.refine(
		(value) => (['assignees', 'followers'] as const).some((key) => value[key] !== undefined),
		'Provide at least one assignee or follower',
	)
	.refine(feishuSpecSchemaChecks.taskMemberLimit, 'At most 50 members per request');

export const FeishuRemoveTaskMembersInputSchema = z.strictObject({
	dryRun,
	taskGuid: feishuSpecSchemas.taskGuid,
	assignees: feishuSpecSchemas.taskMemberIds.optional(),
	followers: feishuSpecSchemas.taskMemberIds.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
})
	.refine(
		(value) => (['assignees', 'followers'] as const).some((key) => value[key] !== undefined),
		'Provide at least one assignee or follower',
	)
	.refine(feishuSpecSchemaChecks.taskMemberLimit, 'At most 50 members per request');

export const FeishuAddTaskReminderInputSchema = z.strictObject({
	dryRun,
	taskGuid: feishuSpecSchemas.taskGuid,
	minutes: z.number().int().min(0).max(527040),
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuRemoveTaskRemindersInputSchema = z.strictObject({
	dryRun,
	taskGuid: feishuSpecSchemas.taskGuid,
	reminderIds: z.array(feishuSpecSchemas.id).min(1).max(10),
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuSetTaskAncestorInputSchema = z.strictObject({
	dryRun,
	taskGuid: feishuSpecSchemas.taskGuid,
	ancestorGuid: feishuSpecSchemas.taskGuid.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuCreateTaskCommentInputSchema = z.strictObject({
	dryRun,
	taskGuid: feishuSpecSchemas.taskGuid,
	content: z.string().min(1).max(3000),
	replyToCommentId: feishuSpecSchemas.id.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuListTaskCommentsInputSchema = z.strictObject({
	taskGuid: feishuSpecSchemas.taskGuid,
	direction: z.enum(['asc', 'desc']).optional(),
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuAddTaskToTasklistInputSchema = z.strictObject({
	dryRun,
	taskGuid: feishuSpecSchemas.taskGuid,
	tasklistGuid: feishuSpecSchemas.tasklistGuid,
	userIdType: feishuSpecSchemas.userIdType.optional(),
	sectionGuid: feishuSpecSchemas.sectionGuid.optional(),
});

export const FeishuTaskTasklistInputSchema = z.strictObject({
	dryRun,
	taskGuid: feishuSpecSchemas.taskGuid,
	tasklistGuid: feishuSpecSchemas.tasklistGuid,
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuListTasklistsInputSchema = z.strictObject({
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
})
	.default({});

export const FeishuGetTasklistInputSchema = z.strictObject({
	tasklistGuid: feishuSpecSchemas.tasklistGuid,
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuCreateTasklistInputSchema = z.strictObject({
	dryRun,
	name: z.string().trim().min(1).max(100),
	editors: feishuSpecSchemas.taskMemberIds.optional(),
	viewers: feishuSpecSchemas.taskMemberIds.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuDeleteTasklistInputSchema = z.strictObject({
	dryRun,
	tasklistGuid: feishuSpecSchemas.tasklistGuid,
});

export const FeishuListTasklistTasksInputSchema = z.strictObject({
	tasklistGuid: feishuSpecSchemas.tasklistGuid,
	completed: z.boolean().optional(),
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuSearchTasklistsInputSchema = z.strictObject({
	query: z.string().trim().min(1).max(200).optional(),
	creatorIds: feishuSpecSchemas.taskMemberIds.optional(),
	createdFrom: feishuSpecSchemas.taskTime.optional(),
	createdTo: feishuSpecSchemas.taskTime.optional(),
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
})
	.refine(
		(value) => (['query', 'creatorIds', 'createdFrom', 'createdTo'] as const).some((key) => value[key] !== undefined),
		'Provide a query or at least one filter',
	);

export const FeishuAddTasklistMembersInputSchema = z.strictObject({
	dryRun,
	tasklistGuid: feishuSpecSchemas.tasklistGuid,
	editors: feishuSpecSchemas.taskMemberIds.optional(),
	viewers: feishuSpecSchemas.taskMemberIds.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
})
	.refine(
		(value) => (['editors', 'viewers'] as const).some((key) => value[key] !== undefined),
		'Provide at least one editor or viewer',
	);

export const FeishuRemoveTasklistMembersInputSchema = z.strictObject({
	dryRun,
	tasklistGuid: feishuSpecSchemas.tasklistGuid,
	editors: feishuSpecSchemas.taskMemberIds.optional(),
	viewers: feishuSpecSchemas.taskMemberIds.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
})
	.refine(
		(value) => (['editors', 'viewers'] as const).some((key) => value[key] !== undefined),
		'Provide at least one editor or viewer',
	);
