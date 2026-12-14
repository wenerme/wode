// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { feishuSpecTransforms } from '../spec-runtime';
import type { FeishuHandlers } from './types';

export const feishuWhiteboardHandlers: FeishuHandlers<'listWhiteboardNodes' | 'createWhiteboardNodes' | 'createWhiteboardDiagram' | 'exportWhiteboardSvg'> = {
	listWhiteboardNodes: (client, input, { call }) => client.whiteboard.listWhiteboardNodes({ whiteboardId: input.whiteboardId, userIdType: input.userIdType }, call),
	createWhiteboardNodes(client, input, { call }) {
		const body = {
			...(input.nodes === undefined ? {} : { nodes: feishuSpecTransforms.parseJson(input.nodes) }),
			...(input.overwrite === undefined ? {} : { overwrite: input.overwrite }),
		};
		return client.whiteboard.createWhiteboardNodes({ whiteboardId: input.whiteboardId, clientToken: input.clientToken, body }, call);
	},
	createWhiteboardDiagram(client, input, { call }) {
		const body = {
			...(input.source === undefined ? {} : { plant_uml_code: input.source }),
			...(input.format === undefined ? {} : { syntax_type: feishuSpecTransforms.whiteboardSyntaxType(input.format) }),
			diagram_type: input.diagramType ?? 0,
			parse_mode: input.parseMode ?? 1,
			...(input.overwrite === undefined ? {} : { overwrite: input.overwrite }),
		};
		return client.whiteboard.createWhiteboardDiagram({ whiteboardId: input.whiteboardId, clientToken: input.clientToken, body }, call);
	},
	exportWhiteboardSvg(client, input, { call }) {
		const body = {
			export_type: 'svg',
		};
		return client.whiteboard.exportWhiteboardSvg({ whiteboardId: input.whiteboardId, body }, call);
	},
};
