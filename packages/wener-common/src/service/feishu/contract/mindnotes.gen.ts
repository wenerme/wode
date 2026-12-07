// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { previewable } from '../schema/common';
import * as s from '../schema/mindnotes.gen';
import { both, feishu, read, write } from './meta';

export const FeishuMindnotesContract = {
	listMindnoteNodes: feishu
		.input(s.FeishuListMindnoteNodesInputSchema)
		.output(s.FeishuMindnoteNodesOutputSchema)
		.meta(read(both, 'List all nodes in a mindnote.', { catalog: 'mindnotes.nodes.list' })),
	createMindnoteNodes: feishu
		.input(s.FeishuCreateMindnoteNodesInputSchema)
		.output(previewable(s.FeishuMindnoteCreateNodesOutputSchema))
		.meta(write(both, 'Create nodes in a mindnote.', { catalog: 'mindnotes.nodes.create' })),
};
