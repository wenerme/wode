import type { FeishuWikiContract } from '../contract/wiki';
import { FEISHU_WIKI_MY_LIBRARY } from '../schema/wiki';
import type { FeishuHandlers, FeishuInputChecks } from './types';

export const feishuWikiHandlers: FeishuHandlers<keyof typeof FeishuWikiContract> = {
	listWikiSpaces: (client, input, { call }) => client.wiki.listSpaces(input, call),
	getWikiSpace: (client, input, { call }) => client.wiki.getSpace(input, call),
	createWikiSpace: (client, input, { call }) => client.wiki.createSpace(input, call),
	deleteWikiSpace: (client, input, { call }) => client.wiki.deleteSpace(input, call),
	listWikiMembers: (client, input, { call }) => client.wiki.listMembers(input, call),
	addWikiMember: (client, input, { call }) => client.wiki.addMember(input, call),
	removeWikiMember: (client, input, { call }) => client.wiki.removeMember(input, call),
	listWikiNodes: (client, input, { call }) => client.wiki.listNodes(input, call),
	getWikiNode: (client, input, { call }) => client.wiki.getNode(input, call),
	createWikiNode: (client, { objType, nodeType, ...input }, { call }) =>
		client.wiki.createNode({ ...input, objType: objType ?? 'docx', nodeType: nodeType ?? 'origin' }, call),
	copyWikiNode: (client, input, { call }) => client.wiki.copyNode(input, call),
	moveWikiNode: (client, input, { call }) => client.wiki.moveNode(input, call),
	renameWikiNode: (client, input, { call }) => client.wiki.updateNodeTitle(input, call),
	deleteWikiNode: (client, input, { call }) =>
		client.wiki.deleteNode({ ...input, objType: input.objType ?? 'wiki' }, call),
	moveDocsToWiki: (client, input, { call }) => client.wiki.moveDocsToWiki(input, call),
	moveWikiNodeToDrive: (client, input, { call }) => client.wiki.moveNodeToDrive(input, call),
	getWikiTask: (client, input, { call }) => client.wiki.getTask(input, call),
};

/**
 * `my_library` is a per-user alias that a tenant token cannot resolve, and a department is added to a space as a user
 * only (lark-cli `wiki +member-add`): both are refused before credentials.
 */
export const feishuWikiInputChecks: FeishuInputChecks = {
	getWikiSpace: (input, { identity }) =>
		identity === 'tenant' && input.spaceId === FEISHU_WIKI_MY_LIBRARY
			? 'my_library is the personal library of the signed-in user; use the user identity or a numeric space ID'
			: undefined,
	addWikiMember: (input, { identity }) =>
		identity === 'tenant' && input.memberType === 'opendepartmentid'
			? 'A department can be added to a wiki space only with the user identity'
			: undefined,
};
