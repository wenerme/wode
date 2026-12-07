// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { previewable } from '../schema/common';
import * as s from '../schema/whiteboard.gen';
import { both, feishu, highRisk, read } from './meta';

export const FeishuWhiteboardContract = {
	listWhiteboardNodes: feishu
		.input(s.FeishuListWhiteboardNodesInputSchema)
		.output(s.FeishuWhiteboardNodesOutputSchema)
		.meta(read(both, 'List all nodes in a whiteboard.')),
	createWhiteboardNodes: feishu
		.input(s.FeishuCreateWhiteboardNodesInputSchema)
		.output(previewable(s.FeishuWhiteboardCreateNodesOutputSchema))
		.meta(highRisk(both, 'Create raw nodes in a whiteboard; --overwrite clears all existing whiteboard content in place.')),
	createWhiteboardDiagram: feishu
		.input(s.FeishuCreateWhiteboardDiagramInputSchema)
		.output(previewable(s.FeishuWhiteboardCreateDiagramOutputSchema))
		.meta(highRisk(both, 'Import a PlantUML, Mermaid or SVG diagram into a whiteboard; --overwrite clears all existing whiteboard content in place.')),
	exportWhiteboardSvg: feishu
		.input(s.FeishuExportWhiteboardSvgInputSchema)
		.output(s.FeishuWhiteboardExportSvgOutputSchema)
		.meta(read(both, 'Export a whiteboard as SVG via the JSON export API.')),
};
