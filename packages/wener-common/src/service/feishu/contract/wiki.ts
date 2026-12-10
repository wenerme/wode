import * as s from '../schema';
import { both, feishu, highRisk, read, write } from './meta';

const user = ['user'] as const;

/**
 * Wiki spaces, members and nodes, after lark-cli `shortcuts/wiki`. Catalogued operations follow their catalog entry
 * (the member and space writes are high-risk there, stricter than the shortcuts' write); copying is high-risk as lark-cli
 * `+node-copy` declares it although the catalog says write (`StricterThanCatalog`). The rest follow the shortcuts
 * (`+move`, `+move-to-drive`, `+node-delete`, `+delete-space`, `drive +task_result`) or, for renaming, which no shortcut
 * covers, lark-openapi-mcp `wiki.v2.spaceNode.updateTitle` (tenant and user).
 */
export const FeishuWikiContract = {
	listWikiSpaces: feishu
		.input(s.FeishuListWikiSpacesInputSchema)
		.output(s.FeishuListWikiSpacesOutputSchema)
		.meta(
			read(both, 'List the wiki spaces the caller can see, paginated with pageToken.', {
				catalog: 'wiki.spaces.list',
			}),
		),
	getWikiSpace: feishu
		.input(s.FeishuGetWikiSpaceInputSchema)
		.output(s.FeishuWikiSpaceOutputSchema)
		.meta(
			read(both, "Get a wiki space by ID; my_library resolves the signed-in user's personal library (user only).", {
				catalog: 'wiki.spaces.get',
			}),
		),
	createWikiSpace: feishu
		.input(s.FeishuCreateWikiSpaceInputSchema)
		.output(s.FeishuCreateWikiSpaceOutputSchema)
		.meta(
			highRisk(user, 'Create a wiki space as the signed-in user; a high-risk write.', {
				catalog: 'wiki.spaces.create',
			}),
		),
	// Not in the catalog; lark-cli `wiki +delete-space` is a high-risk write for user and bot.
	deleteWikiSpace: feishu
		.input(s.FeishuDeleteWikiSpaceInputSchema)
		.output(s.FeishuDeleteWikiSpaceOutputSchema)
		.meta(
			highRisk(
				both,
				'Delete a wiki space; a high-risk write. A task_id in the answer is the delete_space task to check (getWikiTask).',
			),
		),
	listWikiMembers: feishu
		.input(s.FeishuListWikiMembersInputSchema)
		.output(s.FeishuListWikiMembersOutputSchema)
		.meta(
			read(both, 'List the members and admins of a wiki space, paginated with pageToken.', {
				catalog: 'wiki.members.list',
			}),
		),
	addWikiMember: feishu
		.input(s.FeishuAddWikiMemberInputSchema)
		.output(s.FeishuWikiMemberOutputSchema)
		.meta(
			highRisk(both, 'Add a member or admin to a wiki space; a high-risk write.', {
				catalog: 'wiki.members.create',
				previewFields: { values: ['member_type', 'member_role'] },
			}),
		),
	removeWikiMember: feishu
		.input(s.FeishuRemoveWikiMemberInputSchema)
		.output(s.FeishuWikiMemberOutputSchema)
		.meta(
			highRisk(
				both,
				'Remove a member or admin (the type and role of the grant) from a wiki space; a high-risk write.',
				{
					catalog: 'wiki.members.delete',
					previewFields: { values: ['member_type', 'member_role'] },
				},
			),
		),
	listWikiNodes: feishu
		.input(s.FeishuListWikiNodesInputSchema)
		.output(s.FeishuListWikiNodesOutputSchema)
		.meta(
			read(both, 'List the child nodes of a wiki space root or of a parent node, paginated with pageToken.', {
				catalog: 'wiki.nodes.list',
			}),
		),
	getWikiNode: feishu
		.input(s.FeishuGetWikiNodeInputSchema)
		.output(s.FeishuGetWikiNodeOutputSchema)
		.meta(
			read(
				both,
				'Look up a wiki node by its token, or by the token of the object it holds with objType; returns the node with obj_type and obj_token.',
				{ catalog: 'wiki.spaces.get_node' },
			),
		),
	createWikiNode: feishu
		.input(s.FeishuCreateWikiNodeInputSchema)
		.output(s.FeishuWikiNodeOutputSchema)
		.meta(
			write(both, 'Create a wiki node (a new document, or a shortcut to a node) at a space root or under a node.', {
				catalog: 'wiki.nodes.create',
				previewFields: { values: ['obj_type', 'node_type'] },
			}),
		),
	copyWikiNode: feishu
		.input(s.FeishuCopyWikiNodeInputSchema)
		.output(s.FeishuWikiNodeOutputSchema)
		.meta(
			highRisk(
				both,
				'Copy one wiki node (not its children) to a space root or under a node; a high-risk write, as lark-cli +node-copy.',
				{ catalog: 'wiki.nodes.copy' },
			),
		),
	// Not in the catalog; lark-cli `wiki +move` is a write for user and bot.
	moveWikiNode: feishu
		.input(s.FeishuMoveWikiNodeInputSchema)
		.output(s.FeishuWikiNodeOutputSchema)
		.meta(write(both, 'Move a wiki node with its children under a node or to a space root, across spaces too.')),
	// Not in the catalog nor the shortcuts; lark-openapi-mcp `wiki.v2.spaceNode.updateTitle` takes tenant and user tokens.
	renameWikiNode: feishu
		.input(s.FeishuRenameWikiNodeInputSchema)
		.output(s.FeishuRenameWikiNodeOutputSchema)
		.meta(write(both, 'Rename a wiki node (Feishu documents doc and docx nodes and shortcuts).')),
	// Not in the catalog; lark-cli `wiki +node-delete` is a high-risk write for user and bot.
	deleteWikiNode: feishu
		.input(s.FeishuDeleteWikiNodeInputSchema)
		.output(s.FeishuDeleteWikiNodeOutputSchema)
		.meta(
			highRisk(
				both,
				'Delete a wiki node by node token or by the token of its document, with its children unless includeChildren is false; a high-risk write. A task_id in the answer is the delete_node task to check.',
				{ previewFields: { values: ['obj_type'] } },
			),
		),
	// Not in the catalog; lark-cli `wiki +move` (docs to wiki) is a write for user and bot.
	moveDocsToWiki: feishu
		.input(s.FeishuMoveDocsToWikiInputSchema)
		.output(s.FeishuMoveDocsToWikiOutputSchema)
		.meta(
			write(
				both,
				'Move a Drive document into a wiki space; answers wiki_token when done, applied when sent for approval, or the task_id of the move task.',
				{ previewFields: { values: ['obj_type'] } },
			),
		),
	// Not in the catalog; lark-cli `wiki +move-to-drive` is a write for user and bot.
	moveWikiNodeToDrive: feishu
		.input(s.FeishuMoveWikiNodeToDriveInputSchema)
		.output(s.FeishuMoveWikiNodeToDriveOutputSchema)
		.meta(
			write(
				both,
				"Move a wiki node out of its space into a Drive folder (the caller's root when omitted); answers the task_id of the move_wiki_to_docs task.",
			),
		),
	// Not in the catalog; lark-cli `drive +task_result` reads it (wiki scenarios) with AuthTypes user and bot.
	getWikiTask: feishu
		.input(s.FeishuGetWikiTaskInputSchema)
		.output(s.FeishuGetWikiTaskOutputSchema)
		.meta(
			read(both, 'Check an asynchronous wiki task (move, move_wiki_to_docs, delete_space or delete_node) by task ID.'),
		),
};
