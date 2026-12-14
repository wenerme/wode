// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { z } from 'zod';
import { FeishuLooseScalarSchema, feishuSpecSchemas } from '../spec-runtime';
import { dryRun, optionalDynamicValue, pageOf, pageSize } from './common';

export const FeishuOkrCategorySchema = z.looseObject({
	id: z.string().optional(),
	category_type: z.string().optional(),
	enabled: z.boolean().optional(),
	color: z.string().optional(),
	name: z.looseObject({}).optional(),
});
export const FeishuOkrCategoryPageOutputSchema = pageOf(FeishuOkrCategorySchema);
export const FeishuOkrCycleSchema = z.looseObject({
	id: z.string().optional(),
	tenant_cycle_id: z.string().optional(),
	cycle_status: FeishuLooseScalarSchema.optional(),
	score: FeishuLooseScalarSchema.optional(),
	start_time: FeishuLooseScalarSchema.optional(),
	end_time: FeishuLooseScalarSchema.optional(),
});
export const FeishuOkrCyclePageOutputSchema = pageOf(FeishuOkrCycleSchema);
export const FeishuOkrObjectiveSchema = z.looseObject({
	id: z.string().optional(),
	cycle_id: z.string().optional(),
	position: FeishuLooseScalarSchema.optional(),
	weight: FeishuLooseScalarSchema.optional(),
	score: FeishuLooseScalarSchema.optional(),
	deadline: FeishuLooseScalarSchema.optional(),
});
export const FeishuOkrObjectiveOutputSchema = z.looseObject({
	objective: FeishuOkrObjectiveSchema,
});
export const FeishuOkrObjectivePageOutputSchema = pageOf(FeishuOkrObjectiveSchema);
export const FeishuOkrObjectiveItemsOutputSchema = z.looseObject({
	items: optionalDynamicValue,
});
export const FeishuOkrObjectiveIdOutputSchema = z.looseObject({
	objective_id: z.string().optional(),
});
export const FeishuOkrKeyResultSchema = z.looseObject({
	id: z.string().optional(),
	objective_id: z.string().optional(),
	position: FeishuLooseScalarSchema.optional(),
	weight: FeishuLooseScalarSchema.optional(),
	score: FeishuLooseScalarSchema.optional(),
	deadline: FeishuLooseScalarSchema.optional(),
});
export const FeishuOkrKeyResultOutputSchema = z.looseObject({
	key_result: FeishuOkrKeyResultSchema,
});
export const FeishuOkrKeyResultPageOutputSchema = pageOf(FeishuOkrKeyResultSchema);
export const FeishuOkrKeyResultItemsOutputSchema = z.looseObject({
	items: optionalDynamicValue,
});
export const FeishuOkrKeyResultIdOutputSchema = z.looseObject({
	key_result_id: z.string().optional(),
});
export const FeishuOkrAlignmentSchema = z.looseObject({
	id: z.string().optional(),
	from_entity_id: z.string().optional(),
	to_entity_id: z.string().optional(),
	create_time: FeishuLooseScalarSchema.optional(),
});
export const FeishuOkrAlignmentOutputSchema = z.looseObject({
	alignment: FeishuOkrAlignmentSchema,
});
export const FeishuOkrAlignmentPageOutputSchema = pageOf(FeishuOkrAlignmentSchema);
export const FeishuOkrAlignmentIdOutputSchema = z.looseObject({
	alignment_id: z.string().optional(),
});
export const FeishuOkrIndicatorSchema = z.looseObject({
	id: z.string().optional(),
	current_value: FeishuLooseScalarSchema.optional(),
	target_value: FeishuLooseScalarSchema.optional(),
	indicator_status: FeishuLooseScalarSchema.optional(),
});
export const FeishuOkrIndicatorOutputSchema = z.looseObject({
	indicator: FeishuOkrIndicatorSchema,
});
export const FeishuOkrIndicatorListOutputSchema = z.looseObject({
	indicator: optionalDynamicValue,
});
export const FeishuOkrProgressSchema = z.looseObject({
	id: z.string().optional(),
	modify_time: FeishuLooseScalarSchema.optional(),
	content: optionalDynamicValue,
	progress_rate: z.looseObject({}).optional(),
});
export const FeishuOkrProgressPageOutputSchema = pageOf(FeishuOkrProgressSchema);
export const FeishuOkrProgressRecordOutputSchema = z.looseObject({
	progress_id: z.string().optional(),
	modify_time: FeishuLooseScalarSchema.optional(),
	content: optionalDynamicValue,
});
export const FeishuOkrCommentSchema = z.looseObject({
	id: z.string().optional(),
	user_id: z.string().optional(),
	created_at: FeishuLooseScalarSchema.optional(),
	solved: z.boolean().optional(),
});
export const FeishuOkrCommentOutputSchema = z.looseObject({
	comment: FeishuOkrCommentSchema,
});
export const FeishuOkrCommentPageOutputSchema = pageOf(FeishuOkrCommentSchema);
export const FeishuOkrCreateCommentOutputSchema = z.looseObject({
	comment_id: z.string().optional(),
	selection_id: z.string().optional(),
});
export const FeishuOkrAffectedCommentsOutputSchema = z.looseObject({
	affected_comments: optionalDynamicValue,
});
export const FeishuOkrEmptyOutputSchema = z.looseObject({});

export const FeishuListOkrCategoriesInputSchema = z.strictObject({
	ownerType: z.enum(['user', 'department']).optional(),
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
})
	.default({});

export const FeishuListOkrCyclesInputSchema = z.strictObject({
	userId: feishuSpecSchemas.id,
	userIdType: feishuSpecSchemas.userIdType.optional(),
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
});

export const FeishuListOkrObjectivesInputSchema = z.strictObject({
	cycleId: feishuSpecSchemas.positiveIntId,
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuGetOkrObjectiveInputSchema = z.strictObject({
	objectiveId: feishuSpecSchemas.positiveIntId,
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuCreateOkrObjectiveInputSchema = z.strictObject({
	dryRun,
	cycleId: feishuSpecSchemas.positiveIntId,
	content: z.string().min(1).max(16384).optional(),
	notes: z.string().min(1).max(16384).optional(),
	deadline: feishuSpecSchemas.epochMs.optional(),
	weight: feishuSpecSchemas.decimalString.optional(),
	categoryId: feishuSpecSchemas.positiveIntId.optional(),
	score: feishuSpecSchemas.decimalString.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuUpdateOkrObjectiveInputSchema = z.strictObject({
	dryRun,
	objectiveId: feishuSpecSchemas.positiveIntId,
	content: z.string().min(1).max(16384).optional(),
	notes: z.string().min(1).max(16384).optional(),
	deadline: feishuSpecSchemas.epochMs.optional(),
	categoryId: feishuSpecSchemas.positiveIntId.optional(),
	score: feishuSpecSchemas.decimalString.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
})
	.refine(
		(value) => (['content', 'notes', 'deadline', 'categoryId', 'score'] as const).some((key) => value[key] !== undefined),
		'Provide at least one field to update',
	);

export const FeishuDeleteOkrObjectiveInputSchema = z.strictObject({
	dryRun,
	objectiveId: feishuSpecSchemas.positiveIntId,
});

export const FeishuReorderOkrObjectivesInputSchema = z.strictObject({
	dryRun,
	cycleId: feishuSpecSchemas.positiveIntId,
	objectiveIds: z.array(feishuSpecSchemas.positiveIntId).min(1).max(100),
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuUpdateOkrObjectiveWeightsInputSchema = z.strictObject({
	dryRun,
	cycleId: feishuSpecSchemas.positiveIntId,
	weights: feishuSpecSchemas.jsonArrayString,
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuListOkrKeyResultsInputSchema = z.strictObject({
	objectiveId: feishuSpecSchemas.positiveIntId,
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuGetOkrKeyResultInputSchema = z.strictObject({
	keyResultId: feishuSpecSchemas.positiveIntId,
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuCreateOkrKeyResultInputSchema = z.strictObject({
	dryRun,
	objectiveId: feishuSpecSchemas.positiveIntId,
	content: z.string().min(1).max(16384).optional(),
	deadline: feishuSpecSchemas.epochMs.optional(),
	score: feishuSpecSchemas.decimalString.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuUpdateOkrKeyResultInputSchema = z.strictObject({
	dryRun,
	keyResultId: feishuSpecSchemas.positiveIntId,
	content: z.string().min(1).max(16384).optional(),
	deadline: feishuSpecSchemas.epochMs.optional(),
	score: feishuSpecSchemas.decimalString.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
})
	.refine(
		(value) => (['content', 'deadline', 'score'] as const).some((key) => value[key] !== undefined),
		'Provide at least one field to update',
	);

export const FeishuDeleteOkrKeyResultInputSchema = z.strictObject({
	dryRun,
	keyResultId: feishuSpecSchemas.positiveIntId,
});

export const FeishuReorderOkrKeyResultsInputSchema = z.strictObject({
	dryRun,
	objectiveId: feishuSpecSchemas.positiveIntId,
	keyResultIds: z.array(feishuSpecSchemas.positiveIntId).min(1).max(100),
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuUpdateOkrKeyResultWeightsInputSchema = z.strictObject({
	dryRun,
	objectiveId: feishuSpecSchemas.positiveIntId,
	weights: feishuSpecSchemas.jsonArrayString,
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuListOkrObjectiveAlignmentsInputSchema = z.strictObject({
	objectiveId: feishuSpecSchemas.positiveIntId,
	alignType: z.enum(['aligned', 'aligning']).optional(),
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuGetOkrAlignmentInputSchema = z.strictObject({
	alignmentId: feishuSpecSchemas.positiveIntId,
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuCreateOkrAlignmentInputSchema = z.strictObject({
	dryRun,
	objectiveId: feishuSpecSchemas.positiveIntId,
	toObjectiveId: feishuSpecSchemas.positiveIntId,
});

export const FeishuDeleteOkrAlignmentInputSchema = z.strictObject({
	dryRun,
	alignmentId: feishuSpecSchemas.positiveIntId,
});

export const FeishuListOkrObjectiveIndicatorsInputSchema = z.strictObject({
	objectiveId: feishuSpecSchemas.positiveIntId,
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuListOkrKeyResultIndicatorsInputSchema = z.strictObject({
	keyResultId: feishuSpecSchemas.positiveIntId,
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuUpdateOkrIndicatorInputSchema = z.strictObject({
	dryRun,
	indicatorId: feishuSpecSchemas.positiveIntId,
	currentValueCalculateType: z.number().int().min(0).max(2).optional(),
	statusCalculateType: z.number().int().min(0).max(2).optional(),
	startValue: feishuSpecSchemas.decimalString.optional(),
	targetValue: feishuSpecSchemas.decimalString.optional(),
	currentValue: feishuSpecSchemas.decimalString.optional(),
	unit: feishuSpecSchemas.jsonObject.optional(),
	indicatorStatus: z.number().int().min(-1).max(2).optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
})
	.refine(
		(value) => (['currentValueCalculateType', 'statusCalculateType', 'startValue', 'targetValue', 'currentValue', 'unit', 'indicatorStatus'] as const).some((key) => value[key] !== undefined),
		'Provide at least one indicator field to update',
	);

export const FeishuListOkrObjectiveProgressesInputSchema = z.strictObject({
	objectiveId: feishuSpecSchemas.positiveIntId,
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuListOkrKeyResultProgressesInputSchema = z.strictObject({
	keyResultId: feishuSpecSchemas.positiveIntId,
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
	departmentIdType: z.enum(['department_id', 'open_department_id']).optional(),
});

export const FeishuGetOkrProgressInputSchema = z.strictObject({
	progressId: feishuSpecSchemas.positiveIntId,
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuCreateOkrProgressInputSchema = z.strictObject({
	dryRun,
	targetId: feishuSpecSchemas.positiveIntId,
	targetType: z.string().regex(new RegExp('^(?:objective|key_result)$', 'u'), 'must be objective or key_result'),
	content: z.string().min(1).max(16384),
	sourceTitle: z.string().trim().min(1).max(256).optional(),
	sourceUrl: z.string().trim().min(1).max(1024).optional(),
	progressPercent: feishuSpecSchemas.decimalString.optional(),
	progressStatus: z.enum(['normal', 'overdue', 'done']).optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
})
	.refine((value) => value.progressStatus === undefined || value.progressPercent !== undefined, {
		path: ['progressStatus'],
		message: 'progressStatus requires progressPercent',
	});

export const FeishuUpdateOkrProgressInputSchema = z.strictObject({
	dryRun,
	progressId: feishuSpecSchemas.positiveIntId,
	content: z.string().min(1).max(16384),
	progressPercent: feishuSpecSchemas.decimalString.optional(),
	progressStatus: z.enum(['normal', 'overdue', 'done']).optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
})
	.refine((value) => value.progressStatus === undefined || value.progressPercent !== undefined, {
		path: ['progressStatus'],
		message: 'progressStatus requires progressPercent',
	});

export const FeishuDeleteOkrProgressInputSchema = z.strictObject({
	dryRun,
	progressId: feishuSpecSchemas.positiveIntId,
});

export const FeishuListOkrCommentsInputSchema = z.strictObject({
	targetType: z.string().regex(new RegExp('^(?:cycle|progress|objective|key_result)$', 'u'), 'must be cycle, progress, objective or key_result'),
	targetId: feishuSpecSchemas.positiveIntId,
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuGetOkrCommentInputSchema = z.strictObject({
	commentId: feishuSpecSchemas.positiveIntId,
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuCreateOkrCommentInputSchema = z.strictObject({
	dryRun,
	targetType: z.string().regex(new RegExp('^(?:cycle|progress|objective|key_result)$', 'u'), 'must be cycle, progress, objective or key_result'),
	targetId: feishuSpecSchemas.positiveIntId,
	content: z.string().min(1).max(16384),
	selectedText: z.string().min(1).max(2000).optional(),
	refCommentId: feishuSpecSchemas.positiveIntId.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuUpdateOkrCommentInputSchema = z.strictObject({
	dryRun,
	commentId: feishuSpecSchemas.positiveIntId,
	content: z.string().min(1).max(16384),
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuSolveOkrCommentInputSchema = z.strictObject({
	dryRun,
	commentId: feishuSpecSchemas.positiveIntId,
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuReopenOkrCommentInputSchema = z.strictObject({
	dryRun,
	commentId: feishuSpecSchemas.positiveIntId,
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuDeleteOkrCommentInputSchema = z.strictObject({
	dryRun,
	commentId: feishuSpecSchemas.positiveIntId,
});
