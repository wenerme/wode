import { z } from 'zod';
import { cloudToken, dryRun, id, pageOf, pageSize, pageToken, previewable, rawPagination } from './common';

/**
 * Wiki spaces, members and nodes. A space is named by its numeric ID (`wiki spaces` lists them); a node by its token,
 * which is also the last segment of its `/wiki/<token>` link. Results keep Feishu's fields as returned.
 */
export const FeishuWikiSpaceIdSchema = z
	.string()
	.trim()
	.regex(/^\d{1,64}$/u, 'Wiki space ID must be numeric');
export const FeishuWikiObjectTypeSchema = z.enum([
	'wiki',
	'doc',
	'docx',
	'sheet',
	'bitable',
	'mindnote',
	'file',
	'slides',
]);

export const FeishuWikiSpaceSchema = z.looseObject({
	space_id: z.string().optional(),
	name: z.string().optional(),
	description: z.string().optional(),
	space_type: z.string().optional(),
	visibility: z.string().optional(),
});
export const FeishuWikiNodeSchema = z.looseObject({
	space_id: z.string().optional(),
	node_token: z.string().optional(),
	obj_token: z.string().optional(),
	obj_type: z.string().optional(),
	parent_node_token: z.string().optional(),
	node_type: z.string().optional(),
	title: z.string().optional(),
	has_child: z.boolean().optional(),
});

export const FeishuListWikiSpacesInputSchema = z.strictObject({ pageSize: pageSize(50), pageToken }).default({});
export const FeishuListWikiSpacesOutputSchema = pageOf(FeishuWikiSpaceSchema);

export const FeishuListWikiNodesInputSchema = z.strictObject({
	spaceId: FeishuWikiSpaceIdSchema,
	/** List the children of this node instead of the space's root. */
	parentNodeToken: cloudToken.optional(),
	pageSize: pageSize(50),
	pageToken,
});
export const FeishuListWikiNodesOutputSchema = pageOf(FeishuWikiNodeSchema);

export const FeishuGetWikiNodeInputSchema = z.strictObject({
	/** A node token, or with `objType` the token of the object a node holds (a docx mounted in a space). */
	token: cloudToken,
	objType: FeishuWikiObjectTypeSchema.optional(),
});
/** The node as returned, which always names the object it holds. */
export const FeishuGetWikiNodeOutputSchema = z.looseObject({
	node: FeishuWikiNodeSchema.extend({ obj_token: z.string(), obj_type: z.string() }),
});

/**
 * Asynchronous wiki task kinds `wiki/v2/tasks/{task_id}` answers for, as lark-cli `drive +task_result` queries them
 * (Feishu documents `move`).
 */
export const FeishuWikiTaskTypeSchema = z.enum(['move', 'move_wiki_to_docs', 'delete_space', 'delete_node']);
export const FeishuGetWikiTaskInputSchema = z.strictObject({
	taskId: cloudToken,
	taskType: FeishuWikiTaskTypeSchema.default('move'),
});
/** `task` as returned: `move_result[]` for a move, `move_wiki_to_docs_result` for a move to Drive. */
export const FeishuGetWikiTaskOutputSchema = z.looseObject({
	task: z.looseObject({ task_id: z.string().optional() }).optional(),
});

/** The signed-in user's personal library, which `getWikiSpace` resolves to its numeric ID (user identity only). */
export const FEISHU_WIKI_MY_LIBRARY = 'my_library';

export const FeishuGetWikiSpaceInputSchema = z.strictObject({
	/** A numeric space ID, or `my_library` for the signed-in user's personal library. */
	spaceId: z.union([FeishuWikiSpaceIdSchema, z.literal(FEISHU_WIKI_MY_LIBRARY)]),
});
export const FeishuWikiSpaceOutputSchema = z.looseObject({ space: FeishuWikiSpaceSchema });

const title = z.string().trim().min(1).max(800);
export const FeishuCreateWikiSpaceInputSchema = z.strictObject({
	name: title,
	description: z.string().max(4000).optional(),
	dryRun,
});
export const FeishuCreateWikiSpaceOutputSchema = previewable(FeishuWikiSpaceOutputSchema);

/** An asynchronous wiki deletion answers a `task_id` to check, or none when it is already done. */
const taskAnswer = z.looseObject({ task_id: z.string().optional() });
export const FeishuDeleteWikiSpaceInputSchema = z.strictObject({ spaceId: FeishuWikiSpaceIdSchema, dryRun });
export const FeishuDeleteWikiSpaceOutputSchema = previewable(taskAnswer);

/** How a space member is identified (`memberId` is read by it); `appid` names an app by its `cli_` app ID. */
export const FeishuWikiMemberTypeSchema = z.enum([
	'openid',
	'userid',
	'email',
	'unionid',
	'openchat',
	'opendepartmentid',
	'appid',
]);
export const FeishuWikiMemberRoleSchema = z.enum(['admin', 'member']);
export const FeishuWikiMemberSchema = z.looseObject({
	member_id: z.string().optional(),
	member_type: z.string().optional(),
	member_role: z.string().optional(),
});

export const FeishuListWikiMembersInputSchema = z.strictObject({
	spaceId: FeishuWikiSpaceIdSchema,
	pageSize: pageSize(50),
	pageToken,
});
export const FeishuListWikiMembersOutputSchema = z.looseObject({
	members: z.array(FeishuWikiMemberSchema),
	hasMore: z.boolean(),
	pageToken,
	...rawPagination,
});

const member = {
	spaceId: FeishuWikiSpaceIdSchema,
	memberType: FeishuWikiMemberTypeSchema,
	memberId: id,
	memberRole: FeishuWikiMemberRoleSchema,
};
export const FeishuAddWikiMemberInputSchema = z.strictObject({
	...member,
	/** Notify the new member; Feishu's default when omitted. */
	needNotification: z.boolean().optional(),
	dryRun,
});
export const FeishuRemoveWikiMemberInputSchema = z.strictObject({ ...member, dryRun });
export const FeishuWikiMemberOutputSchema = previewable(z.looseObject({ member: FeishuWikiMemberSchema.optional() }));

/** What a new node holds; `file` only behind a shortcut. Old-style `doc` can no longer be created. */
export const FeishuWikiNodeObjTypeSchema = z.enum(['docx', 'sheet', 'mindnote', 'bitable', 'file', 'slides']);
export const FeishuWikiNodeOutputSchema = previewable(z.looseObject({ node: FeishuWikiNodeSchema }));

export const FeishuCreateWikiNodeInputSchema = z
	.strictObject({
		spaceId: FeishuWikiSpaceIdSchema,
		/** Create under this node instead of at the space root. */
		parentNodeToken: cloudToken.optional(),
		/** What the node holds (default docx). */
		objType: FeishuWikiNodeObjTypeSchema.optional(),
		/** `origin` (default) or `shortcut`. */
		nodeType: z.enum(['origin', 'shortcut']).optional(),
		/** The node a shortcut points at; required for a shortcut, refused otherwise. */
		originNodeToken: cloudToken.optional(),
		title: title.optional(),
		dryRun,
	})
	.superRefine((value, context) => {
		const shortcut = value.nodeType === 'shortcut';
		if (shortcut !== (value.originNodeToken !== undefined))
			context.addIssue({
				code: 'custom',
				path: ['originNodeToken'],
				message: 'A shortcut needs originNodeToken, and only a shortcut takes it',
			});
		if (!shortcut && value.objType === 'file')
			context.addIssue({ code: 'custom', path: ['objType'], message: 'A file node can only be a shortcut' });
	});

/** Where a node goes: a space root (`targetSpaceId`), under a node (`targetParentToken`), or both for another space. */
const target = {
	targetSpaceId: FeishuWikiSpaceIdSchema.optional(),
	targetParentToken: cloudToken.optional(),
};
const hasTarget = (value: { targetSpaceId?: string; targetParentToken?: string }) =>
	value.targetSpaceId !== undefined || value.targetParentToken !== undefined;
const targetMessage = { message: 'Name a target: targetSpaceId, targetParentToken or both', path: ['targetSpaceId'] };

export const FeishuCopyWikiNodeInputSchema = z
	.strictObject({
		spaceId: FeishuWikiSpaceIdSchema,
		nodeToken: cloudToken,
		...target,
		/** The copy's title; the original title when omitted. */
		title: title.optional(),
		dryRun,
	})
	// As lark-cli `+node-copy`: one target, never both, so the request is never ambiguous.
	.refine((value) => (value.targetSpaceId === undefined) !== (value.targetParentToken === undefined), {
		message: 'Name one target: targetSpaceId (a space root) or targetParentToken (under a node)',
		path: ['targetSpaceId'],
	});

export const FeishuMoveWikiNodeInputSchema = z
	.strictObject({ spaceId: FeishuWikiSpaceIdSchema, nodeToken: cloudToken, ...target, dryRun })
	.refine(hasTarget, targetMessage);

export const FeishuRenameWikiNodeInputSchema = z.strictObject({
	spaceId: FeishuWikiSpaceIdSchema,
	nodeToken: cloudToken,
	title,
	dryRun,
});
export const FeishuRenameWikiNodeOutputSchema = previewable(z.looseObject({}));

export const FeishuDeleteWikiNodeInputSchema = z.strictObject({
	spaceId: FeishuWikiSpaceIdSchema,
	/** The node token (`objType` `wiki`, the default), or the token of the document the node holds (its type). */
	token: cloudToken,
	objType: FeishuWikiObjectTypeSchema.optional(),
	/** Delete the children too (Feishu's and lark-cli's default); false lifts them to the parent instead. */
	includeChildren: z.boolean().default(true),
	dryRun,
});
export const FeishuDeleteWikiNodeOutputSchema = previewable(taskAnswer);

/** The Drive document types a space can take in. */
export const FeishuWikiDocTypeSchema = z.enum(['docx', 'doc', 'sheet', 'bitable', 'mindnote', 'file', 'slides']);
export const FeishuMoveDocsToWikiInputSchema = z.strictObject({
	spaceId: FeishuWikiSpaceIdSchema,
	objType: FeishuWikiDocTypeSchema,
	objToken: cloudToken,
	/** Mount under this node instead of at the space root. */
	parentWikiToken: cloudToken.optional(),
	/** Without permission to move it now, ask its owner; it moves once approved. */
	apply: z.boolean().optional(),
	dryRun,
});
export const FeishuMoveDocsToWikiOutputSchema = previewable(
	z.looseObject({ wiki_token: z.string().optional(), task_id: z.string().optional(), applied: z.boolean().optional() }),
);

export const FeishuMoveWikiNodeToDriveInputSchema = z.strictObject({
	nodeToken: cloudToken,
	/** The Drive folder; the caller's root when omitted. */
	folderToken: cloudToken.optional(),
	dryRun,
});
export const FeishuMoveWikiNodeToDriveOutputSchema = previewable(taskAnswer);
