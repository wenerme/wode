// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { z } from 'zod';
import { FeishuLooseScalarSchema, feishuSpecSchemas } from '../spec-runtime';
import { dryRun, optionalDynamicValue, pageSize } from './common';

export const FeishuSlidesCreateOutputSchema = z.looseObject({
	xml_presentation_id: z.string().optional(),
	slide_ids: optionalDynamicValue,
	revision_id: FeishuLooseScalarSchema.optional(),
	url: z.string().optional(),
	issues: optionalDynamicValue,
});
export const FeishuSlidesGetOutputSchema = z.looseObject({
	xml_presentation: z.looseObject({}).optional(),
});
export const FeishuSlidesHistoryPageOutputSchema = z.looseObject({
	entries: optionalDynamicValue,
	hasMore: z.boolean().optional(),
	pageToken: z.string().optional(),
	has_more: z.boolean().optional(),
	page_token: z.string().optional(),
});
export const FeishuSlidesRevertOutputSchema = z.looseObject({
	task_id: z.string().optional(),
	status: z.string().optional(),
	poll_after_ms: FeishuLooseScalarSchema.optional(),
	history_version_id: z.string().optional(),
});
export const FeishuSlidesRevertStatusOutputSchema = z.looseObject({
	status: z.string().optional(),
	failed_block_tokens: optionalDynamicValue,
	history_version_id: z.string().optional(),
});
export const FeishuSlideGetOutputSchema = z.looseObject({
	slide: z.looseObject({}).optional(),
	revision_id: FeishuLooseScalarSchema.optional(),
});
export const FeishuSlideCreateOutputSchema = z.looseObject({
	slide_id: z.string().optional(),
	revision_id: FeishuLooseScalarSchema.optional(),
	issues: optionalDynamicValue,
});
export const FeishuSlideReplaceOutputSchema = z.looseObject({
	revision_id: FeishuLooseScalarSchema.optional(),
	failed_part_index: FeishuLooseScalarSchema.optional(),
	failed_reason: z.string().optional(),
});
export const FeishuSlideDeleteOutputSchema = z.looseObject({
	revision_id: FeishuLooseScalarSchema.optional(),
});
export const FeishuSlideImagesOutputSchema = z.looseObject({
	slide_images: optionalDynamicValue,
	total_count: FeishuLooseScalarSchema.optional(),
	revision: FeishuLooseScalarSchema.optional(),
});
export const FeishuSlideRenderOutputSchema = z.looseObject({
	slide_image: z.looseObject({}).optional(),
});

export const FeishuCreateSlidesPresentationInputSchema = z.strictObject({
	dryRun,
	xmlPresentation: feishuSpecSchemas.jsonObject.optional(),
})
	.default({});

export const FeishuGetSlidesPresentationInputSchema = z.strictObject({
	presentationId: feishuSpecSchemas.pathId,
	revisionId: z.number().int().min(0).optional(),
	removeAttrId: z.boolean().optional(),
});

export const FeishuGetSlideInputSchema = z.strictObject({
	presentationId: feishuSpecSchemas.pathId,
	slideId: feishuSpecSchemas.pathId.optional(),
	slideNumber: z.number().int().min(1).optional(),
	revisionId: z.number().int().min(0).optional(),
})
	.refine(
		(value) => (['slideId', 'slideNumber'] as const).some((key) => value[key] !== undefined),
		'Provide --slide-id or --slide-number',
	);

export const FeishuCreateSlideInputSchema = z.strictObject({
	dryRun,
	presentationId: feishuSpecSchemas.pathId,
	slide: feishuSpecSchemas.jsonObjectString,
	beforeSlideId: feishuSpecSchemas.pathId.optional(),
	revisionId: z.number().int().min(0).optional(),
	idempotencyKey: feishuSpecSchemas.clientToken.optional(),
});

export const FeishuReplaceSlideInputSchema = z.strictObject({
	dryRun,
	presentationId: feishuSpecSchemas.pathId,
	slideId: feishuSpecSchemas.pathId,
	parts: feishuSpecSchemas.jsonArrayString,
	comment: z.string().min(1).max(1000).optional(),
	revisionId: z.number().int().min(0).optional(),
	idempotencyKey: feishuSpecSchemas.clientToken.optional(),
});

export const FeishuDeleteSlideInputSchema = z.strictObject({
	dryRun,
	presentationId: feishuSpecSchemas.pathId,
	slideId: feishuSpecSchemas.pathId,
	revisionId: z.number().int().min(0).optional(),
	idempotencyKey: feishuSpecSchemas.clientToken.optional(),
});

export const FeishuListSlidesHistoriesInputSchema = z.strictObject({
	presentationId: feishuSpecSchemas.pathId,
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
});

export const FeishuRevertSlidesHistoryInputSchema = z.strictObject({
	dryRun,
	presentationId: feishuSpecSchemas.pathId,
	historyVersionId: feishuSpecSchemas.pathId,
});

export const FeishuGetSlidesRevertStatusInputSchema = z.strictObject({
	presentationId: feishuSpecSchemas.pathId,
	taskId: feishuSpecSchemas.pathId,
});

export const FeishuListSlideImagesInputSchema = z.strictObject({
	presentationId: feishuSpecSchemas.pathId,
	slideIds: z.array(feishuSpecSchemas.pathId).min(1).max(10).optional(),
	slideNumbers: feishuSpecSchemas.jsonArrayString.optional(),
});

export const FeishuRenderSlideImageInputSchema = z.strictObject({
	dryRun,
	content: z.string().min(1).max(262144),
});
