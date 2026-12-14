// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { z } from 'zod';
import { feishuSpecSchemas } from '../spec-runtime';
import { dryRun, optionalDynamicValue } from './common';

export const FeishuWhiteboardNodesOutputSchema = z.looseObject({
	nodes: optionalDynamicValue,
});
export const FeishuWhiteboardCreateNodesOutputSchema = z.looseObject({
	ids: optionalDynamicValue,
});
export const FeishuWhiteboardCreateDiagramOutputSchema = z.looseObject({
	node_id: z.string().optional(),
});
export const FeishuWhiteboardExportSvgOutputSchema = z.looseObject({
	svg: z.string().optional(),
});

export const FeishuListWhiteboardNodesInputSchema = z.strictObject({
	whiteboardId: feishuSpecSchemas.pathId,
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuCreateWhiteboardNodesInputSchema = z.strictObject({
	dryRun,
	whiteboardId: feishuSpecSchemas.pathId,
	nodes: feishuSpecSchemas.jsonArrayString,
	overwrite: z.boolean().optional(),
	clientToken: feishuSpecSchemas.clientToken.optional(),
});

export const FeishuCreateWhiteboardDiagramInputSchema = z.strictObject({
	dryRun,
	whiteboardId: feishuSpecSchemas.pathId,
	format: z.string().regex(new RegExp('^(?:plantuml|mermaid|svg)$', 'u'), 'must be plantuml, mermaid or svg'),
	source: z.string().min(1).max(262144),
	diagramType: z.number().int().min(0).max(10).optional(),
	parseMode: z.number().int().min(0).max(10).optional(),
	overwrite: z.boolean().optional(),
	clientToken: feishuSpecSchemas.clientToken.optional(),
});

export const FeishuExportWhiteboardSvgInputSchema = z.strictObject({
	whiteboardId: feishuSpecSchemas.pathId,
});
