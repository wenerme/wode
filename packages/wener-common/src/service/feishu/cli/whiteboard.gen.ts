// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { serviceCliString } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuCommand } from './command';
import { feishuArg, feishuFlag, feishuInteger, feishuOptions, feishuReadText, feishuRequired, feishuUserIdType } from './input';

export const feishuWhiteboardGeneratedCommands = {
	listWhiteboardNodes: feishuCommand('listWhiteboardNodes', {
		group: 'whiteboard node',
		name: 'list',
		argument: 'whiteboard-id',
		description: 'List all nodes in a whiteboard',
		examples: [
			{ command: 'woctl feishu whiteboard node list wb_123' },
		],
		options: [
			feishuOptions.userIdType,
		],
		input(context) {
			const whiteboardId = feishuArg(context.args, 0, 'Whiteboard ID');
			return { whiteboardId, userIdType: feishuUserIdType(context.options) };
		},
	}),
	createWhiteboardNodes: feishuCommand('createWhiteboardNodes', {
		group: 'whiteboard node',
		name: 'create',
		argument: 'whiteboard-id',
		description: 'Create raw nodes in a whiteboard (--overwrite clears existing content)',
		examples: [
			{ command: 'woctl feishu whiteboard node create wb_123 --nodes @nodes.json --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'nodes', description: 'Whiteboard nodes JSON array, @file or -' },
			{ name: 'overwrite', description: 'Delete existing whiteboard content before inserting', type: 'boolean' },
			{ name: 'idempotency-key', description: 'Client token for idempotent updates' },
		],
		async input(context) {
			const whiteboardId = feishuArg(context.args, 0, 'Whiteboard ID');
			const overwrite = feishuFlag(context.options, 'overwrite');
			const clientToken = serviceCliString(context.options, 'idempotency-key');
			const _raw_nodes = serviceCliString(context.options, 'nodes');
			if (_raw_nodes === undefined) throw new ServiceCliInputError('--nodes is required');
			const nodes = await feishuReadText(context, _raw_nodes, 'Feishu nodes', 262144);
			return { whiteboardId, overwrite, clientToken, nodes };
		},
	}),
	createWhiteboardDiagram: feishuCommand('createWhiteboardDiagram', {
		group: 'whiteboard node',
		name: 'create-diagram',
		argument: 'whiteboard-id',
		description: 'Import a PlantUML, Mermaid or SVG diagram into a whiteboard (--overwrite clears existing content)',
		examples: [
			{ command: 'woctl feishu whiteboard node create-diagram wb_123 --syntax mermaid --source @flow.mmd --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'syntax', description: 'Diagram syntax: plantuml, mermaid or svg' },
			{ name: 'source', description: 'Diagram source text, @file or -' },
			{ name: 'diagram-type', description: 'Diagram type code (0=auto)' },
			{ name: 'parse-mode', description: 'Parse mode (default 1)' },
			{ name: 'overwrite', description: 'Delete existing whiteboard content before inserting', type: 'boolean' },
			{ name: 'idempotency-key', description: 'Client token for idempotent updates' },
		],
		async input(context) {
			const whiteboardId = feishuArg(context.args, 0, 'Whiteboard ID');
			const format = feishuRequired(context.options, 'syntax');
			const diagramType = feishuInteger(context.options, 'diagram-type', 0, 10);
			const parseMode = feishuInteger(context.options, 'parse-mode', 0, 10);
			const overwrite = feishuFlag(context.options, 'overwrite');
			const clientToken = serviceCliString(context.options, 'idempotency-key');
			const _raw_source = serviceCliString(context.options, 'source');
			if (_raw_source === undefined) throw new ServiceCliInputError('--source is required');
			const source = await feishuReadText(context, _raw_source, 'Feishu source', 262144);
			return { whiteboardId, format, diagramType, parseMode, overwrite, clientToken, source };
		},
	}),
	exportWhiteboardSvg: feishuCommand('exportWhiteboardSvg', {
		group: 'whiteboard',
		name: 'export-svg',
		argument: 'whiteboard-id',
		description: 'Export a whiteboard as SVG',
		examples: [
			{ command: 'woctl feishu whiteboard export-svg wb_123' },
		],
		input(context) {
			const whiteboardId = feishuArg(context.args, 0, 'Whiteboard ID');
			return { whiteboardId };
		},
	}),
};

export const feishuWhiteboardCommands = [
	feishuWhiteboardGeneratedCommands.listWhiteboardNodes,
	feishuWhiteboardGeneratedCommands.createWhiteboardNodes,
	feishuWhiteboardGeneratedCommands.createWhiteboardDiagram,
	feishuWhiteboardGeneratedCommands.exportWhiteboardSvg,
];
