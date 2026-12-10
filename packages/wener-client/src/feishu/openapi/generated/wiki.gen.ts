// Generated from larksuite/cli internal/registry/catalog @ b2b43630c560b00b5634e5614826801a94e1ae40 (MIT License, Copyright (c) 2026 Lark Technologies Pte. Ltd.). Do not edit.
// Regenerate: FEISHU_OPENAPI_CATALOG=<internal/registry/catalog> FEISHU_OPENAPI_COMMIT=<sha> node --import tsx packages/wener-client/scripts/generate-feishu-openapi.ts
import { z } from 'zod';
import type { FeishuApiSchemas } from '../types';

export const FeishuApiWiki = {
	'wiki.members.create': {
		pathParams: z.strictObject({
			space_id: z.union([z.string(), z.number().transform(String)]).describe('Wiki space ID'),
		}),
		query: z.looseObject({
			need_notification: z.union([z.boolean(), z.stringbool()]).describe('Whether to notify the other party after adding permissions').optional(),
		}),
		body: z.looseObject({
			member_id: z.string().describe('成员或管理员的 ID，值的类型由 member_type 参数决定'),
			member_perm: z.string().describe('知识库协作组权限').optional(),
			member_role: z.string().describe('成员的角色类型'),
			member_type: z.string().describe('要添加的成员或管理员的身份类型'),
		}),
		response: z.looseObject({
			member: z.looseObject({
				member_id: z.string().describe('成员或管理员的 ID，值的类型由 member_type 参数决定').optional(),
				member_perm: z.string().describe('知识库协作组权限').optional(),
				member_role: z.string().describe('成员的角色类型').optional(),
				member_type: z.string().describe('要添加的成员或管理员的身份类型').optional(),
				type: z.string().describe('知识库协作者类型（未来支持）').optional(),
			}).describe('Wiki Space Members').optional(),
		}),
	},
	'wiki.members.delete': {
		pathParams: z.strictObject({
			member_id: z.union([z.string(), z.number().transform(String)]).describe('Member id, which should match the member type below'),
			space_id: z.union([z.string(), z.number().transform(String)]).describe('Wiki space id'),
		}),
		body: z.looseObject({
			member_perm: z.string().describe('知识库协作组权限').optional(),
			member_role: z.string().describe('角色:'),
			member_type: z.string().describe('“openchat” - 群id'),
			type: z.enum(['user', 'chat', 'department']).describe('知识库协作者类型（暂不支持）').optional(),
		}),
		response: z.looseObject({
			member: z.looseObject({
				member_id: z.string().describe('用户id，值的类型由上面的 member_type 参数决定').optional(),
				member_perm: z.string().describe('知识库协作组权限').optional(),
				member_role: z.string().describe('角色:').optional(),
				member_type: z.string().describe('“openchat” - 群id').optional(),
				type: z.string().describe('知识库协作者类型（暂不支持）').optional(),
			}).describe('Member Information').optional(),
		}),
	},
	'wiki.members.list': {
		pathParams: z.strictObject({
			space_id: z.union([z.string(), z.number().transform(String)]).describe('Wiki Workspace ID'),
		}),
		query: z.looseObject({
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('paging size').optional(),
			page_token: z.string().describe('分页标记，第一次请求不填，表示从头开始遍历').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('是否有下一页').optional(),
			members: z.array(z.looseObject({
				member_id: z.string().describe('知识库协作者 ID').optional(),
				member_perm: z.string().describe('知识库协作组权限').optional(),
				member_role: z.string().describe('知识库协作者角色').optional(),
				member_type: z.string().describe('知识库协作者 ID 类型').optional(),
				type: z.string().describe('知识库协作者类型（未来支持）').optional(),
			})).describe('space member list').optional(),
			page_token: z.string().describe('分页标记').optional(),
		}),
	},
	'wiki.nodes.copy': {
		pathParams: z.strictObject({
			node_token: z.union([z.string(), z.number().transform(String)]).describe('Node token'),
			space_id: z.union([z.string(), z.number().transform(String)]).describe('Wiki space id'),
		}),
		body: z.looseObject({
			target_parent_token: z.string().describe('Target parent node token;- Target Wiki space ID and target parent token cannot be empty at the same time').optional(),
			target_space_id: z.string().describe('Target Wiki space id;- Target Wiki space ID and target parent token cannot be empty at the same time').optional(),
			title: z.string().describe('New title after copying').optional(),
		}),
		response: z.looseObject({
			node: z.looseObject({
				creator: z.string().describe('文档创建者').optional(),
				has_child: z.boolean().describe('Whether this node has any child nodes').optional(),
				node_create_time: z.string().describe('Node creation time').optional(),
				node_creator: z.string().describe('Node creator').optional(),
				node_token: z.string().describe('节点token').optional(),
				node_type: z.string().describe('Node type').optional(),
				obj_create_time: z.string().describe('Document creation time').optional(),
				obj_edit_time: z.string().describe('Document last edited time').optional(),
				obj_token: z.string().describe('对应文档类型的token，可根据 obj_type 判断属于哪种文档类型').optional(),
				obj_type: z.string().describe('Document type, for shortcuts, this field is the obj_type of the corresponding entity').optional(),
				origin_node_token: z.string().describe('The entity node_token that the shortcut points to').optional(),
				origin_space_id: z.string().describe('The space id of the entity corresponding to the shortcut').optional(),
				owner: z.string().describe('文档所有者').optional(),
				parent_node_token: z.string().describe('Node\'s father token').optional(),
				space_id: z.string().describe('Wiki space id').optional(),
				title: z.string().describe('The title of this document').optional(),
				url: z.string().describe('文档url').optional(),
			}).describe('Copied node').optional(),
		}),
	},
	'wiki.nodes.create': {
		pathParams: z.strictObject({
			space_id: z.union([z.string(), z.number().transform(String)]).describe('Wiki space id'),
		}),
		body: z.looseObject({
			node_type: z.enum(['origin', 'shortcut']).describe('Node type'),
			obj_type: z.enum(['doc', 'sheet', 'mindnote', 'bitable', 'file', 'docx', 'slides']).describe('Document type, for shortcuts, this field is the obj_type of the corresponding entity'),
			origin_node_token: z.string().describe('The entity node_token corresponding to the shortcut needs to pass this value when the node is created as a shortcut').optional(),
			parent_node_token: z.string().describe('Node\'s father token').optional(),
			title: z.string().describe('The title of this document').optional(),
		}),
		response: z.looseObject({
			node: z.looseObject({
				creator: z.string().describe('文档创建者').optional(),
				has_child: z.boolean().describe('Whether this node has any child nodes').optional(),
				node_create_time: z.string().describe('Node creation time').optional(),
				node_creator: z.string().describe('Node creator').optional(),
				node_token: z.string().describe('节点token').optional(),
				node_type: z.string().describe('Node type').optional(),
				obj_create_time: z.string().describe('Document creation time').optional(),
				obj_edit_time: z.string().describe('Document last edited time').optional(),
				obj_token: z.string().describe('对应文档类型的token，可根据 obj_type 判断属于哪种文档类型').optional(),
				obj_type: z.string().describe('Document type, for shortcuts, this field is the obj_type of the corresponding entity').optional(),
				origin_node_token: z.string().describe('The entity node_token that the shortcut points to').optional(),
				origin_space_id: z.string().describe('The space id of the entity corresponding to the shortcut').optional(),
				owner: z.string().describe('文档所有者').optional(),
				parent_node_token: z.string().describe('Node\'s father token').optional(),
				space_id: z.string().describe('Wiki space id').optional(),
				title: z.string().describe('The title of this document').optional(),
				url: z.string().describe('文档url').optional(),
			}).describe('Node').optional(),
		}),
	},
	'wiki.nodes.list': {
		pathParams: z.strictObject({
			space_id: z.union([z.string(), z.number().transform(String)]).describe('Wiki space id, when querying My Document Library, it can be replaced with `my_library`'),
		}),
		query: z.looseObject({
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('Paging size').optional(),
			page_token: z.string().describe('分页标记，第一次请求不填，表示从头开始遍历').optional(),
			parent_node_token: z.string().describe('Parent token').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('是否还有数据').optional(),
			items: z.array(z.looseObject({
				creator: z.string().describe('文档创建者').optional(),
				has_child: z.boolean().describe('Whether this node has any child nodes').optional(),
				node_create_time: z.string().describe('Node creation time').optional(),
				node_creator: z.string().describe('Node creator').optional(),
				node_token: z.string().describe('节点token').optional(),
				node_type: z.string().describe('Node type').optional(),
				obj_create_time: z.string().describe('Document creation time').optional(),
				obj_edit_time: z.string().describe('Document last edited time').optional(),
				obj_token: z.string().describe('对应文档类型的token，可根据 obj_type 判断属于哪种文档类型').optional(),
				obj_type: z.string().describe('Document type, for shortcuts, this field is the obj_type of the corresponding entity').optional(),
				origin_node_token: z.string().describe('The entity node_token that the shortcut points to').optional(),
				origin_space_id: z.string().describe('The space id of the entity corresponding to the shortcut').optional(),
				owner: z.string().describe('文档所有者').optional(),
				parent_node_token: z.string().describe('Node\'s father token').optional(),
				space_id: z.string().describe('Wiki space id').optional(),
				title: z.string().describe('The title of this document').optional(),
				url: z.string().describe('文档url').optional(),
			})).describe('Data list').optional(),
			page_token: z.string().describe('分页Token').optional(),
		}),
	},
	'wiki.spaces.create': {
		body: z.looseObject({
			description: z.string().describe('Wiki space description').optional(),
			name: z.string().describe('Wiki space name').optional(),
			open_sharing: z.enum(['open', 'closed']).describe('Represents Wiki space sharing status').optional(),
		}),
		response: z.looseObject({
			space: z.looseObject({
				description: z.string().describe('Wiki space description').optional(),
				name: z.string().describe('Wiki space name').optional(),
				open_sharing: z.string().describe('Represents Wiki space sharing status').optional(),
				space_id: z.string().describe('Wiki space id').optional(),
				space_type: z.string().describe('表示知识空间类型（团队空间 或 个人空间 或 我的文档库）').optional(),
				visibility: z.string().describe('表示知识空间可见性（公开空间 或 私有空间）').optional(),
			}).describe('知识空间').optional(),
		}),
	},
	'wiki.spaces.get': {
		pathParams: z.strictObject({
			space_id: z.union([z.string(), z.number().transform(String)]).describe('Wiki space ID'),
		}),
		query: z.looseObject({
			lang: z.enum(['zh', 'id', 'de', 'en', 'es', 'fr', 'it', 'pt', 'vi', 'ru', 'hi', 'th', 'ko', 'ja', 'zh-HK', 'zh-TW']).describe('When querying My Document Library, specify the document library name display language to return').optional(),
		}),
		response: z.looseObject({
			space: z.looseObject({
				description: z.string().describe('Wiki space description').optional(),
				name: z.string().describe('Wiki space name').optional(),
				open_sharing: z.string().describe('Represents Wiki space sharing status').optional(),
				space_id: z.string().describe('Wiki space id').optional(),
				space_type: z.string().describe('表示知识空间类型（团队空间 或 个人空间 或 我的文档库）').optional(),
				visibility: z.string().describe('表示知识空间可见性（公开空间 或 私有空间）').optional(),
			}).describe('知识空间').optional(),
		}),
	},
	'wiki.spaces.get_node': {
		query: z.looseObject({
			obj_type: z.enum(['doc', 'docx', 'sheet', 'mindnote', 'bitable', 'file', 'slides', 'wiki']).describe('文档类型').optional(),
			token: z.string().describe('The wiki node or the actual token of the corresponding cloud document.;- Wiki node token: If the token in the URL link…'),
		}),
		response: z.looseObject({
			node: z.looseObject({
				creator: z.string().describe('文档创建者').optional(),
				has_child: z.boolean().describe('Whether this node has any child nodes').optional(),
				node_create_time: z.string().describe('Node creation time').optional(),
				node_creator: z.string().describe('Node creator').optional(),
				node_token: z.string().describe('知识库节点 token，如果 URL 链接中 token 前为 wiki，该 token 为知识库的节点 token').optional(),
				node_type: z.string().describe('Node type').optional(),
				obj_create_time: z.string().describe('Document creation time').optional(),
				obj_edit_time: z.string().describe('Document last edited time').optional(),
				obj_token: z.string().describe('节点的实际云文档的 token，如果 URL 链接中 token 前为 docx、base、sheets 等非 wiki 类型，则说明该 token 是当前云文档的实际 token').optional(),
				obj_type: z.string().describe('Document type, for shortcuts, this field is the obj_type of the corresponding entity').optional(),
				origin_node_token: z.string().describe('The entity node_token that the shortcut points to').optional(),
				origin_space_id: z.string().describe('The space id of the entity corresponding to the shortcut').optional(),
				owner: z.string().describe('文档所有者').optional(),
				parent_node_token: z.string().describe('Node\'s father token').optional(),
				space_id: z.string().describe('Wiki space id').optional(),
				title: z.string().describe('The title of this document').optional(),
				url: z.string().describe('文档url').optional(),
			}).describe('Node').optional(),
		}),
	},
	'wiki.spaces.list': {
		query: z.looseObject({
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('paging size').optional(),
			page_token: z.string().describe('Page identifier').optional(),
			space_type: z.string().describe('空间类型，不填时默认返回团队空间和个人空间列表').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('是否还有更多项').optional(),
			items: z.array(z.looseObject({
				description: z.string().describe('Wiki space description').optional(),
				name: z.string().describe('Wiki space name').optional(),
				open_sharing: z.string().describe('Represents Wiki space sharing status').optional(),
				space_id: z.string().describe('Wiki space id').optional(),
				space_type: z.string().describe('表示知识空间类型（团队空间 或 个人空间 或 我的文档库）').optional(),
				visibility: z.string().describe('表示知识空间可见性（公开空间 或 私有空间）').optional(),
			})).describe('Data list').optional(),
			page_token: z.string().describe('分页标记，当 has_more 为 true 时，会同时返回新的 page_token，否则不返回 page_token').optional(),
		}),
	},
} satisfies Record<string, FeishuApiSchemas>;
