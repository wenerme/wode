// Generated from larksuite/cli internal/registry/catalog @ b2b43630c560b00b5634e5614826801a94e1ae40 (MIT License, Copyright (c) 2026 Lark Technologies Pte. Ltd.). Do not edit.
// Regenerate: FEISHU_OPENAPI_CATALOG=<internal/registry/catalog> FEISHU_OPENAPI_COMMIT=<sha> node --import tsx packages/wener-client/scripts/generate-feishu-openapi.ts
import { z } from 'zod';
import type { FeishuApiSchemas } from '../types';

export const FeishuApiOkr = {
	'okr.alignments.delete': {
		pathParams: z.strictObject({
			alignment_id: z.union([z.string(), z.number().transform(String)]).describe('Alignment ID'),
		}),
		response: z.looseObject({
			alignment_id: z.string().describe('Alignment ID').optional(),
		}),
	},
	'okr.alignments.get': {
		pathParams: z.strictObject({
			alignment_id: z.union([z.string(), z.number().transform(String)]).describe('Alignment ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		response: z.looseObject({
			alignment: z.looseObject({
				create_time: z.string().describe('Alignment creation time, millisecond timestamp').optional(),
				from_entity_id: z.string().describe('Entity ID that initiated the alignment').optional(),
				from_entity_type: z.number().int().describe('Entity type that initiated the alignment').optional(),
				from_owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner who initiated the alignment').optional(),
				id: z.string().describe('Alignment ID').optional(),
				to_entity_id: z.string().describe('Entity ID being aligned to').optional(),
				to_entity_type: z.number().int().describe('Entity type being aligned to').optional(),
				to_owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner being aligned to').optional(),
				update_time: z.string().describe('Alignment update time, millisecond timestamp').optional(),
			}).describe('Alignment').optional(),
		}),
	},
	'okr.categories.list': {
		query: z.looseObject({
			owner_type: z.enum(['user', 'department']).describe('Category owner type').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('Page size, maximum 100').optional(),
			page_token: z.string().describe('Page identifier').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('Whether there is a next page').optional(),
			items: z.array(z.looseObject({
				category_type: z.string().describe('Category type').optional(),
				color: z.string().describe('Color').optional(),
				create_time: z.string().describe('Category creation time, millisecond timestamp').optional(),
				enabled: z.boolean().describe('Enabled').optional(),
				id: z.string().describe('Category ID').optional(),
				name: z.looseObject({
					en: z.string().describe('English name').optional(),
					ja: z.string().describe('Japanese name').optional(),
					zh: z.string().describe('Chinese name').optional(),
				}).describe('Name').optional(),
				update_time: z.string().describe('Category update time, millisecond timestamp').optional(),
			})).describe('Category list').optional(),
			page_token: z.string().describe('Page identifier, when has_more is true, a new page_token will also be returned').optional(),
		}),
	},
	'okr.cycle.objectives.create': {
		pathParams: z.strictObject({
			cycle_id: z.union([z.string(), z.number().transform(String)]).describe('User OKR cycle ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		body: z.looseObject({
			category_id: z.string().describe('Objective category ID').optional(),
			content: z.looseObject({
				blocks: z.array(z.looseObject({
					block_element_type: z.enum(['paragraph', 'gallery']).describe('Document element type').optional(),
					gallery: z.record(z.string(), z.unknown()).describe('Image').optional(),
					paragraph: z.record(z.string(), z.unknown()).describe('Text paragraph').optional(),
				})).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
			}).describe('Objective content').optional(),
			deadline: z.string().describe('Objective deadline, millisecond timestamp').optional(),
			notes: z.looseObject({
				blocks: z.array(z.looseObject({
					block_element_type: z.enum(['paragraph', 'gallery']).describe('Document element type').optional(),
					gallery: z.record(z.string(), z.unknown()).describe('Image').optional(),
					paragraph: z.record(z.string(), z.unknown()).describe('Text paragraph').optional(),
				})).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
			}).describe('Objective notes').optional(),
			score: z.number().describe('Objective score: [0,1], supports one decimal place').optional(),
			weight: z.number().describe('Objective weight: [0,1], supports three decimal places').optional(),
		}),
		response: z.looseObject({
			objective_id: z.string().describe('Objective ID').optional(),
		}),
	},
	'okr.cycle.objectives.list': {
		pathParams: z.strictObject({
			cycle_id: z.union([z.string(), z.number().transform(String)]).describe('User OKR cycle ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('Page size, maximum 100').optional(),
			page_token: z.string().describe('Page identifier').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('Whether there is a next page').optional(),
			items: z.array(z.looseObject({
				category_id: z.string().describe('目标的分类 ID').optional(),
				content: z.looseObject({
					blocks: z.array(z.unknown()).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
				}).describe('目标的内容').optional(),
				create_time: z.string().describe('目标的创建时间，毫秒级时间戳').optional(),
				cycle_id: z.string().describe('目标的用户周期 ID').optional(),
				deadline: z.string().describe('Objective deadline, millisecond timestamp').optional(),
				id: z.string().describe('目标的 ID').optional(),
				notes: z.looseObject({
					blocks: z.array(z.unknown()).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
				}).describe('目标的备注').optional(),
				owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner').optional(),
				position: z.number().int().describe('目标的序号：从 1 开始计数').optional(),
				score: z.number().describe('目标的分数：[0,1]，支持一位小数').optional(),
				update_time: z.string().describe('目标的更新时间，毫秒级时间戳').optional(),
				weight: z.number().describe('目标的权重：[0,1]，支持三位小数').optional(),
			})).describe('Objective list').optional(),
			page_token: z.string().describe('Page identifier, when has_more is true, a new page_token will also be returned').optional(),
		}),
	},
	'okr.cycles.list': {
		query: z.looseObject({
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('Page size, maximum 100').optional(),
			page_token: z.string().describe('Page identifier').optional(),
			user_id: z.string().describe('User ID'),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('Whether there is a next page').optional(),
			items: z.array(z.looseObject({
				create_time: z.string().describe('User cycle creation time, millisecond timestamp').optional(),
				cycle_status: z.number().int().describe('User cycle status').optional(),
				end_time: z.string().describe('Cycle end time, millisecond timestamp').optional(),
				id: z.string().describe('User cycle ID').optional(),
				owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner').optional(),
				score: z.number().describe('User cycle score: [0,1], supports one decimal place').optional(),
				start_time: z.string().describe('Cycle start time, millisecond timestamp').optional(),
				tenant_cycle_id: z.string().describe('Tenant cycle ID').optional(),
				update_time: z.string().describe('User cycle update time, millisecond timestamp').optional(),
			})).describe('User cycle list').optional(),
			page_token: z.string().describe('Page identifier, when has_more is true, a new page_token will also be returned').optional(),
		}),
	},
	'okr.cycles.objectives_position': {
		pathParams: z.strictObject({
			cycle_id: z.union([z.string(), z.number().transform(String)]).describe('User OKR cycle ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		body: z.looseObject({
			objective_ids: z.array(z.unknown()).describe('Objective ID list, in sequence order'),
		}),
		response: z.looseObject({
			items: z.array(z.looseObject({
				category_id: z.string().describe('目标的分类 ID').optional(),
				content: z.looseObject({
					blocks: z.array(z.unknown()).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
				}).describe('目标的内容').optional(),
				create_time: z.string().describe('目标的创建时间，毫秒级时间戳').optional(),
				cycle_id: z.string().describe('目标的用户周期 ID').optional(),
				deadline: z.string().describe('Objective deadline, millisecond timestamp').optional(),
				id: z.string().describe('目标的 ID').optional(),
				notes: z.looseObject({
					blocks: z.array(z.unknown()).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
				}).describe('目标的备注').optional(),
				owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner').optional(),
				position: z.number().int().describe('目标的序号：从 1 开始计数').optional(),
				score: z.number().describe('目标的分数：[0,1]，支持一位小数').optional(),
				update_time: z.string().describe('目标的更新时间，毫秒级时间戳').optional(),
				weight: z.number().describe('目标的权重：[0,1]，支持三位小数').optional(),
			})).describe('Objective list').optional(),
		}),
	},
	'okr.cycles.objectives_weight': {
		pathParams: z.strictObject({
			cycle_id: z.union([z.string(), z.number().transform(String)]).describe('User OKR cycle ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		body: z.looseObject({
			objective_weights: z.array(z.looseObject({
				objective_id: z.string().describe('Objective ID'),
				weight: z.number().describe('Objective weight: [0,1], supports three decimal places'),
			})).describe('Objective weight list'),
		}),
		response: z.looseObject({
			items: z.array(z.looseObject({
				category_id: z.string().describe('目标的分类 ID').optional(),
				content: z.looseObject({
					blocks: z.array(z.unknown()).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
				}).describe('目标的内容').optional(),
				create_time: z.string().describe('目标的创建时间，毫秒级时间戳').optional(),
				cycle_id: z.string().describe('目标的用户周期 ID').optional(),
				deadline: z.string().describe('Objective deadline, millisecond timestamp').optional(),
				id: z.string().describe('目标的 ID').optional(),
				notes: z.looseObject({
					blocks: z.array(z.unknown()).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
				}).describe('目标的备注').optional(),
				owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner').optional(),
				position: z.number().int().describe('目标的序号：从 1 开始计数').optional(),
				score: z.number().describe('目标的分数：[0,1]，支持一位小数').optional(),
				update_time: z.string().describe('目标的更新时间，毫秒级时间戳').optional(),
				weight: z.number().describe('目标的权重：[0,1]，支持三位小数').optional(),
			})).describe('Objective list').optional(),
		}),
	},
	'okr.indicators.patch': {
		pathParams: z.strictObject({
			indicator_id: z.union([z.string(), z.number().transform(String)]).describe('Indicator ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		body: z.looseObject({
			current_value: z.number().describe('Indicator current value').optional(),
			current_value_calculate_type: z.union([z.literal(0), z.literal(1), z.literal(2)]).describe('Indicator current value calculation method').optional(),
			indicator_status: z.union([z.literal(-1), z.literal(0), z.literal(1), z.literal(2)]).describe('Indicator status').optional(),
			start_value: z.number().describe('Indicator start value').optional(),
			status_calculate_type: z.union([z.literal(0), z.literal(1), z.literal(2)]).describe('Indicator status calculation method').optional(),
			target_value: z.number().describe('Indicator target value').optional(),
			unit: z.looseObject({
				unit_type: z.union([z.literal(0), z.literal(1)]).describe('Indicator unit type'),
				unit_value: z.string().describe('Indicator unit value'),
			}).describe('Indicator unit').optional(),
		}),
		response: z.looseObject({
			indicator: z.looseObject({
				create_time: z.string().describe('Indicator creation time, millisecond timestamp').optional(),
				current_value: z.number().describe('Indicator current value').optional(),
				current_value_calculate_type: z.number().int().describe('Indicator current value calculation method').optional(),
				entity_id: z.string().describe('Entity ID that the indicator belongs to').optional(),
				entity_type: z.number().int().describe('Entity type that the indicator belongs to').optional(),
				id: z.string().describe('Indicator ID').optional(),
				indicator_status: z.number().int().describe('Indicator status').optional(),
				owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner').optional(),
				start_value: z.number().describe('Indicator start value').optional(),
				status_calculate_type: z.number().int().describe('Indicator status calculation method').optional(),
				target_value: z.number().describe('Indicator target value').optional(),
				unit: z.looseObject({
					unit_type: z.number().int().describe('Indicator unit type').optional(),
					unit_value: z.string().describe('Indicator unit value').optional(),
				}).describe('Indicator unit').optional(),
				update_time: z.string().describe('Indicator update time, millisecond timestamp').optional(),
			}).describe('Indicator').optional(),
		}),
	},
	'okr.key_result.indicators.list': {
		pathParams: z.strictObject({
			key_result_id: z.union([z.string(), z.number().transform(String)]).describe('Key Result ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		response: z.looseObject({
			indicator: z.looseObject({
				create_time: z.string().describe('Indicator creation time, millisecond timestamp').optional(),
				current_value: z.number().describe('Indicator current value').optional(),
				current_value_calculate_type: z.number().int().describe('Indicator current value calculation method').optional(),
				entity_id: z.string().describe('Entity ID that the indicator belongs to').optional(),
				entity_type: z.number().int().describe('Entity type that the indicator belongs to').optional(),
				id: z.string().describe('Indicator ID').optional(),
				indicator_status: z.number().int().describe('Indicator status').optional(),
				owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner').optional(),
				start_value: z.number().describe('Indicator start value').optional(),
				status_calculate_type: z.number().int().describe('Indicator status calculation method').optional(),
				target_value: z.number().describe('Indicator target value').optional(),
				unit: z.looseObject({
					unit_type: z.number().int().describe('Indicator unit type').optional(),
					unit_value: z.string().describe('Indicator unit value').optional(),
				}).describe('Indicator unit').optional(),
				update_time: z.string().describe('Indicator update time, millisecond timestamp').optional(),
			}).describe('Indicator').optional(),
		}),
	},
	'okr.key_results.delete': {
		pathParams: z.strictObject({
			key_result_id: z.union([z.string(), z.number().transform(String)]).describe('Key Result ID'),
		}),
		response: z.looseObject({
			key_result_id: z.string().describe('Key Result ID').optional(),
		}),
	},
	'okr.key_results.get': {
		pathParams: z.strictObject({
			key_result_id: z.union([z.string(), z.number().transform(String)]).describe('Key Result ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		response: z.looseObject({
			key_result: z.looseObject({
				content: z.looseObject({
					blocks: z.array(z.unknown()).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
				}).describe('关键结果的内容').optional(),
				create_time: z.string().describe('Key Result creation time, millisecond timestamp').optional(),
				deadline: z.string().describe('目标的截止时间，时间戳').optional(),
				id: z.string().describe('Key Result ID').optional(),
				objective_id: z.string().describe('关键结果的目标 ID').optional(),
				owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner').optional(),
				position: z.number().int().describe('关键结果的序号：从 1 开始计数').optional(),
				score: z.number().describe('Key Result score: [0,1], supports one decimal place').optional(),
				update_time: z.string().describe('Key Result update time, millisecond timestamp').optional(),
				weight: z.number().describe('Objective weight: [0,1], supports three decimal places').optional(),
			}).describe('Key Result').optional(),
		}),
	},
	'okr.key_results.patch': {
		pathParams: z.strictObject({
			key_result_id: z.union([z.string(), z.number().transform(String)]).describe('Key Result ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		body: z.looseObject({
			content: z.looseObject({
				blocks: z.array(z.looseObject({
					block_element_type: z.enum(['paragraph', 'gallery']).describe('Document element type').optional(),
					gallery: z.record(z.string(), z.unknown()).describe('Image').optional(),
					paragraph: z.record(z.string(), z.unknown()).describe('Text paragraph').optional(),
				})).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
			}).describe('Key Result content').optional(),
			deadline: z.string().describe('Key Result deadline, millisecond timestamp').optional(),
			score: z.number().describe('Key Result score: [0,1], supports one decimal place').optional(),
		}),
		response: z.looseObject({
			key_result: z.looseObject({
				content: z.looseObject({
					blocks: z.array(z.unknown()).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
				}).describe('关键结果的内容').optional(),
				create_time: z.string().describe('Key Result creation time, millisecond timestamp').optional(),
				deadline: z.string().describe('目标的截止时间，时间戳').optional(),
				id: z.string().describe('Key Result ID').optional(),
				objective_id: z.string().describe('关键结果的目标 ID').optional(),
				owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner').optional(),
				position: z.number().int().describe('关键结果的序号：从 1 开始计数').optional(),
				score: z.number().describe('Key Result score: [0,1], supports one decimal place').optional(),
				update_time: z.string().describe('Key Result update time, millisecond timestamp').optional(),
				weight: z.number().describe('Objective weight: [0,1], supports three decimal places').optional(),
			}).describe('Key Result').optional(),
		}),
	},
	'okr.objective.alignments.create': {
		pathParams: z.strictObject({
			objective_id: z.union([z.string(), z.number().transform(String)]).describe('Objective ID'),
		}),
		body: z.looseObject({
			to_entity_id: z.string().describe('Aligned entity ID'),
			to_entity_type: z.literal(2).describe('Aligned entity type'),
		}),
		response: z.looseObject({
			alignment_id: z.string().describe('Alignment ID').optional(),
		}),
	},
	'okr.objective.alignments.list': {
		pathParams: z.strictObject({
			objective_id: z.union([z.string(), z.number().transform(String)]).describe('Objective ID'),
		}),
		query: z.looseObject({
			align_type: z.enum(['aligned', 'aligning']).describe('Alignment type').optional(),
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('Page size, maximum 100').optional(),
			page_token: z.string().describe('Page identifier').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('Whether there is a next page').optional(),
			items: z.array(z.looseObject({
				create_time: z.string().describe('Alignment creation time, millisecond timestamp').optional(),
				from_entity_id: z.string().describe('Entity ID that initiated the alignment').optional(),
				from_entity_type: z.number().int().describe('Entity type that initiated the alignment').optional(),
				from_owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner who initiated the alignment').optional(),
				id: z.string().describe('Alignment ID').optional(),
				to_entity_id: z.string().describe('Entity ID being aligned to').optional(),
				to_entity_type: z.number().int().describe('Entity type being aligned to').optional(),
				to_owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner being aligned to').optional(),
				update_time: z.string().describe('Alignment update time, millisecond timestamp').optional(),
			})).describe('Alignment list').optional(),
			page_token: z.string().describe('Page identifier, when has_more is true, a new page_token will also be returned').optional(),
		}),
	},
	'okr.objective.indicators.list': {
		pathParams: z.strictObject({
			objective_id: z.union([z.string(), z.number().transform(String)]).describe('Objective ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		response: z.looseObject({
			indicator: z.looseObject({
				create_time: z.string().describe('Indicator creation time, millisecond timestamp').optional(),
				current_value: z.number().describe('Indicator current value').optional(),
				current_value_calculate_type: z.number().int().describe('Indicator current value calculation method').optional(),
				entity_id: z.string().describe('Entity ID that the indicator belongs to').optional(),
				entity_type: z.number().int().describe('Entity type that the indicator belongs to').optional(),
				id: z.string().describe('Indicator ID').optional(),
				indicator_status: z.number().int().describe('Indicator status').optional(),
				owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner').optional(),
				start_value: z.number().describe('Indicator start value').optional(),
				status_calculate_type: z.number().int().describe('Indicator status calculation method').optional(),
				target_value: z.number().describe('Indicator target value').optional(),
				unit: z.looseObject({
					unit_type: z.number().int().describe('Indicator unit type').optional(),
					unit_value: z.string().describe('Indicator unit value').optional(),
				}).describe('Indicator unit').optional(),
				update_time: z.string().describe('Indicator update time, millisecond timestamp').optional(),
			}).describe('Indicator').optional(),
		}),
	},
	'okr.objective.key_results.create': {
		pathParams: z.strictObject({
			objective_id: z.union([z.string(), z.number().transform(String)]).describe('Objective ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		body: z.looseObject({
			content: z.looseObject({
				blocks: z.array(z.looseObject({
					block_element_type: z.enum(['paragraph', 'gallery']).describe('Document element type').optional(),
					gallery: z.record(z.string(), z.unknown()).describe('Image').optional(),
					paragraph: z.record(z.string(), z.unknown()).describe('Text paragraph').optional(),
				})).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
			}).describe('Key Result content').optional(),
			deadline: z.string().describe('Key Result deadline, millisecond timestamp').optional(),
			score: z.number().describe('Objective score: [0,1], supports one decimal place').optional(),
		}),
		response: z.looseObject({
			key_result_id: z.string().describe('Key Result ID').optional(),
		}),
	},
	'okr.objective.key_results.list': {
		pathParams: z.strictObject({
			objective_id: z.union([z.string(), z.number().transform(String)]).describe('Objective ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('Page size, maximum 100').optional(),
			page_token: z.string().describe('Page identifier').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('Whether there is a next page').optional(),
			items: z.array(z.looseObject({
				content: z.looseObject({
					blocks: z.array(z.unknown()).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
				}).describe('关键结果的内容').optional(),
				create_time: z.string().describe('Key Result creation time, millisecond timestamp').optional(),
				deadline: z.string().describe('目标的截止时间，时间戳').optional(),
				id: z.string().describe('Key Result ID').optional(),
				objective_id: z.string().describe('关键结果的目标 ID').optional(),
				owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner').optional(),
				position: z.number().int().describe('关键结果的序号：从 1 开始计数').optional(),
				score: z.number().describe('Key Result score: [0,1], supports one decimal place').optional(),
				update_time: z.string().describe('Key Result update time, millisecond timestamp').optional(),
				weight: z.number().describe('Objective weight: [0,1], supports three decimal places').optional(),
			})).describe('Key Result list').optional(),
			page_token: z.string().describe('Page identifier, when has_more is true, a new page_token will also be returned').optional(),
		}),
	},
	'okr.objectives.delete': {
		pathParams: z.strictObject({
			objective_id: z.union([z.string(), z.number().transform(String)]).describe('Objective ID'),
		}),
		response: z.looseObject({
			objective_id: z.string().describe('Objective ID').optional(),
		}),
	},
	'okr.objectives.get': {
		pathParams: z.strictObject({
			objective_id: z.union([z.string(), z.number().transform(String)]).describe('Objective ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		response: z.looseObject({
			objective: z.looseObject({
				category_id: z.string().describe('目标的分类 ID').optional(),
				content: z.looseObject({
					blocks: z.array(z.unknown()).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
				}).describe('目标的内容').optional(),
				create_time: z.string().describe('目标的创建时间，毫秒级时间戳').optional(),
				cycle_id: z.string().describe('目标的用户周期 ID').optional(),
				deadline: z.string().describe('Objective deadline, millisecond timestamp').optional(),
				id: z.string().describe('目标的 ID').optional(),
				notes: z.looseObject({
					blocks: z.array(z.unknown()).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
				}).describe('目标的备注').optional(),
				owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner').optional(),
				position: z.number().int().describe('目标的序号：从 1 开始计数').optional(),
				score: z.number().describe('目标的分数：[0,1]，支持一位小数').optional(),
				update_time: z.string().describe('目标的更新时间，毫秒级时间戳').optional(),
				weight: z.number().describe('目标的权重：[0,1]，支持三位小数').optional(),
			}).describe('Objective').optional(),
		}),
	},
	'okr.objectives.key_results_position': {
		pathParams: z.strictObject({
			objective_id: z.union([z.string(), z.number().transform(String)]).describe('Objective ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		body: z.looseObject({
			key_result_ids: z.array(z.unknown()).describe('Key Result ID list, ordered by sequence number'),
		}),
		response: z.looseObject({
			items: z.array(z.looseObject({
				content: z.looseObject({
					blocks: z.array(z.unknown()).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
				}).describe('关键结果的内容').optional(),
				create_time: z.string().describe('Key Result creation time, millisecond timestamp').optional(),
				deadline: z.string().describe('目标的截止时间，时间戳').optional(),
				id: z.string().describe('Key Result ID').optional(),
				objective_id: z.string().describe('关键结果的目标 ID').optional(),
				owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner').optional(),
				position: z.number().int().describe('关键结果的序号：从 1 开始计数').optional(),
				score: z.number().describe('Key Result score: [0,1], supports one decimal place').optional(),
				update_time: z.string().describe('Key Result update time, millisecond timestamp').optional(),
				weight: z.number().describe('Objective weight: [0,1], supports three decimal places').optional(),
			})).describe('Key Result list').optional(),
		}),
	},
	'okr.objectives.key_results_weight': {
		pathParams: z.strictObject({
			objective_id: z.union([z.string(), z.number().transform(String)]).describe('Objective ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		body: z.looseObject({
			key_result_weights: z.array(z.looseObject({
				key_result_id: z.string().describe('Key Result ID'),
				weight: z.number().describe('Objective weight: [0,1], supports three decimal places'),
			})).describe('Key Result weight list'),
		}),
		response: z.looseObject({
			items: z.array(z.looseObject({
				content: z.looseObject({
					blocks: z.array(z.unknown()).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
				}).describe('关键结果的内容').optional(),
				create_time: z.string().describe('Key Result creation time, millisecond timestamp').optional(),
				deadline: z.string().describe('目标的截止时间，时间戳').optional(),
				id: z.string().describe('Key Result ID').optional(),
				objective_id: z.string().describe('关键结果的目标 ID').optional(),
				owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner').optional(),
				position: z.number().int().describe('关键结果的序号：从 1 开始计数').optional(),
				score: z.number().describe('Key Result score: [0,1], supports one decimal place').optional(),
				update_time: z.string().describe('Key Result update time, millisecond timestamp').optional(),
				weight: z.number().describe('Objective weight: [0,1], supports three decimal places').optional(),
			})).describe('Key Result list').optional(),
		}),
	},
	'okr.objectives.patch': {
		pathParams: z.strictObject({
			objective_id: z.union([z.string(), z.number().transform(String)]).describe('Objective ID'),
		}),
		query: z.looseObject({
			department_id_type: z.enum(['department_id', 'open_department_id']).describe('Department ID type used in this call').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户 ID 的类型').optional(),
		}),
		body: z.looseObject({
			category_id: z.string().describe('Objective category ID').optional(),
			content: z.looseObject({
				blocks: z.array(z.looseObject({
					block_element_type: z.enum(['paragraph', 'gallery']).describe('Document element type').optional(),
					gallery: z.record(z.string(), z.unknown()).describe('Image').optional(),
					paragraph: z.record(z.string(), z.unknown()).describe('Text paragraph').optional(),
				})).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
			}).describe('ObjectiveContent').optional(),
			deadline: z.string().describe('Objective deadline, millisecond timestamp').optional(),
			notes: z.looseObject({
				blocks: z.array(z.looseObject({
					block_element_type: z.enum(['paragraph', 'gallery']).describe('Document element type').optional(),
					gallery: z.record(z.string(), z.unknown()).describe('Image').optional(),
					paragraph: z.record(z.string(), z.unknown()).describe('Text paragraph').optional(),
				})).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
			}).describe('Objective remark').optional(),
			score: z.number().describe('ObjectiveScore：[0,1]，Supports one decimal place').optional(),
		}),
		response: z.looseObject({
			objective: z.looseObject({
				category_id: z.string().describe('目标的分类 ID').optional(),
				content: z.looseObject({
					blocks: z.array(z.unknown()).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
				}).describe('目标的内容').optional(),
				create_time: z.string().describe('目标的创建时间，毫秒级时间戳').optional(),
				cycle_id: z.string().describe('目标的用户周期 ID').optional(),
				deadline: z.string().describe('Objective deadline, millisecond timestamp').optional(),
				id: z.string().describe('目标的 ID').optional(),
				notes: z.looseObject({
					blocks: z.array(z.unknown()).describe('文档结构是按行排列的，每行内容是一个 Block').optional(),
				}).describe('目标的备注').optional(),
				owner: z.looseObject({
					owner_type: z.string().describe('Owner type').optional(),
					user_id: z.string().describe('Employee ID').optional(),
				}).describe('Owner').optional(),
				position: z.number().int().describe('目标的序号：从 1 开始计数').optional(),
				score: z.number().describe('目标的分数：[0,1]，支持一位小数').optional(),
				update_time: z.string().describe('目标的更新时间，毫秒级时间戳').optional(),
				weight: z.number().describe('目标的权重：[0,1]，支持三位小数').optional(),
			}).describe('Objective').optional(),
		}),
	},
} satisfies Record<string, FeishuApiSchemas>;
