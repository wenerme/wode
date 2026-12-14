// Generated from larksuite/cli internal/registry/catalog @ b2b43630c560b00b5634e5614826801a94e1ae40 (MIT License, Copyright (c) 2026 Lark Technologies Pte. Ltd.). Do not edit.
// Regenerate: FEISHU_OPENAPI_CATALOG=<internal/registry/catalog> FEISHU_OPENAPI_COMMIT=<sha> node --import tsx packages/wener-client/scripts/generate-feishu-openapi.ts
import { z } from 'zod';
import type { FeishuApiSchemas } from '../types';

export const FeishuApiMindnotes = {
	'mindnotes.nodes.create': {
		pathParams: z.strictObject({
			mindnote_id: z.union([z.string(), z.number().transform(String)]).describe('Mindnote唯一标识'),
		}),
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		body: z.looseObject({
			client_token: z.string().describe('操作的唯一标识，更新请求中使用此值表示幂等的进行此次更新').optional(),
			nodes: z.array(z.looseObject({
				finish: z.boolean().describe('节点是否完成').optional(),
				highlight: z.enum(['red', 'yellow', 'pink', 'blue', 'cyan', 'olive', 'grey']).describe('节点高亮颜色').optional(),
				images: z.array(z.looseObject({
					token: z.string().describe('图片token'),
				})).describe('图片列表').optional(),
				node_id: z.string().describe('节点ID').optional(),
				notes: z.array(z.looseObject({
					element_type: z.enum(['text', 'link', 'user', 'doc']).describe('元素类型'),
					link: z.record(z.string(), z.unknown()).describe('链接').optional(),
					mention_doc: z.record(z.string(), z.unknown()).describe('@文档').optional(),
					mention_user: z.record(z.string(), z.unknown()).describe('@用户').optional(),
					style: z.record(z.string(), z.unknown()).describe('文本样式').optional(),
					text: z.record(z.string(), z.unknown()).describe('纯文本').optional(),
				})).describe('备注内容列表').optional(),
				parent_id: z.string().describe('父节点ID').optional(),
				texts: z.array(z.looseObject({
					element_type: z.enum(['text', 'link', 'user', 'doc']).describe('元素类型'),
					link: z.record(z.string(), z.unknown()).describe('链接').optional(),
					mention_doc: z.record(z.string(), z.unknown()).describe('@文档').optional(),
					mention_user: z.record(z.string(), z.unknown()).describe('@用户').optional(),
					style: z.record(z.string(), z.unknown()).describe('文本样式').optional(),
					text: z.record(z.string(), z.unknown()).describe('纯文本').optional(),
				})).describe('文本内容列表').optional(),
			})).describe('Mindnote节点信息').optional(),
		}),
		response: z.looseObject({
			client_token: z.string().describe('操作的唯一标识，更新请求中使用此值表示幂等的进行此次更新').optional(),
			ids: z.array(z.unknown()).describe('创建的节点列表').optional(),
		}),
	},
	'mindnotes.nodes.list': {
		pathParams: z.strictObject({
			mindnote_id: z.union([z.string(), z.number().transform(String)]).describe('Mindnote唯一标识'),
		}),
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		response: z.looseObject({
			nodes: z.array(z.looseObject({
				finish: z.boolean().describe('节点是否完成').optional(),
				highlight: z.string().describe('节点高亮颜色').optional(),
				images: z.array(z.looseObject({
					token: z.string().describe('图片token').optional(),
				})).describe('图片列表').optional(),
				node_id: z.string().describe('节点ID').optional(),
				notes: z.array(z.looseObject({
					element_type: z.string().describe('元素类型').optional(),
					link: z.record(z.string(), z.unknown()).describe('链接').optional(),
					mention_doc: z.record(z.string(), z.unknown()).describe('@文档').optional(),
					mention_user: z.record(z.string(), z.unknown()).describe('@用户').optional(),
					style: z.record(z.string(), z.unknown()).describe('文本样式').optional(),
					text: z.record(z.string(), z.unknown()).describe('纯文本').optional(),
				})).describe('备注内容列表').optional(),
				parent_id: z.string().describe('父节点ID').optional(),
				texts: z.array(z.looseObject({
					element_type: z.string().describe('元素类型').optional(),
					link: z.record(z.string(), z.unknown()).describe('链接').optional(),
					mention_doc: z.record(z.string(), z.unknown()).describe('@文档').optional(),
					mention_user: z.record(z.string(), z.unknown()).describe('@用户').optional(),
					style: z.record(z.string(), z.unknown()).describe('文本样式').optional(),
					text: z.record(z.string(), z.unknown()).describe('纯文本').optional(),
				})).describe('文本内容列表').optional(),
			})).describe('节点信息').optional(),
		}),
	},
} satisfies Record<string, FeishuApiSchemas>;
