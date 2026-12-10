// Generated from larksuite/cli internal/registry/catalog @ b2b43630c560b00b5634e5614826801a94e1ae40 (MIT License, Copyright (c) 2026 Lark Technologies Pte. Ltd.). Do not edit.
// Regenerate: FEISHU_OPENAPI_CATALOG=<internal/registry/catalog> FEISHU_OPENAPI_COMMIT=<sha> node --import tsx packages/wener-client/scripts/generate-feishu-openapi.ts
import { z } from 'zod';
import type { FeishuApiSchemas } from '../types';

export const FeishuApiSlides = {
	'slides.xml_presentation.history.list': {
		pathParams: z.strictObject({
			xml_presentation_id: z.union([z.string(), z.number().transform(String)]).describe('演示文稿唯一标识'),
		}),
		query: z.looseObject({
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('分页数量').optional(),
			page_token: z.string().describe('分页游标').optional(),
		}),
		response: z.looseObject({
			entries: z.array(z.looseObject({
				description: z.string().describe('历史版本描述').optional(),
				edit_time: z.string().describe('历史版本编辑时间').optional(),
				editor_ids: z.array(z.unknown()).describe('编辑者 ID 列表').optional(),
				history_version_id: z.string().describe('历史记录 id，用于回滚到指定历史版本').optional(),
				name: z.string().describe('历史版本名称').optional(),
				revision_id: z.number().int().describe('revision_id').optional(),
				type: z.number().int().describe('历史版本类型').optional(),
			})).describe('演示文稿历史版本列表').optional(),
			has_more: z.boolean().describe('是否还有更多数据').optional(),
			page_token: z.string().describe('下一页分页游标').optional(),
		}),
	},
	'slides.xml_presentation.history.revert': {
		pathParams: z.strictObject({
			xml_presentation_id: z.union([z.string(), z.number().transform(String)]).describe('演示文稿唯一标识'),
		}),
		body: z.looseObject({
			history_version_id: z.string().describe('要回滚到的历史版本 id，由历史版本列表接口返回'),
		}),
		response: z.looseObject({
			history_version_id: z.string().describe('回滚到的历史版本 id').optional(),
			poll_after_ms: z.number().int().describe('建议下次轮询间隔，单位毫秒').optional(),
			status: z.string().describe('回滚任务状态').optional(),
			task_id: z.string().describe('回滚任务 ID').optional(),
		}),
	},
	'slides.xml_presentation.history.revert_status': {
		pathParams: z.strictObject({
			xml_presentation_id: z.union([z.string(), z.number().transform(String)]).describe('演示文稿唯一标识'),
		}),
		query: z.looseObject({
			task_id: z.string().describe('回滚任务 ID'),
		}),
		response: z.looseObject({
			failed_block_tokens: z.array(z.unknown()).describe('回滚失败的 block token 列表').optional(),
			history_version_id: z.string().describe('回滚到的历史版本 id').optional(),
			status: z.string().describe('回滚任务状态').optional(),
		}),
	},
	'slides.xml_presentation.slide.create': {
		pathParams: z.strictObject({
			xml_presentation_id: z.union([z.string(), z.number().transform(String)]).describe('演示文稿唯一标识'),
		}),
		query: z.looseObject({
			idempotency_key: z.string().describe('幂等标记').optional(),
			revision_id: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('演示文稿的版本号，-1 表示最新版本').optional(),
		}),
		body: z.looseObject({
			before_slide_id: z.string().describe('插入到指定页面之前，为空时插入到末尾').optional(),
			slide: z.looseObject({
				content: z.string().describe('幻灯片页面的 XML 内容').optional(),
				slide_id: z.string().describe('幻灯片页面的 short ID').optional(),
			}).describe('页面内容'),
		}),
		response: z.looseObject({
			issues: z.string().describe('XML语法问题').optional(),
			revision_id: z.number().int().describe('演示文稿的最新版本号').optional(),
			slide_id: z.string().describe('新创建页面的唯一标识').optional(),
		}),
	},
	'slides.xml_presentation.slide.delete': {
		pathParams: z.strictObject({
			xml_presentation_id: z.union([z.string(), z.number().transform(String)]).describe('演示文稿唯一标识'),
		}),
		query: z.looseObject({
			idempotency_key: z.string().describe('幂等标记').optional(),
			revision_id: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('演示文稿的版本号，-1 表示最新版本').optional(),
			slide_id: z.string().describe('页面唯一标识'),
		}),
		response: z.looseObject({
			revision_id: z.number().int().describe('演示文稿的最新版本号').optional(),
		}),
	},
	'slides.xml_presentation.slide.get': {
		pathParams: z.strictObject({
			xml_presentation_id: z.union([z.string(), z.number().transform(String)]).describe('演示文稿唯一标识'),
		}),
		query: z.looseObject({
			revision_id: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('演示文稿的版本号，-1 表示最新版本').optional(),
			slide_id: z.string().describe('页面唯一标识').optional(),
			slide_number: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('幻灯片页号').optional(),
		}),
		response: z.looseObject({
			revision_id: z.number().int().describe('演示文稿的版本号').optional(),
			slide: z.looseObject({
				content: z.string().describe('幻灯片页面的 XML 内容').optional(),
				slide_id: z.string().describe('幻灯片页面的 short ID').optional(),
			}).describe('页面内容').optional(),
		}),
	},
	'slides.xml_presentation.slide.replace': {
		pathParams: z.strictObject({
			xml_presentation_id: z.union([z.string(), z.number().transform(String)]).describe('演示文稿唯一标识'),
		}),
		query: z.looseObject({
			revision_id: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('演示文稿的版本号，-1 表示最新版本').optional(),
			slide_id: z.string().describe('页面唯一标识'),
		}),
		body: z.looseObject({
			comment: z.string().describe('操作备注').optional(),
			idempotency_key: z.string().describe('幂等标记').optional(),
			parts: z.array(z.looseObject({
				action: z.string().describe('操作类型：block_replace（块替换）、block_insert（块插入）'),
				block_id: z.string().describe('目标块的唯一标识，block_replace 时使用，格式为 3 位 short element ID').optional(),
				insert_before_block_id: z.string().describe('在指定块之前插入，为空时追加到末尾，block_insert 时使用，格式为 3 位 short element ID').optional(),
				insertion: z.string().describe('要插入的 XML 元素片段，block_insert 时使用').optional(),
				replacement: z.string().describe('替换内容，block_replace 时使用').optional(),
			})).describe('替换操作列表，每项包含一个元素级别的编辑操作，最少1条，最多200条'),
		}),
		response: z.looseObject({
			failed_part_index: z.number().int().describe('失败的操作在 parts 数组中的索引，整个请求失败时返回').optional(),
			failed_reason: z.string().describe('失败原因描述').optional(),
			revision_id: z.number().int().describe('演示文稿的最新版本号').optional(),
		}),
	},
	'slides.xml_presentation.slide_image.list': {
		pathParams: z.strictObject({
			xml_presentation_id: z.union([z.string(), z.number().transform(String)]).describe('演示文稿唯一标识'),
		}),
		body: z.looseObject({
			slide_ids: z.array(z.unknown()).describe('幻灯片页面shortID列表').optional(),
			slide_numbers: z.array(z.unknown()).describe('幻灯片页号').optional(),
		}),
		response: z.looseObject({
			revision: z.string().describe('演示文稿的版本标识，用于判断内容是否更新').optional(),
			slide_images: z.array(z.looseObject({
				data: z.string().describe('图片内容').optional(),
				format: z.number().int().describe('图片编码格式').optional(),
				slide_id: z.string().describe('幻灯片页面的 short ID').optional(),
				slide_number: z.number().int().describe('幻灯片页面的页号').optional(),
			})).describe('页面截图列表').optional(),
			total_count: z.string().describe('幻灯片总数量，用于分页统计场景').optional(),
		}),
	},
	'slides.xml_presentation.slide_image.render': {
		body: z.looseObject({
			content: z.string().describe('slide 内容'),
		}),
		response: z.looseObject({
			slide_image: z.looseObject({
				data: z.string().describe('图片内容').optional(),
				format: z.number().int().describe('图片编码格式').optional(),
				slide_id: z.string().describe('幻灯片页面的 short ID').optional(),
				slide_number: z.number().int().describe('幻灯片页面的页号').optional(),
			}).describe('幻灯片页面截图').optional(),
		}),
	},
	'slides.xml_presentations.create': {
		body: z.looseObject({
			xml_presentation: z.looseObject({
				content: z.string().describe('演示文稿的 XML 内容').optional(),
				presentation_id: z.string().describe('演示文稿的ID').optional(),
				revision_id: z.number().int().describe('演示文稿的版本号').optional(),
			}).describe('幻灯片内容').optional(),
		}),
		response: z.looseObject({
			issues: z.string().describe('XML语法问题').optional(),
			revision_id: z.number().int().describe('版本号id').optional(),
			slide_ids: z.array(z.unknown()).describe('页面id列表').optional(),
			url: z.string().describe('幻灯片地址').optional(),
			xml_presentation_id: z.string().describe('演示文稿唯一标识符').optional(),
		}),
	},
	'slides.xml_presentations.get': {
		pathParams: z.strictObject({
			xml_presentation_id: z.union([z.string(), z.number().transform(String)]).describe('演示文稿唯一标识'),
		}),
		query: z.looseObject({
			remove_attr_id: z.union([z.boolean(), z.stringbool()]).describe('不获取id属性').optional(),
			revision_id: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('演示文稿的版本号，-1 表示最新版本').optional(),
		}),
		response: z.looseObject({
			xml_presentation: z.looseObject({
				content: z.string().describe('演示文稿的 XML 内容').optional(),
				presentation_id: z.string().describe('演示文稿的ID').optional(),
				revision_id: z.number().int().describe('演示文稿的版本号').optional(),
			}).describe('演示文稿内容').optional(),
		}),
	},
} satisfies Record<string, FeishuApiSchemas>;
