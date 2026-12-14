import { FeishuApiBase } from './core';
import { invalidResponse } from './errors';
import { feishuRoute } from './path';
import { recordPage, withRecord } from './response';
import { type FeishuCallOptions, type FeishuPage, type FeishuRecord, isRecord } from './types';
import { requireFeishuValue } from './values';

/** Wiki node types `get_node` accepts in `obj_type`; `wiki` (the default) looks the token up as a node. */
export type FeishuWikiObjectType = 'wiki' | 'doc' | 'docx' | 'sheet' | 'bitable' | 'mindnote' | 'file' | 'slides';
/** Who a space member is (`member_id` is read by it), as lark-cli `wiki +member-add|remove` take it. */
export type FeishuWikiMemberType =
	| 'openid'
	| 'userid'
	| 'email'
	| 'unionid'
	| 'openchat'
	| 'opendepartmentid'
	| 'appid';
export type FeishuWikiMemberRole = 'admin' | 'member';

/** `{ key: value }` without the keys whose value is undefined, so an omitted field is never sent. */
const defined = (record: Record<string, unknown>) =>
	Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));

/** Wiki spaces and nodes (`client.wiki`). */
export class FeishuWikiApi extends FeishuApiBase {
	#json(
		method: string,
		template: string,
		params: Record<string, string>,
		json?: Record<string, unknown>,
		options: FeishuCallOptions = {},
		query?: Record<string, string | number | boolean | undefined>,
	) {
		return this.transport.json(
			{
				method,
				...feishuRoute(template, params),
				...(query ? { query } : {}),
				...(json === undefined ? {} : { json: defined(json) }),
			},
			options,
		);
	}
	/**
	 * `GET wiki/v2/spaces`: one page of the knowledge spaces the caller can see (`items`, `has_more`, `page_token`).
	 * The personal library (`my_library`) is never listed here.
	 */
	async listSpaces(
		params: { pageSize?: number; pageToken?: string } = {},
		options: FeishuCallOptions = {},
	): Promise<FeishuPage> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('wiki/v2/spaces'),
				query: { page_size: params.pageSize, page_token: params.pageToken },
			},
			options,
		);
		return recordPage(data, 'items');
	}

	/**
	 * `GET wiki/v2/spaces/{space_id}/nodes`: one page of the child nodes of a space's root, or of `parentNodeToken`
	 * (`items`, `has_more`, `page_token`).
	 */
	async listNodes(
		params: { spaceId: string; parentNodeToken?: string; pageSize?: number; pageToken?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuPage> {
		if (params.parentNodeToken !== undefined) requireFeishuValue('parent_node_token', params.parentNodeToken);
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('wiki/v2/spaces/{space_id}/nodes', { space_id: params.spaceId }),
				query: {
					parent_node_token: params.parentNodeToken,
					page_size: params.pageSize,
					page_token: params.pageToken,
				},
			},
			options,
		);
		return recordPage(data, 'items');
	}

	/**
	 * `GET wiki/v2/spaces/get_node?token=…`: the node behind a wiki token, with the object it holds
	 * (`obj_token`, `obj_type`). The node must name both; anything else is an invalid response.
	 */
	async getNode(
		params: { token: string; objType?: FeishuWikiObjectType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { node: FeishuRecord & { obj_token: string; obj_type: string } }> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('wiki/v2/spaces/get_node'),
				query: { token: params.token, obj_type: params.objType },
			},
			options,
		);
		const node = withRecord(data, 'node').node;
		if (!isRecord(node) || typeof node.obj_token !== 'string' || typeof node.obj_type !== 'string')
			throw invalidResponse();
		return data as FeishuRecord & { node: FeishuRecord & { obj_token: string; obj_type: string } };
	}

	/**
	 * `GET wiki/v2/tasks/{task_id}?task_type=…`: an asynchronous wiki task (`task`), as lark-cli `drive +task_result`
	 * queries it: `move` (`move_result[]`), `move_wiki_to_docs`, `delete_space` or `delete_node`.
	 */
	async getTask(params: { taskId: string; taskType: string }, options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		requireFeishuValue('task_type', params.taskType);
		return this.transport.json(
			{
				method: 'GET',
				...feishuRoute('wiki/v2/tasks/{task_id}', { task_id: params.taskId }),
				query: { task_type: params.taskType },
			},
			options,
		);
	}

	/**
	 * `GET wiki/v2/spaces/{space_id}`: one space (`space`). `my_library` names the signed-in user's personal library and
	 * answers with its real numeric ID (user tokens only).
	 */
	async getSpace(params: { spaceId: string }, options: FeishuCallOptions = {}) {
		return withRecord(
			await this.#json('GET', 'wiki/v2/spaces/{space_id}', { space_id: params.spaceId }, undefined, options),
			'space',
		);
	}

	/** `POST wiki/v2/spaces`: create a knowledge space (`space`); user tokens only. */
	async createSpace(params: { name: string; description?: string }, options: FeishuCallOptions = {}) {
		requireFeishuValue('name', params.name);
		const data = await this.#json(
			'POST',
			'wiki/v2/spaces',
			{},
			{ name: params.name, description: params.description },
			options,
		);
		return withRecord(data, 'space');
	}

	/**
	 * `DELETE wiki/v2/spaces/{space_id}`: delete a space. An empty or absent `task_id` means it is done; otherwise check
	 * the `delete_space` task.
	 */
	async deleteSpace(params: { spaceId: string }, options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		return this.#json('DELETE', 'wiki/v2/spaces/{space_id}', { space_id: params.spaceId }, undefined, options);
	}

	/** `GET wiki/v2/spaces/{space_id}/members`: one page of the space's members and admins (`members`). */
	async listMembers(
		params: { spaceId: string; pageSize?: number; pageToken?: string },
		options: FeishuCallOptions = {},
	) {
		const data = await this.#json(
			'GET',
			'wiki/v2/spaces/{space_id}/members',
			{ space_id: params.spaceId },
			undefined,
			options,
			{ page_size: params.pageSize, page_token: params.pageToken },
		);
		return recordPage(data, 'members');
	}

	/**
	 * `POST wiki/v2/spaces/{space_id}/members`: add a member or admin (`member`). `needNotification` is sent only when
	 * given.
	 */
	async addMember(
		params: {
			spaceId: string;
			memberType: FeishuWikiMemberType;
			memberId: string;
			memberRole: FeishuWikiMemberRole;
			needNotification?: boolean;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.#json(
			'POST',
			'wiki/v2/spaces/{space_id}/members',
			{ space_id: params.spaceId },
			{ member_type: params.memberType, member_id: params.memberId, member_role: params.memberRole },
			options,
			{ need_notification: params.needNotification },
		);
	}

	/**
	 * `DELETE wiki/v2/spaces/{space_id}/members/{member_id}`: remove a member or admin; the body names the type and the
	 * role being revoked, which must match the grant.
	 */
	async removeMember(
		params: { spaceId: string; memberType: FeishuWikiMemberType; memberId: string; memberRole: FeishuWikiMemberRole },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.#json(
			'DELETE',
			'wiki/v2/spaces/{space_id}/members/{member_id}',
			{ space_id: params.spaceId, member_id: params.memberId },
			{ member_type: params.memberType, member_role: params.memberRole },
			options,
		);
	}

	/**
	 * `POST wiki/v2/spaces/{space_id}/nodes`: create a node (`node`) at the space root or under `parentNodeToken`; a
	 * shortcut names its `originNodeToken`.
	 */
	async createNode(
		params: {
			spaceId: string;
			objType: string;
			nodeType: 'origin' | 'shortcut';
			parentNodeToken?: string;
			originNodeToken?: string;
			title?: string;
		},
		options: FeishuCallOptions = {},
	) {
		const data = await this.#json(
			'POST',
			'wiki/v2/spaces/{space_id}/nodes',
			{ space_id: params.spaceId },
			{
				obj_type: params.objType,
				node_type: params.nodeType,
				parent_node_token: params.parentNodeToken,
				origin_node_token: params.originNodeToken,
				title: params.title,
			},
			options,
		);
		return withRecord(data, 'node');
	}

	/**
	 * `POST wiki/v2/spaces/{space_id}/nodes/{node_token}/copy`: copy one node (not its children) to a space root or under
	 * a parent (`node`); `title` renames the copy, else it keeps the title.
	 */
	async copyNode(
		params: { spaceId: string; nodeToken: string; targetSpaceId?: string; targetParentToken?: string; title?: string },
		options: FeishuCallOptions = {},
	) {
		const data = await this.#json(
			'POST',
			'wiki/v2/spaces/{space_id}/nodes/{node_token}/copy',
			{ space_id: params.spaceId, node_token: params.nodeToken },
			{ target_space_id: params.targetSpaceId, target_parent_token: params.targetParentToken, title: params.title },
			options,
		);
		return withRecord(data, 'node');
	}

	/**
	 * `POST wiki/v2/spaces/{space_id}/nodes/{node_token}/move`: move a node with its children under a parent or to a
	 * space root, across spaces too (`node`).
	 */
	async moveNode(
		params: { spaceId: string; nodeToken: string; targetSpaceId?: string; targetParentToken?: string },
		options: FeishuCallOptions = {},
	) {
		const data = await this.#json(
			'POST',
			'wiki/v2/spaces/{space_id}/nodes/{node_token}/move',
			{ space_id: params.spaceId, node_token: params.nodeToken },
			{ target_parent_token: params.targetParentToken, target_space_id: params.targetSpaceId },
			options,
		);
		return withRecord(data, 'node');
	}

	/**
	 * `POST wiki/v2/spaces/{space_id}/nodes/{node_token}/update_title`: rename a node. Feishu documents it for doc and
	 * docx nodes and shortcuts.
	 */
	async updateNodeTitle(
		params: { spaceId: string; nodeToken: string; title: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		requireFeishuValue('title', params.title);
		return this.#json(
			'POST',
			'wiki/v2/spaces/{space_id}/nodes/{node_token}/update_title',
			{ space_id: params.spaceId, node_token: params.nodeToken },
			{ title: params.title },
			options,
		);
	}

	/**
	 * `DELETE wiki/v2/spaces/{space_id}/nodes/{token}`: delete a node, by its node token (`objType` `wiki`) or by the
	 * token of the document it holds. `includeChildren` false lifts the children to the parent instead of deleting them.
	 * An empty or absent `task_id` means it is done; otherwise check the `delete_node` task.
	 */
	async deleteNode(
		params: { spaceId: string; token: string; objType: FeishuWikiObjectType; includeChildren: boolean },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.#json(
			'DELETE',
			'wiki/v2/spaces/{space_id}/nodes/{node_token}',
			{ space_id: params.spaceId, node_token: params.token },
			{ obj_type: params.objType, include_children: params.includeChildren },
			options,
		);
	}

	/**
	 * `POST wiki/v2/spaces/{space_id}/nodes/move_docs_to_wiki`: move a Drive document into a space, at its root or under
	 * `parentWikiToken`. It answers `wiki_token` when done, `applied` when a move request went for approval, or a
	 * `task_id` for the `move` task.
	 */
	async moveDocsToWiki(
		params: { spaceId: string; objType: string; objToken: string; parentWikiToken?: string; apply?: boolean },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.#json(
			'POST',
			'wiki/v2/spaces/{space_id}/nodes/move_docs_to_wiki',
			{ space_id: params.spaceId },
			{
				obj_type: params.objType,
				obj_token: params.objToken,
				parent_wiki_token: params.parentWikiToken,
				apply: params.apply,
			},
			options,
		);
	}

	/**
	 * `POST wiki/v2/nodes/{node_token}/move_wiki_to_docs`: move a node out of its space into a Drive folder (the caller's
	 * root when omitted); it answers the `task_id` of the `move_wiki_to_docs` task.
	 */
	async moveNodeToDrive(
		params: { nodeToken: string; folderToken?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.#json(
			'POST',
			'wiki/v2/nodes/{node_token}/move_wiki_to_docs',
			{ node_token: params.nodeToken },
			{ folder_token: params.folderToken },
			options,
		);
	}
}
