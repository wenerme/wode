// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { feishuSpecTransforms } from '../spec-runtime';
import type { FeishuHandlers } from './types';

export const feishuMindnotesHandlers: FeishuHandlers<'listMindnoteNodes' | 'createMindnoteNodes'> = {
	listMindnoteNodes: (client, input, { call }) => client.mindnotes.listMindnoteNodes({ mindnoteId: input.mindnoteId, userIdType: input.userIdType }, call),
	createMindnoteNodes(client, input, { call }) {
		const body = {
			...(input.nodes === undefined ? {} : { nodes: feishuSpecTransforms.parseJson(input.nodes) }),
			...(input.clientToken === undefined ? {} : { client_token: input.clientToken }),
		};
		return client.mindnotes.createMindnoteNodes({ mindnoteId: input.mindnoteId, userIdType: input.userIdType, body }, call);
	},
};
