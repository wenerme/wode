// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { serviceCliString } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuCommand } from './command';
import { feishuArg, feishuOptions, feishuReadText, feishuUserIdType } from './input';

export const feishuMindnotesGeneratedCommands = {
	listMindnoteNodes: feishuCommand('listMindnoteNodes', {
		group: 'mindnotes node',
		name: 'list',
		argument: 'mindnote-id',
		description: 'List nodes in a mindnote',
		examples: [
			{ command: 'woctl feishu mindnotes node list mn_123' },
		],
		options: [
			feishuOptions.userIdType,
		],
		input(context) {
			const mindnoteId = feishuArg(context.args, 0, 'Mindnote ID');
			return { mindnoteId, userIdType: feishuUserIdType(context.options) };
		},
	}),
	createMindnoteNodes: feishuCommand('createMindnoteNodes', {
		group: 'mindnotes node',
		name: 'create',
		argument: 'mindnote-id',
		description: 'Create nodes in a mindnote',
		examples: [
			{ command: 'woctl feishu mindnotes node create mn_123 --nodes @nodes.json --yes' },
		],
		options: [
			{ name: 'nodes', description: 'Mindnote nodes JSON array, @file or -' },
			{ name: 'idempotency-key', description: 'Client token for idempotent creation' },
			feishuOptions.userIdType,
		],
		async input(context) {
			const mindnoteId = feishuArg(context.args, 0, 'Mindnote ID');
			const clientToken = serviceCliString(context.options, 'idempotency-key');
			const _raw_nodes = serviceCliString(context.options, 'nodes');
			if (_raw_nodes === undefined) throw new ServiceCliInputError('--nodes is required');
			const nodes = await feishuReadText(context, _raw_nodes, 'Feishu nodes', 262144);
			return { mindnoteId, clientToken, nodes, userIdType: feishuUserIdType(context.options) };
		},
	}),
};

export const feishuMindnotesCommands = [
	feishuMindnotesGeneratedCommands.listMindnoteNodes,
	feishuMindnotesGeneratedCommands.createMindnoteNodes,
];
