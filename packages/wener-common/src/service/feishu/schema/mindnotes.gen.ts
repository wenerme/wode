// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { z } from 'zod';
import { feishuSpecSchemas } from '../spec-runtime';
import { dryRun, optionalDynamicValue } from './common';

export const FeishuMindnoteNodesOutputSchema = z.looseObject({
	nodes: optionalDynamicValue,
});
export const FeishuMindnoteCreateNodesOutputSchema = z.looseObject({
	client_token: z.string().optional(),
	ids: optionalDynamicValue,
});

export const FeishuListMindnoteNodesInputSchema = z.strictObject({
	mindnoteId: feishuSpecSchemas.pathId,
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuCreateMindnoteNodesInputSchema = z.strictObject({
	dryRun,
	mindnoteId: feishuSpecSchemas.pathId,
	nodes: feishuSpecSchemas.jsonArrayString,
	clientToken: feishuSpecSchemas.clientToken.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
});
