// Generated from larksuite/cli internal/registry/catalog @ b2b43630c560b00b5634e5614826801a94e1ae40 (MIT License, Copyright (c) 2026 Lark Technologies Pte. Ltd.). Do not edit.
// Regenerate: FEISHU_OPENAPI_CATALOG=<internal/registry/catalog> FEISHU_OPENAPI_COMMIT=<sha> node --import tsx packages/wener-client/scripts/generate-feishu-openapi.ts
import { z } from 'zod';
import type { FeishuApiSchemas } from '../types';

export const FeishuApiTask = {
	'task.agent.register_agent': {
		response: z.looseObject({
			agent: z.looseObject({
				app_id: z.string().describe('应用唯一标识，用于区分不同应用主体').optional(),
				app_name: z.string().describe('应用名称，用于展示应用的友好标识，支持中英文混合').optional(),
			}).describe('AI智能体的核心信息对象，包含智能体所属应用的唯一标识与友好名称，用于标识和展示已注册的智能体主体').optional(),
		}),
	},
	'task.agent.update_agent_profile': {
		body: z.looseObject({
			profile_content: z.string().describe('智能体的主页内容').optional(),
		}),
	},
	'task.agent_task_step_info.append_task_steps': {
		body: z.looseObject({
			idempotent_key: z.string().describe('幂等 key，可选').optional(),
			task_guid: z.string().describe('任务唯一ID').optional(),
			task_steps: z.array(z.looseObject({
				content: z.string().describe('操作内容'),
				quote: z.string().describe('引用信息').optional(),
				timestamp: z.number().int().describe('操作时间').optional(),
			})).describe('批量追加的执行日志').optional(),
		}),
	},
	'task.custom_field_options.create': {
		pathParams: z.strictObject({
			custom_field_guid: z.union([z.string(), z.number().transform(String)]).describe('custom field GUID to create option'),
		}),
		body: z.looseObject({
			color_index: z.number().int().describe('Color index value, supports a number from 0 to 54').optional(),
			insert_after: z.string().describe('option_guid to put after an option').optional(),
			insert_before: z.string().describe('option_guid to put before an option').optional(),
			is_hidden: z.boolean().describe('Whether to hide').optional(),
			name: z.string().describe('option name, up to 50 characters'),
		}),
		response: z.looseObject({
			option: z.looseObject({
				color_index: z.number().int().describe('选项的颜色索引值，可以是0～54中的一个数字').optional(),
				guid: z.string().describe('选项的GUID').optional(),
				is_hidden: z.boolean().describe('选项是否隐藏').optional(),
				name: z.string().describe('选项名称，不能为空，最大50个字符').optional(),
			}).describe('created options').optional(),
		}),
	},
	'task.custom_field_options.patch': {
		pathParams: z.strictObject({
			custom_field_guid: z.union([z.string(), z.number().transform(String)]).describe('custom field GUID whose option is to update'),
			option_guid: z.union([z.string(), z.number().transform(String)]).describe('option GUID to be udpate'),
		}),
		body: z.looseObject({
			option: z.looseObject({
				color_index: z.number().int().describe('Color index value, supports a number from 0 to 54').optional(),
				insert_after: z.string().describe('option_guid to put after an option').optional(),
				insert_before: z.string().describe('option_guid to put before an option').optional(),
				is_hidden: z.boolean().describe('Whether to hide').optional(),
				name: z.string().describe('选项名称').optional(),
			}).describe('The option data to update').optional(),
			update_fields: z.array(z.unknown()).describe('Field name to update, support;* \'name\': option name;* \'color_index\': color index value of option;* \'is_hidden\': whether…').optional(),
		}),
		response: z.looseObject({
			option: z.looseObject({
				color_index: z.number().int().describe('选项的颜色索引值，可以是0～54中的一个数字').optional(),
				guid: z.string().describe('选项的GUID').optional(),
				is_hidden: z.boolean().describe('选项是否隐藏').optional(),
				name: z.string().describe('选项名称，不能为空，最大50个字符').optional(),
			}).describe('Updated option data').optional(),
		}),
	},
	'task.custom_fields.add': {
		pathParams: z.strictObject({
			custom_field_guid: z.union([z.string(), z.number().transform(String)]).describe('custom field GUID, which can be created by Create Custom Field, or queried by List Custom Field'),
		}),
		body: z.looseObject({
			resource_id: z.string().describe('The resource id to add a custom field to, currently only tasklist_guid'),
			resource_type: z.string().describe('The resource type to add custom fields to a resource'),
		}),
	},
	'task.custom_fields.create': {
		query: z.looseObject({
			user_id_type: z.enum(['open_id', 'user_id', 'union_id']).describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		body: z.looseObject({
			datetime_setting: z.looseObject({
				format: z.string().describe('Date-time format, supported values:;- yyyy-mm-dd: year, month and day separated by dashes, e.g').optional(),
			}).describe('field settings for time and date types').optional(),
			member_setting: z.looseObject({
				multi: z.boolean().describe('Whether to support multiple selection.').optional(),
			}).describe('field settings for member types').optional(),
			multi_select_setting: z.looseObject({
				options: z.array(z.looseObject({
					color_index: z.number().int().describe('选项的颜色索引值，可以是0～54中的一个数字').optional(),
					is_hidden: z.boolean().describe('选项是否隐藏').optional(),
					name: z.string().describe('Option name, cannot be empty, up to 50 characters'),
				})).describe('multi select options').optional(),
			}).describe('multiple select setting').optional(),
			name: z.string().describe('Field name, up to 50 characters'),
			number_setting: z.looseObject({
				custom_symbol: z.string().describe('When\'format \'is set to "custom", set the specific custom symbol characters, supporting up to 4 characters.').optional(),
				custom_symbol_position: z.enum(['left', 'right']).describe('When\'format \'is set to "custom", the display position of the custom symbol relative to the number is defined').optional(),
				decimal_count: z.number().int().describe('The number of decimal places reserved for the value of a custom field').optional(),
				format: z.enum(['normal', 'percentage', 'cny', 'usd', 'custom']).describe('number format in which number value are displayed in the app format.').optional(),
				separator: z.enum(['none', 'thousand']).describe('number separator in the integer part.').optional(),
			}).describe('number field setting').optional(),
			resource_id: z.string().describe('The resource ID to which the custom field belongs, the GUID of the list must be filled in when the resource_type is "ta…'),
			resource_type: z.string().describe('Customize the resource type to which the field belongs, support "tasklist"'),
			single_select_setting: z.looseObject({
				options: z.array(z.looseObject({
					color_index: z.number().int().describe('选项的颜色索引值，可以是0～54中的一个数字').optional(),
					is_hidden: z.boolean().describe('选项是否隐藏').optional(),
					name: z.string().describe('选项名称，不能为空，最大50个字符'),
				})).describe('single select options').optional(),
			}).describe('single select setting').optional(),
			text_setting: z.record(z.string(), z.unknown()).describe('text field setting (currently text_setting has no settable items)').optional(),
			type: z.enum(['number', 'datetime', 'member', 'single_select', 'multi_select', 'text']).describe('custom field type'),
		}),
		response: z.looseObject({
			custom_field: z.looseObject({
				created_at: z.string().describe('自定义字段创建的时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				datetime_setting: z.looseObject({
					format: z.string().describe('Date-time format, supported values:;- yyyy-mm-dd: year, month and day separated by dashes, e.g').optional(),
				}).describe('field settings for time and date types').optional(),
				guid: z.string().describe('自定义字段的GUID').optional(),
				member_setting: z.looseObject({
					multi: z.boolean().describe('Whether to support multiple selection.').optional(),
				}).describe('field settings for member types').optional(),
				multi_select_setting: z.looseObject({
					options: z.array(z.unknown()).describe('option').optional(),
				}).describe('Field settings for multi-select types').optional(),
				name: z.string().describe('field name, up to 50 characters').optional(),
				number_setting: z.looseObject({
					custom_symbol: z.string().describe('When\'format \'is set to "custom", set the specific custom symbol characters, supporting up to 4 characters.').optional(),
					custom_symbol_position: z.string().describe('When\'format \'is set to "custom", the display position of the custom symbol relative to the number is defined').optional(),
					decimal_count: z.number().int().describe('The number of decimal places reserved for the value of a custom field').optional(),
					format: z.string().describe('number format in which number value are displayed in the app format.').optional(),
					separator: z.string().describe('number separator in the integer part.').optional(),
				}).describe('number field setting').optional(),
				single_select_setting: z.looseObject({
					options: z.array(z.unknown()).describe('option').optional(),
				}).describe('Field settings for radio types').optional(),
				text_setting: z.record(z.string(), z.unknown()).describe('text field setting (currently text_setting has no settable items)').optional(),
				type: z.string().describe('自定义字段类型').optional(),
				updated_at: z.string().describe('自定义字段的更新时间戳(ms)').optional(),
			}).describe('Created custom fields').optional(),
		}),
	},
	'task.custom_fields.get': {
		pathParams: z.strictObject({
			custom_field_guid: z.union([z.string(), z.number().transform(String)]).describe('custom field GUID, which can be created by Create Custom Field, or queried by List Custom Field'),
		}),
		query: z.looseObject({
			user_id_type: z.enum(['open_id', 'user_id', 'union_id']).describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		response: z.looseObject({
			custom_field: z.looseObject({
				created_at: z.string().describe('自定义字段创建的时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				datetime_setting: z.looseObject({
					format: z.string().describe('Date-time format, supported values:;- yyyy-mm-dd: year, month and day separated by dashes, e.g').optional(),
				}).describe('field settings for time and date types').optional(),
				guid: z.string().describe('自定义字段的GUID').optional(),
				member_setting: z.looseObject({
					multi: z.boolean().describe('Whether to support multiple selection.').optional(),
				}).describe('field settings for member types').optional(),
				multi_select_setting: z.looseObject({
					options: z.array(z.unknown()).describe('option').optional(),
				}).describe('Field settings for multi-select types').optional(),
				name: z.string().describe('field name, up to 50 characters').optional(),
				number_setting: z.looseObject({
					custom_symbol: z.string().describe('When\'format \'is set to "custom", set the specific custom symbol characters, supporting up to 4 characters.').optional(),
					custom_symbol_position: z.string().describe('When\'format \'is set to "custom", the display position of the custom symbol relative to the number is defined').optional(),
					decimal_count: z.number().int().describe('The number of decimal places reserved for the value of a custom field').optional(),
					format: z.string().describe('number format in which number value are displayed in the app format.').optional(),
					separator: z.string().describe('number separator in the integer part.').optional(),
				}).describe('number field setting').optional(),
				single_select_setting: z.looseObject({
					options: z.array(z.unknown()).describe('option').optional(),
				}).describe('Field settings for radio types').optional(),
				text_setting: z.record(z.string(), z.unknown()).describe('text field setting (currently text_setting has no settable items)').optional(),
				type: z.string().describe('自定义字段类型').optional(),
				updated_at: z.string().describe('自定义字段的更新时间戳(ms)').optional(),
			}).describe('Get custom field data').optional(),
		}),
	},
	'task.custom_fields.list': {
		query: z.looseObject({
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('paging size').optional(),
			page_token: z.string().describe('Page identifier').optional(),
			resource_id: z.string().describe('To query the attribution resource_id of a custom field').optional(),
			resource_type: z.string().describe('Resource types, such as provide custom fields that indicate that only specific resources are queried').optional(),
			update_msec: z.string().describe('更新时间戳过滤条件(ms)').optional(),
			user_id_type: z.enum(['open_id', 'user_id', 'union_id']).describe('用户ID格式，支持open_id, user_id, union_id').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('Whether there is a next page of data').optional(),
			items: z.array(z.looseObject({
				created_at: z.string().describe('自定义字段创建的时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				datetime_setting: z.looseObject({
					format: z.string().describe('Date-time format, supported values:;- yyyy-mm-dd: year, month and day separated by dashes, e.g').optional(),
				}).describe('field settings for time and date types').optional(),
				guid: z.string().describe('自定义字段的GUID').optional(),
				member_setting: z.looseObject({
					multi: z.boolean().describe('Whether to support multiple selection.').optional(),
				}).describe('field settings for member types').optional(),
				multi_select_setting: z.looseObject({
					options: z.array(z.unknown()).describe('option').optional(),
				}).describe('Field settings for multi-select types').optional(),
				name: z.string().describe('field name, up to 50 characters').optional(),
				number_setting: z.looseObject({
					custom_symbol: z.string().describe('When\'format \'is set to "custom", set the specific custom symbol characters, supporting up to 4 characters.').optional(),
					custom_symbol_position: z.string().describe('When\'format \'is set to "custom", the display position of the custom symbol relative to the number is defined').optional(),
					decimal_count: z.number().int().describe('The number of decimal places reserved for the value of a custom field').optional(),
					format: z.string().describe('number format in which number value are displayed in the app format.').optional(),
					separator: z.string().describe('number separator in the integer part.').optional(),
				}).describe('number field setting').optional(),
				single_select_setting: z.looseObject({
					options: z.array(z.unknown()).describe('option').optional(),
				}).describe('Field settings for radio types').optional(),
				text_setting: z.record(z.string(), z.unknown()).describe('text field setting (currently text_setting has no settable items)').optional(),
				type: z.string().describe('自定义字段类型').optional(),
				updated_at: z.string().describe('自定义字段的更新时间戳(ms)').optional(),
			})).describe('List of custom fields returned').optional(),
			page_token: z.string().describe('Page identifier, when has_more is true, a new page_token will also be returned').optional(),
		}),
	},
	'task.custom_fields.patch': {
		pathParams: z.strictObject({
			custom_field_guid: z.union([z.string(), z.number().transform(String)]).describe('custom field GUID, which can be created by Create Custom Field, or queried by List Custom Field'),
		}),
		query: z.looseObject({
			user_id_type: z.enum(['open_id', 'union_id', 'user_id']).describe('用户ID格式').optional(),
		}),
		body: z.looseObject({
			custom_field: z.looseObject({
				datetime_setting: z.looseObject({
					format: z.string().describe('Date-time format, supported values:;- yyyy-mm-dd: year, month and day separated by dashes, e.g').optional(),
				}).describe('field settings for time and date types').optional(),
				member_setting: z.looseObject({
					multi: z.boolean().describe('Whether to support multiple selection.').optional(),
				}).describe('field settings for member types').optional(),
				multi_select_setting: z.looseObject({
					options: z.array(z.unknown()).describe('mult_select options').optional(),
				}).describe('mult_select setting').optional(),
				name: z.string().describe('Field name, up to 50 characters').optional(),
				number_setting: z.looseObject({
					custom_symbol: z.string().describe('When\'format \'is set to "custom", set the specific custom symbol characters, supporting up to 4 characters.').optional(),
					custom_symbol_position: z.enum(['left', 'right']).describe('When\'format \'is set to "custom", the display position of the custom symbol relative to the number is defined').optional(),
					decimal_count: z.number().int().describe('The number of decimal places reserved for the value of a custom field').optional(),
					format: z.enum(['normal', 'percentage', 'cny', 'usd', 'custom']).describe('number format in which number value are displayed in the app format.').optional(),
					separator: z.enum(['none', 'thousand']).describe('number separator in the integer part.').optional(),
				}).describe('number field setting').optional(),
				single_select_setting: z.looseObject({
					options: z.array(z.unknown()).describe('single_select options').optional(),
				}).describe('single_select setting').optional(),
				text_setting: z.record(z.string(), z.unknown()).describe('text field setting (currently text_setting has no settable items)').optional(),
			}).describe('custom field data to update').optional(),
			update_fields: z.array(z.unknown()).describe('The custom field type to modify supports:;* `name`: custom field name.;* `number_setting`: number setting (if and only…').optional(),
		}),
		response: z.looseObject({
			custom_field: z.looseObject({
				created_at: z.string().describe('自定义字段创建的时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				datetime_setting: z.looseObject({
					format: z.string().describe('Date-time format, supported values:;- yyyy-mm-dd: year, month and day separated by dashes, e.g').optional(),
				}).describe('field settings for time and date types').optional(),
				guid: z.string().describe('自定义字段的GUID').optional(),
				member_setting: z.looseObject({
					multi: z.boolean().describe('Whether to support multiple selection.').optional(),
				}).describe('field settings for member types').optional(),
				multi_select_setting: z.looseObject({
					options: z.array(z.unknown()).describe('option').optional(),
				}).describe('Field settings for multi-select types').optional(),
				name: z.string().describe('field name, up to 50 characters').optional(),
				number_setting: z.looseObject({
					custom_symbol: z.string().describe('When\'format \'is set to "custom", set the specific custom symbol characters, supporting up to 4 characters.').optional(),
					custom_symbol_position: z.string().describe('When\'format \'is set to "custom", the display position of the custom symbol relative to the number is defined').optional(),
					decimal_count: z.number().int().describe('The number of decimal places reserved for the value of a custom field').optional(),
					format: z.string().describe('number format in which number value are displayed in the app format.').optional(),
					separator: z.string().describe('number separator in the integer part.').optional(),
				}).describe('number field setting').optional(),
				single_select_setting: z.looseObject({
					options: z.array(z.unknown()).describe('option').optional(),
				}).describe('Field settings for radio types').optional(),
				text_setting: z.record(z.string(), z.unknown()).describe('text field setting (currently text_setting has no settable items)').optional(),
				type: z.string().describe('自定义字段类型').optional(),
				updated_at: z.string().describe('自定义字段的更新时间戳(ms)').optional(),
			}).describe('updated custom field settings').optional(),
		}),
	},
	'task.custom_fields.remove': {
		pathParams: z.strictObject({
			custom_field_guid: z.union([z.string(), z.number().transform(String)]).describe('custom field GUID, which can be created by Create Custom Field, or queried by List Custom Field'),
		}),
		body: z.looseObject({
			resource_id: z.string().describe('To remove the resource id of a custom field from a resource, when "tasklist" is resource_type, fill in the tasklist GUID'),
			resource_type: z.string().describe('The resource type to remove a custom field from a resource, currently only \'tasklist\' is supported'),
		}),
	},
	'task.members.add': {
		pathParams: z.strictObject({
			task_guid: z.union([z.string(), z.number().transform(String)]).describe('GUID of task to add members'),
		}),
		query: z.looseObject({
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		body: z.looseObject({
			client_token: z.string().describe('Idempotent token').optional(),
			members: z.array(z.looseObject({
				id: z.string().describe('Indicates the id of member'),
				name: z.string().describe('成员名称').optional(),
				role: z.string().describe('The role of the member, optional value as follow;* assignee;* follower'),
				type: z.string().describe('成员的类型').optional(),
			})).describe('Members to add'),
		}),
		response: z.looseObject({
			task: z.looseObject({
				agent_task_progress: z.string().describe('Agent task progress').optional(),
				agent_task_status: z.number().int().describe('Agent task status').optional(),
				assignee_related: z.array(z.looseObject({
					completed_at: z.string().describe('Completion timestamp (ms) of the assignee in a countersign task').optional(),
					id: z.string().describe('assignee\'s id').optional(),
				})).describe('任务执行者相关信息，如会签任务各执行者完成时间等').optional(),
				attachment_deliveries: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
					url: z.string().describe('附件的临时下载url，有效时间3分钟，且只允许调用3次进行附件下载').optional(),
				})).describe('Attachment delivery list').optional(),
				attachments: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
				})).describe('List of attachments for tasks').optional(),
				completed_at: z.string().describe('The completion time of the tasks timestamp (ms)').optional(),
				created_at: z.string().describe('任务创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				custom_complete: z.looseObject({
					android: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					ios: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					pc: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
				}).describe('Custom completion configuration of task').optional(),
				custom_fields: z.array(z.looseObject({
					datetime_value: z.string().describe('Datetime value for custom fields of date type').optional(),
					guid: z.string().describe('Field guid').optional(),
					member_value: z.array(z.unknown()).describe('The custom field value of member type can set the ids of one or more users (following the member format and only suppor…').optional(),
					multi_select_value: z.array(z.unknown()).describe('For multi-select type field values, one or more option_guids of this field can be filled').optional(),
					name: z.string().describe('Custom field name').optional(),
					number_value: z.string().describe('The value of a custom field of number type is filled with a string representation of a legal number').optional(),
					single_select_value: z.string().describe('Single-select value field').optional(),
					text_value: z.string().describe('Text value field').optional(),
					type: z.string().describe('Custom field types, support five types: "member", "datetime", "number", "single_select", and "multi_select"').optional(),
				})).describe('任务的自定义字段值').optional(),
				dependencies: z.array(z.looseObject({
					task_guid: z.string().describe('依赖任务的GUID').optional(),
					type: z.string().describe('依赖类型').optional(),
				})).describe('任务依赖').optional(),
				description: z.string().describe('Task descriptions').optional(),
				due: z.looseObject({
					is_all_day: z.boolean().describe('Whether to due on a date').optional(),
					timestamp: z.string().describe('The timestamp of the due time/date in milliseconds since 1970-01-01 00:00:00 UTC').optional(),
				}).describe('Task due').optional(),
				extra: z.string().describe('Any data that the caller can pass in attached to the tasks').optional(),
				guid: z.string().describe('任务guid，任务的唯一ID').optional(),
				is_milestone: z.boolean().describe('Whether is a milestone tasks or not').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('任务成员列表').optional(),
				mode: z.number().int().describe('The completion mode of the tasks').optional(),
				next_task_guid: z.string().describe('GUID of the next task of a repeating task').optional(),
				origin: z.looseObject({
					href: z.record(z.string(), z.unknown()).describe('Link to the source platform detail page associated with the task').optional(),
					platform_i18n_name: z.record(z.string(), z.unknown()).describe('The name of the task import source, used for display on the task center details page').optional(),
					refer_resources: z.array(z.unknown()).describe('任务来源关联资源').optional(),
				}).describe('Origin information of the third-party platform associated with the task').optional(),
				parent_task_guid: z.string().describe('如果当前任务为某个任务的子任务，返回父任务的guid').optional(),
				positive_reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('Positive task reminder list').optional(),
				reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('任务的提醒配置列表').optional(),
				repeat_rule: z.string().describe('Task repeat rule').optional(),
				source: z.number().int().describe('任务创建的来源').optional(),
				start: z.looseObject({
					is_all_day: z.boolean().describe('Whether to start on a date').optional(),
					timestamp: z.string().describe('The timestamp of the start time/date in milliseconds since 1970-01-01 00:00:00').optional(),
				}).describe('Task start time').optional(),
				status: z.string().describe('任务的状态，支持"todo"和"done"两种状态').optional(),
				subtask_count: z.number().int().describe('该任务的子任务的个数').optional(),
				summary: z.string().describe('Task summary').optional(),
				task_id: z.string().describe('任务界面上的代码').optional(),
				tasklists: z.array(z.looseObject({
					section_guid: z.string().describe('guid of tasklist section').optional(),
					tasklist_guid: z.string().describe('guid of tasklist').optional(),
				})).describe('任务所属清单的名字').optional(),
				text_deliveries: z.array(z.unknown()).describe('Text delivery list').optional(),
				updated_at: z.string().describe('任务最后一次更新的时间戳(ms)').optional(),
				url: z.string().describe('任务的分享链接').optional(),
			}).describe('Task after members are added').optional(),
		}),
	},
	'task.members.remove': {
		pathParams: z.strictObject({
			task_guid: z.union([z.string(), z.number().transform(String)]).describe('GUID of task from where members are removed'),
		}),
		query: z.looseObject({
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		body: z.looseObject({
			members: z.array(z.looseObject({
				id: z.string().describe('Member ID'),
				name: z.string().describe('成员名称').optional(),
				role: z.string().describe('Member role, support "assignee" or "follower"'),
				type: z.string().describe('成员的类型').optional(),
			})).describe('List of members to remove'),
		}),
		response: z.looseObject({
			task: z.looseObject({
				agent_task_progress: z.string().describe('Agent task progress').optional(),
				agent_task_status: z.number().int().describe('Agent task status').optional(),
				assignee_related: z.array(z.looseObject({
					completed_at: z.string().describe('Completion timestamp (ms) of the assignee in a countersign task').optional(),
					id: z.string().describe('assignee\'s id').optional(),
				})).describe('任务执行者相关信息，如会签任务各执行者完成时间等').optional(),
				attachment_deliveries: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
					url: z.string().describe('附件的临时下载url，有效时间3分钟，且只允许调用3次进行附件下载').optional(),
				})).describe('Attachment delivery list').optional(),
				attachments: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
				})).describe('List of attachments for tasks').optional(),
				completed_at: z.string().describe('The completion time of the tasks timestamp (ms)').optional(),
				created_at: z.string().describe('任务创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				custom_complete: z.looseObject({
					android: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					ios: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					pc: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
				}).describe('Custom completion configuration of task').optional(),
				custom_fields: z.array(z.looseObject({
					datetime_value: z.string().describe('Datetime value for custom fields of date type').optional(),
					guid: z.string().describe('Field guid').optional(),
					member_value: z.array(z.unknown()).describe('The custom field value of member type can set the ids of one or more users (following the member format and only suppor…').optional(),
					multi_select_value: z.array(z.unknown()).describe('For multi-select type field values, one or more option_guids of this field can be filled').optional(),
					name: z.string().describe('Custom field name').optional(),
					number_value: z.string().describe('The value of a custom field of number type is filled with a string representation of a legal number').optional(),
					single_select_value: z.string().describe('Single-select value field').optional(),
					text_value: z.string().describe('Text value field').optional(),
					type: z.string().describe('Custom field types, support five types: "member", "datetime", "number", "single_select", and "multi_select"').optional(),
				})).describe('任务的自定义字段值').optional(),
				dependencies: z.array(z.looseObject({
					task_guid: z.string().describe('依赖任务的GUID').optional(),
					type: z.string().describe('依赖类型').optional(),
				})).describe('任务依赖').optional(),
				description: z.string().describe('Task descriptions').optional(),
				due: z.looseObject({
					is_all_day: z.boolean().describe('Whether to due on a date').optional(),
					timestamp: z.string().describe('The timestamp of the due time/date in milliseconds since 1970-01-01 00:00:00 UTC').optional(),
				}).describe('Task due').optional(),
				extra: z.string().describe('Any data that the caller can pass in attached to the tasks').optional(),
				guid: z.string().describe('任务guid，任务的唯一ID').optional(),
				is_milestone: z.boolean().describe('Whether is a milestone tasks or not').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('任务成员列表').optional(),
				mode: z.number().int().describe('The completion mode of the tasks').optional(),
				next_task_guid: z.string().describe('GUID of the next task of a repeating task').optional(),
				origin: z.looseObject({
					href: z.record(z.string(), z.unknown()).describe('Link to the source platform detail page associated with the task').optional(),
					platform_i18n_name: z.record(z.string(), z.unknown()).describe('The name of the task import source, used for display on the task center details page').optional(),
					refer_resources: z.array(z.unknown()).describe('任务来源关联资源').optional(),
				}).describe('Origin information of the third-party platform associated with the task').optional(),
				parent_task_guid: z.string().describe('如果当前任务为某个任务的子任务，返回父任务的guid').optional(),
				positive_reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('Positive task reminder list').optional(),
				reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('任务的提醒配置列表').optional(),
				repeat_rule: z.string().describe('Task repeat rule').optional(),
				source: z.number().int().describe('任务创建的来源').optional(),
				start: z.looseObject({
					is_all_day: z.boolean().describe('Whether to start on a date').optional(),
					timestamp: z.string().describe('The timestamp of the start time/date in milliseconds since 1970-01-01 00:00:00').optional(),
				}).describe('Task start time').optional(),
				status: z.string().describe('任务的状态，支持"todo"和"done"两种状态').optional(),
				subtask_count: z.number().int().describe('该任务的子任务的个数').optional(),
				summary: z.string().describe('Task summary').optional(),
				task_id: z.string().describe('任务界面上的代码').optional(),
				tasklists: z.array(z.looseObject({
					section_guid: z.string().describe('guid of tasklist section').optional(),
					tasklist_guid: z.string().describe('guid of tasklist').optional(),
				})).describe('任务所属清单的名字').optional(),
				text_deliveries: z.array(z.unknown()).describe('Text delivery list').optional(),
				updated_at: z.string().describe('任务最后一次更新的时间戳(ms)').optional(),
				url: z.string().describe('任务的分享链接').optional(),
			}).describe('Task data after removing members').optional(),
		}),
	},
	'task.sections.create': {
		query: z.looseObject({
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		body: z.looseObject({
			insert_after: z.string().describe('要将新分组插入到自定义分分组的后面的目标分组的guid').optional(),
			insert_before: z.string().describe('要将新分组插入到自定义分分组的前面的目标分组的guid').optional(),
			name: z.string().describe('Section name'),
			resource_id: z.string().describe('自定义分组要归属的资源id').optional(),
			resource_type: z.string().describe('Resource type of new creation, supporting "tasklist" or "my_tasks" (Owned Tasks)'),
		}),
		response: z.looseObject({
			section: z.looseObject({
				created_at: z.string().describe('自定义分组创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				guid: z.string().describe('自定义分组的GUID').optional(),
				is_default: z.boolean().describe('分组是否为默认自定义分组').optional(),
				name: z.string().describe('Section name').optional(),
				resource_type: z.string().describe('resource type').optional(),
				tasklist: z.looseObject({
					guid: z.string().describe('tasklist GUID').optional(),
					name: z.string().describe('tasklist name').optional(),
				}).describe('tasklist summary of the section, available only when the section belongs to a tasklist').optional(),
				updated_at: z.string().describe('自定义分组最近一次更新时间戳(ms)').optional(),
			}).describe('section data').optional(),
		}),
	},
	'task.sections.delete': {
		pathParams: z.strictObject({
			section_guid: z.union([z.string(), z.number().transform(String)]).describe('section GUID to delete'),
		}),
	},
	'task.sections.get': {
		pathParams: z.strictObject({
			section_guid: z.union([z.string(), z.number().transform(String)]).describe('Section GUID to get'),
		}),
		query: z.looseObject({
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		response: z.looseObject({
			section: z.looseObject({
				created_at: z.string().describe('自定义分组创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				guid: z.string().describe('自定义分组的GUID').optional(),
				is_default: z.boolean().describe('分组是否为默认自定义分组').optional(),
				name: z.string().describe('Section name').optional(),
				resource_type: z.string().describe('resource type').optional(),
				tasklist: z.looseObject({
					guid: z.string().describe('tasklist GUID').optional(),
					name: z.string().describe('tasklist name').optional(),
				}).describe('tasklist summary of the section, available only when the section belongs to a tasklist').optional(),
				updated_at: z.string().describe('自定义分组最近一次更新时间戳(ms)').optional(),
			}).describe('Section data').optional(),
		}),
	},
	'task.sections.list': {
		query: z.looseObject({
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('paging size').optional(),
			page_token: z.string().describe('分页标记，第一次请求不填，表示从头开始遍历').optional(),
			resource_id: z.string().describe('If "resource_type" is "tasklist", you need to fill in the taslist GUID of which sections is going to list').optional(),
			resource_type: z.string().describe('The resource type to which the section belongs'),
			update_msec: z.string().describe('更新时间戳过滤(ms)').optional(),
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('是否有更多数据').optional(),
			items: z.array(z.looseObject({
				guid: z.string().describe('section GUID').optional(),
				is_default: z.boolean().describe('whether is the default section').optional(),
				name: z.string().describe('section name').optional(),
			})).describe('List of section summaries').optional(),
			page_token: z.string().describe('获取下一页数据的分页标记，没有更多数据时返回空').optional(),
		}),
	},
	'task.sections.patch': {
		pathParams: z.strictObject({
			section_guid: z.union([z.string(), z.number().transform(String)]).describe('section GUID to update'),
		}),
		query: z.looseObject({
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		body: z.looseObject({
			section: z.looseObject({
				insert_after: z.string().describe('要将新分组插入到自定义分分组的后面的目标分组的guid').optional(),
				insert_before: z.string().describe('要将新分组插入到自定义分分组的前面的目标分组的guid').optional(),
				name: z.string().describe('Section name').optional(),
			}).describe('The section data to update'),
			update_fields: z.array(z.unknown()).describe('The field name to be updated'),
		}),
		response: z.looseObject({
			section: z.looseObject({
				created_at: z.string().describe('自定义分组创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				guid: z.string().describe('自定义分组的GUID').optional(),
				is_default: z.boolean().describe('分组是否为默认自定义分组').optional(),
				name: z.string().describe('Section name').optional(),
				resource_type: z.string().describe('resource type').optional(),
				tasklist: z.looseObject({
					guid: z.string().describe('tasklist GUID').optional(),
					name: z.string().describe('tasklist name').optional(),
				}).describe('tasklist summary of the section, available only when the section belongs to a tasklist').optional(),
				updated_at: z.string().describe('自定义分组最近一次更新时间戳(ms)').optional(),
			}).describe('Updated section').optional(),
		}),
	},
	'task.sections.tasks': {
		pathParams: z.strictObject({
			section_guid: z.union([z.string(), z.number().transform(String)]).describe('section GUID of which tasks are listed'),
		}),
		query: z.looseObject({
			completed: z.union([z.boolean(), z.stringbool()]).describe('Filter by task status').optional(),
			created_from: z.string().describe('Start timestamp (ms) filtered by creation time').optional(),
			created_to: z.string().describe('The end timestamp (ms) for filtering by creation time').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('paging size').optional(),
			page_token: z.string().describe('分页标记').optional(),
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('Whether there is more data').optional(),
			items: z.array(z.looseObject({
				completed_at: z.string().describe('The timestamp (ms) of the task completion, 0 means not completed').optional(),
				due: z.looseObject({
					is_all_day: z.boolean().describe('Whether to due on a date').optional(),
					timestamp: z.string().describe('The timestamp of the due time/date in milliseconds since 1970-01-01 00:00:00 UTC').optional(),
				}).describe('Task due').optional(),
				guid: z.string().describe('Task GUID').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('Task member list').optional(),
				start: z.looseObject({
					is_all_day: z.boolean().describe('Whether to start on a date').optional(),
					timestamp: z.string().describe('The timestamp of the start time/date in milliseconds since 1970-01-01 00:00:00').optional(),
				}).describe('Task start time').optional(),
				subtask_count: z.number().int().describe('Number of subtasks').optional(),
				summary: z.string().describe('Task summary').optional(),
			})).describe('Task Summaries').optional(),
			page_token: z.string().describe('获取下一页的分页标记，无更多数据时返回空').optional(),
		}),
	},
	'task.subtasks.create': {
		pathParams: z.strictObject({
			task_guid: z.union([z.string(), z.number().transform(String)]).describe('Parent task GUID'),
		}),
		query: z.looseObject({
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		body: z.looseObject({
			agent_task_progress: z.string().describe('智能体任务进度').optional(),
			agent_task_status: z.number().int().describe('智能体任务状态').optional(),
			client_token: z.string().describe('幂等token，如果填写则触发幂等行为').optional(),
			completed_at: z.string().describe('任务的完成时刻时间戳(ms)').optional(),
			custom_complete: z.looseObject({
				android: z.looseObject({
					href: z.string().describe('Customized completed jump url').optional(),
					tip: z.record(z.string(), z.unknown()).describe('Pop-up tip shown for custom completion').optional(),
				}).describe('custom completion configuration of pc(include mac and windows)').optional(),
				ios: z.looseObject({
					href: z.string().describe('Customized completed jump url').optional(),
					tip: z.record(z.string(), z.unknown()).describe('Pop-up tip shown for custom completion').optional(),
				}).describe('custom completion configuration of pc(include mac and windows)').optional(),
				pc: z.looseObject({
					href: z.string().describe('Customized completed jump url').optional(),
					tip: z.record(z.string(), z.unknown()).describe('Pop-up tip shown for custom completion').optional(),
				}).describe('custom completion configuration of pc(include mac and windows)').optional(),
			}).describe('If set, the task is designed as custom complete: when the user clicks Complete in the task center, the task is not comp…').optional(),
			custom_fields: z.array(z.looseObject({
				datetime_value: z.string().describe('日期类型自定义字段值，可以输入一个表示日期的以毫秒为单位的字符串').optional(),
				guid: z.string().describe('自定义字段guid'),
				member_value: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('人员类型的自定义字段值').optional(),
				multi_select_value: z.array(z.unknown()).describe('多选类型字段值，可以填写一个或多个本字段的option_guid').optional(),
				number_value: z.string().describe('数字类型的自定义字段值，填写一个合法数字的字符串表示，空字符串表示设为空').optional(),
				single_select_value: z.string().describe('单选类型字段值，填写一个字段选项的option_guid').optional(),
				text_value: z.string().describe('文本类型字段值').optional(),
			})).describe('自定义字段值').optional(),
			description: z.string().describe('任务描述').optional(),
			docx_source: z.looseObject({
				block_id: z.string().describe('The document associated with the task block_id, requiring block_id to exist in the document corresponding to the token,…'),
				token: z.string().describe('The document token associated with the task, requiring: if using tenant_access_token request, the request robot has doc…'),
			}).describe('任务的新版云文档来源').optional(),
			due: z.looseObject({
				is_all_day: z.boolean().describe('Whether to due on a date').optional(),
				timestamp: z.string().describe('The timestamp of the due time/date in milliseconds since 1970-01-01 00:00:00 UTC').optional(),
			}).describe('Task due timestamp (ms)').optional(),
			extra: z.string().describe('调用者可以传入的任意附带到任务上的数据').optional(),
			is_milestone: z.boolean().describe('Is this a milestone').optional(),
			members: z.array(z.looseObject({
				id: z.string().describe('Indicates the id of member'),
				name: z.string().describe('成员名称').optional(),
				role: z.string().describe('Member role, supporting "assignee" or "follower"'),
				type: z.string().describe('成员的类型').optional(),
			})).describe('Task member list').optional(),
			mode: z.number().int().describe('Task completion mode, 1 - countersign tasks').optional(),
			origin: z.looseObject({
				href: z.looseObject({
					title: z.string().describe('link\'s title').optional(),
					url: z.string().describe('link\'s url').optional(),
				}).describe('Link to the source platform detail page associated with the task').optional(),
				platform_i18n_name: z.looseObject({
					de_de: z.string().describe('German').optional(),
					en_us: z.string().describe('English').optional(),
					es_es: z.string().describe('Spanish').optional(),
					fr_fr: z.string().describe('French').optional(),
					it_it: z.string().describe('Italian').optional(),
					ja_jp: z.string().describe('Japanese').optional(),
					ko_kr: z.string().describe('Korean').optional(),
					ru_ru: z.string().describe('Russian').optional(),
					th_th: z.string().describe('Thai').optional(),
					zh_cn: z.string().describe('Chinese').optional(),
					zh_hk: z.string().describe('Traditional Chinese').optional(),
					zh_tw: z.string().describe('Traditional Chinese').optional(),
				}).describe('The name of the task import source, used for display on the task center details page').optional(),
				refer_resources: z.array(z.looseObject({
					resource_id: z.string().describe('refer resource id，对应任务上的 refer_resource_ids').optional(),
					source_message: z.record(z.string(), z.unknown()).describe('OAPI 返回已解码后的消息 payload，包含 content 和 decoded_messages').optional(),
					type: z.string().describe('资源类型').optional(),
					unavailable_reason: z.string().describe('解码失败时返回原因').optional(),
				})).describe('任务来源关联资源').optional(),
			}).describe('Origin information of the third-party platform associated with the task').optional(),
			reminders: z.array(z.looseObject({
				relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数'),
			})).describe('任务提醒').optional(),
			repeat_rule: z.string().describe('如果设置，则该任务为“重复任务”').optional(),
			start: z.looseObject({
				is_all_day: z.boolean().describe('Whether to start on a date').optional(),
				timestamp: z.string().describe('The timestamp of the start time/date in milliseconds since 1970-01-01 00:00:00').optional(),
			}).describe('Task start time').optional(),
			summary: z.string().describe('任务标题'),
			tasklists: z.array(z.looseObject({
				section_guid: z.string().describe('guid of tasklist section').optional(),
				tasklist_guid: z.string().describe('guid of tasklist').optional(),
			})).describe('任务所在清单的信息').optional(),
			text_deliveries: z.array(z.unknown()).describe('智能体文本类交付物').optional(),
		}),
		response: z.looseObject({
			subtask: z.looseObject({
				agent_task_progress: z.string().describe('Agent task progress').optional(),
				agent_task_status: z.number().int().describe('Agent task status').optional(),
				assignee_related: z.array(z.looseObject({
					completed_at: z.string().describe('Completion timestamp (ms) of the assignee in a countersign task').optional(),
					id: z.string().describe('assignee\'s id').optional(),
				})).describe('任务执行者相关信息，如会签任务各执行者完成时间等').optional(),
				attachment_deliveries: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
					url: z.string().describe('附件的临时下载url，有效时间3分钟，且只允许调用3次进行附件下载').optional(),
				})).describe('Attachment delivery list').optional(),
				attachments: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
				})).describe('Task attachments').optional(),
				completed_at: z.string().describe('The completion time of the tasks timestamp (ms)').optional(),
				created_at: z.string().describe('任务创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				custom_complete: z.looseObject({
					android: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					ios: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					pc: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
				}).describe('Custom completion configuration of task').optional(),
				custom_fields: z.array(z.looseObject({
					datetime_value: z.string().describe('Datetime value for custom fields of date type').optional(),
					guid: z.string().describe('Field guid').optional(),
					member_value: z.array(z.unknown()).describe('The custom field value of member type can set the ids of one or more users (following the member format and only suppor…').optional(),
					multi_select_value: z.array(z.unknown()).describe('For multi-select type field values, one or more option_guids of this field can be filled').optional(),
					name: z.string().describe('Custom field name').optional(),
					number_value: z.string().describe('The value of a custom field of number type is filled with a string representation of a legal number').optional(),
					single_select_value: z.string().describe('Single-select value field').optional(),
					text_value: z.string().describe('Text value field').optional(),
					type: z.string().describe('Custom field types, support five types: "member", "datetime", "number", "single_select", and "multi_select"').optional(),
				})).describe('任务的自定义字段值').optional(),
				dependencies: z.array(z.looseObject({
					task_guid: z.string().describe('依赖任务的GUID').optional(),
					type: z.string().describe('依赖类型').optional(),
				})).describe('任务依赖').optional(),
				description: z.string().describe('Task descriptions').optional(),
				due: z.looseObject({
					is_all_day: z.boolean().describe('Whether to due on a date').optional(),
					timestamp: z.string().describe('The timestamp of the due time/date in milliseconds since 1970-01-01 00:00:00 UTC').optional(),
				}).describe('Task due').optional(),
				extra: z.string().describe('Any data that the caller can pass in attached to the tasks').optional(),
				guid: z.string().describe('任务guid，任务的唯一ID').optional(),
				is_milestone: z.boolean().describe('Whether is a milestone tasks or not').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('任务成员列表').optional(),
				mode: z.number().int().describe('The completion mode of the tasks').optional(),
				next_task_guid: z.string().describe('GUID of the next task of a repeating task').optional(),
				origin: z.looseObject({
					href: z.record(z.string(), z.unknown()).describe('Link to the source platform detail page associated with the task').optional(),
					platform_i18n_name: z.record(z.string(), z.unknown()).describe('The name of the task import source, used for display on the task center details page').optional(),
					refer_resources: z.array(z.unknown()).describe('任务来源关联资源').optional(),
				}).describe('Origin information of the third-party platform associated with the task').optional(),
				parent_task_guid: z.string().describe('如果当前任务为某个任务的子任务，返回父任务的guid').optional(),
				positive_reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('Positive task reminder list').optional(),
				reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('任务的提醒配置列表').optional(),
				repeat_rule: z.string().describe('Task repeat rule').optional(),
				source: z.number().int().describe('任务创建的来源').optional(),
				start: z.looseObject({
					is_all_day: z.boolean().describe('Whether to start on a date').optional(),
					timestamp: z.string().describe('The timestamp of the start time/date in milliseconds since 1970-01-01 00:00:00').optional(),
				}).describe('Task start time').optional(),
				status: z.string().describe('任务的状态，支持"todo"和"done"两种状态').optional(),
				subtask_count: z.number().int().describe('该任务的子任务的个数').optional(),
				summary: z.string().describe('Task summary').optional(),
				task_id: z.string().describe('任务界面上的代码').optional(),
				tasklists: z.array(z.looseObject({
					section_guid: z.string().describe('guid of tasklist section').optional(),
					tasklist_guid: z.string().describe('guid of tasklist').optional(),
				})).describe('任务所属清单的名字').optional(),
				text_deliveries: z.array(z.unknown()).describe('Text delivery list').optional(),
				updated_at: z.string().describe('任务最后一次更新的时间戳(ms)').optional(),
				url: z.string().describe('任务的分享链接').optional(),
			}).describe('Created task').optional(),
		}),
	},
	'task.subtasks.list': {
		pathParams: z.strictObject({
			task_guid: z.union([z.string(), z.number().transform(String)]).describe('GUID of parent task'),
		}),
		query: z.looseObject({
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('paging size').optional(),
			page_token: z.string().describe('Page identifier').optional(),
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('是否还有更多项').optional(),
			items: z.array(z.looseObject({
				agent_task_progress: z.string().describe('Agent task progress').optional(),
				agent_task_status: z.number().int().describe('Agent task status').optional(),
				assignee_related: z.array(z.looseObject({
					completed_at: z.string().describe('Completion timestamp (ms) of the assignee in a countersign task').optional(),
					id: z.string().describe('assignee\'s id').optional(),
				})).describe('任务执行者相关信息，如会签任务各执行者完成时间等').optional(),
				attachment_deliveries: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
					url: z.string().describe('附件的临时下载url，有效时间3分钟，且只允许调用3次进行附件下载').optional(),
				})).describe('Attachment delivery list').optional(),
				attachments: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
				})).describe('List of attachments for tasks').optional(),
				completed_at: z.string().describe('The completion time of the tasks timestamp (ms)').optional(),
				created_at: z.string().describe('任务创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				custom_complete: z.looseObject({
					android: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					ios: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					pc: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
				}).describe('Custom completion configuration of task').optional(),
				custom_fields: z.array(z.looseObject({
					datetime_value: z.string().describe('Datetime value for custom fields of date type').optional(),
					guid: z.string().describe('Field guid').optional(),
					member_value: z.array(z.unknown()).describe('The custom field value of member type can set the ids of one or more users (following the member format and only suppor…').optional(),
					multi_select_value: z.array(z.unknown()).describe('For multi-select type field values, one or more option_guids of this field can be filled').optional(),
					name: z.string().describe('Custom field name').optional(),
					number_value: z.string().describe('The value of a custom field of number type is filled with a string representation of a legal number').optional(),
					single_select_value: z.string().describe('Single-select value field').optional(),
					text_value: z.string().describe('Text value field').optional(),
					type: z.string().describe('Custom field types, support five types: "member", "datetime", "number", "single_select", and "multi_select"').optional(),
				})).describe('任务的自定义字段值').optional(),
				dependencies: z.array(z.looseObject({
					task_guid: z.string().describe('依赖任务的GUID').optional(),
					type: z.string().describe('依赖类型').optional(),
				})).describe('任务依赖').optional(),
				description: z.string().describe('Task descriptions').optional(),
				due: z.looseObject({
					is_all_day: z.boolean().describe('Whether to due on a date').optional(),
					timestamp: z.string().describe('The timestamp of the due time/date in milliseconds since 1970-01-01 00:00:00 UTC').optional(),
				}).describe('Task due').optional(),
				extra: z.string().describe('Any data that the caller can pass in attached to the tasks').optional(),
				guid: z.string().describe('任务guid，任务的唯一ID').optional(),
				is_milestone: z.boolean().describe('Whether is a milestone tasks or not').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('任务成员列表').optional(),
				mode: z.number().int().describe('The completion mode of the tasks').optional(),
				next_task_guid: z.string().describe('GUID of the next task of a repeating task').optional(),
				origin: z.looseObject({
					href: z.record(z.string(), z.unknown()).describe('Link to the source platform detail page associated with the task').optional(),
					platform_i18n_name: z.record(z.string(), z.unknown()).describe('The name of the task import source, used for display on the task center details page').optional(),
					refer_resources: z.array(z.unknown()).describe('任务来源关联资源').optional(),
				}).describe('Origin information of the third-party platform associated with the task').optional(),
				parent_task_guid: z.string().describe('如果当前任务为某个任务的子任务，返回父任务的guid').optional(),
				positive_reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('Positive task reminder list').optional(),
				reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('任务的提醒配置列表').optional(),
				repeat_rule: z.string().describe('Task repeat rule').optional(),
				source: z.number().int().describe('任务创建的来源').optional(),
				start: z.looseObject({
					is_all_day: z.boolean().describe('Whether to start on a date').optional(),
					timestamp: z.string().describe('The timestamp of the start time/date in milliseconds since 1970-01-01 00:00:00').optional(),
				}).describe('Task start time').optional(),
				status: z.string().describe('任务的状态，支持"todo"和"done"两种状态').optional(),
				subtask_count: z.number().int().describe('该任务的子任务的个数').optional(),
				summary: z.string().describe('Task summary').optional(),
				task_id: z.string().describe('任务界面上的代码').optional(),
				tasklists: z.array(z.looseObject({
					section_guid: z.string().describe('guid of tasklist section').optional(),
					tasklist_guid: z.string().describe('guid of tasklist').optional(),
				})).describe('任务所属清单的名字').optional(),
				text_deliveries: z.array(z.unknown()).describe('Text delivery list').optional(),
				updated_at: z.string().describe('任务最后一次更新的时间戳(ms)').optional(),
				url: z.string().describe('任务的分享链接').optional(),
			})).describe('subtask list').optional(),
			page_token: z.string().describe('用于返回下一个分页的token').optional(),
		}),
	},
	'task.tasklists.add_members': {
		pathParams: z.strictObject({
			tasklist_guid: z.union([z.string(), z.number().transform(String)]).describe('GUID of tasklist to which new members is added'),
		}),
		query: z.looseObject({
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		body: z.looseObject({
			members: z.array(z.looseObject({
				id: z.string().describe('表示member的id').optional(),
				name: z.string().describe('成员名称').optional(),
				role: z.string().describe('成员角色').optional(),
				type: z.string().describe('成员的类型').optional(),
			})).describe('Members to add'),
		}),
		response: z.looseObject({
			tasklist: z.looseObject({
				archive_msec: z.string().describe('清单归档时间戳(ms)').optional(),
				created_at: z.string().describe('清单创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				guid: z.string().describe('清单的全局唯一ID').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('清单协作人').optional(),
				name: z.string().describe('Tasklist name').optional(),
				owner: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('Tasklist owner').optional(),
				updated_at: z.string().describe('清单最后一次更新时间戳（ms)').optional(),
				url: z.string().describe('该清单分享的applink').optional(),
			}).describe('The updated tasklist').optional(),
		}),
	},
	'task.tasklists.create': {
		query: z.looseObject({
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		body: z.looseObject({
			archive_tasklist: z.boolean().describe('是否归档清单').optional(),
			members: z.array(z.looseObject({
				id: z.string().describe('表示member的id').optional(),
				name: z.string().describe('成员名称').optional(),
				role: z.string().describe('成员角色').optional(),
				type: z.string().describe('成员的类型').optional(),
			})).describe('清单的成员列表').optional(),
			name: z.string().describe('Tasklist name, required'),
		}),
		response: z.looseObject({
			tasklist: z.looseObject({
				archive_msec: z.string().describe('清单归档时间戳(ms)').optional(),
				created_at: z.string().describe('清单创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				guid: z.string().describe('清单的全局唯一ID').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('清单协作人').optional(),
				name: z.string().describe('Tasklist name').optional(),
				owner: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('Tasklist owner').optional(),
				updated_at: z.string().describe('清单最后一次更新时间戳（ms)').optional(),
				url: z.string().describe('该清单分享的applink').optional(),
			}).describe('Created tasklist').optional(),
		}),
	},
	'task.tasklists.delete': {
		pathParams: z.strictObject({
			tasklist_guid: z.union([z.string(), z.number().transform(String)]).describe('GUID of tasklist to delete'),
		}),
	},
	'task.tasklists.get': {
		pathParams: z.strictObject({
			tasklist_guid: z.union([z.string(), z.number().transform(String)]).describe('Tasklist GUID'),
		}),
		query: z.looseObject({
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		response: z.looseObject({
			tasklist: z.looseObject({
				archive_msec: z.string().describe('清单归档时间戳(ms)').optional(),
				created_at: z.string().describe('清单创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				guid: z.string().describe('清单的全局唯一ID').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('清单协作人').optional(),
				name: z.string().describe('Tasklist name').optional(),
				owner: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('Tasklist owner').optional(),
				updated_at: z.string().describe('清单最后一次更新时间戳（ms)').optional(),
				url: z.string().describe('该清单分享的applink').optional(),
			}).describe('Tasklist details').optional(),
		}),
	},
	'task.tasklists.list': {
		query: z.looseObject({
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('Number of tasklist returned in one page').optional(),
			page_token: z.string().describe('Page identifier').optional(),
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('Whether there are more items').optional(),
			items: z.array(z.looseObject({
				archive_msec: z.string().describe('清单归档时间戳(ms)').optional(),
				created_at: z.string().describe('清单创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				guid: z.string().describe('清单的全局唯一ID').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('清单协作人').optional(),
				name: z.string().describe('Tasklist name').optional(),
				owner: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('Tasklist owner').optional(),
				updated_at: z.string().describe('清单最后一次更新时间戳（ms)').optional(),
				url: z.string().describe('该清单分享的applink').optional(),
			})).describe('List of tasklists').optional(),
			page_token: z.string().describe('Page identifier, when has_more is true, a new page_token will also be returned').optional(),
		}),
	},
	'task.tasklists.patch': {
		pathParams: z.strictObject({
			tasklist_guid: z.union([z.string(), z.number().transform(String)]).describe('GUID of tasklist to update'),
		}),
		query: z.looseObject({
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		body: z.looseObject({
			origin_owner_to_role: z.enum(['editor', 'viewer', 'none']).describe('This field indicates that if a new owner is updated, the original owner is set to the specified collaborator role').optional(),
			tasklist: z.looseObject({
				archive_tasklist: z.boolean().describe('是否归档清单').optional(),
				name: z.string().describe('Tasklist name, required').optional(),
				owner: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
			}).describe('Data to update the manifest'),
			update_fields: z.array(z.unknown()).describe('Field names to update'),
		}),
		response: z.looseObject({
			tasklist: z.looseObject({
				archive_msec: z.string().describe('清单归档时间戳(ms)').optional(),
				created_at: z.string().describe('清单创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				guid: z.string().describe('清单的全局唯一ID').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('清单协作人').optional(),
				name: z.string().describe('Tasklist name').optional(),
				owner: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('Tasklist owner').optional(),
				updated_at: z.string().describe('清单最后一次更新时间戳（ms)').optional(),
				url: z.string().describe('该清单分享的applink').optional(),
			}).describe('Revised task list').optional(),
		}),
	},
	'task.tasklists.remove_members': {
		pathParams: z.strictObject({
			tasklist_guid: z.union([z.string(), z.number().transform(String)]).describe('GUID of tasklist from which members are removed'),
		}),
		query: z.looseObject({
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		body: z.looseObject({
			members: z.array(z.looseObject({
				id: z.string().describe('表示member的id').optional(),
				name: z.string().describe('成员名称').optional(),
				role: z.string().describe('成员角色').optional(),
				type: z.string().describe('成员的类型').optional(),
			})).describe('Members to remove'),
		}),
		response: z.looseObject({
			tasklist: z.looseObject({
				archive_msec: z.string().describe('清单归档时间戳(ms)').optional(),
				created_at: z.string().describe('清单创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				guid: z.string().describe('清单的全局唯一ID').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('清单协作人').optional(),
				name: z.string().describe('Tasklist name').optional(),
				owner: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('Tasklist owner').optional(),
				updated_at: z.string().describe('清单最后一次更新时间戳（ms)').optional(),
				url: z.string().describe('该清单分享的applink').optional(),
			}).describe('Updated tasklist').optional(),
		}),
	},
	'task.tasklists.tasks': {
		pathParams: z.strictObject({
			tasklist_guid: z.union([z.string(), z.number().transform(String)]).describe('GUID of the tasklist'),
		}),
		query: z.looseObject({
			completed: z.union([z.boolean(), z.stringbool()]).describe('Only return tasks with a specific completion status').optional(),
			created_from: z.string().describe('Task creation start timestamp (ms), inclusive').optional(),
			created_to: z.string().describe('Task creation end timestamp (ms), inclusive').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('The number of tasks in one page').optional(),
			page_token: z.string().describe('Page identifier').optional(),
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('Whether there are more items').optional(),
			items: z.array(z.looseObject({
				completed_at: z.string().describe('The timestamp (ms) of the task completion, 0 means not completed').optional(),
				due: z.looseObject({
					is_all_day: z.boolean().describe('Whether to due on a date').optional(),
					timestamp: z.string().describe('The timestamp of the due time/date in milliseconds since 1970-01-01 00:00:00 UTC').optional(),
				}).describe('Task due').optional(),
				guid: z.string().describe('Task GUID').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('Task member list').optional(),
				start: z.looseObject({
					is_all_day: z.boolean().describe('Whether to start on a date').optional(),
					timestamp: z.string().describe('The timestamp of the start time/date in milliseconds since 1970-01-01 00:00:00').optional(),
				}).describe('Task start time').optional(),
				subtask_count: z.number().int().describe('Number of subtasks').optional(),
				summary: z.string().describe('Task summary').optional(),
			})).describe('Task Summary Data').optional(),
			page_token: z.string().describe('用于获取下一页的分页标记，最后一页时发返回空').optional(),
		}),
	},
	'task.tasks.create': {
		query: z.looseObject({
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		body: z.looseObject({
			agent_task_progress: z.string().describe('智能体任务进度').optional(),
			agent_task_status: z.number().int().describe('智能体任务状态').optional(),
			client_token: z.string().describe('幂等token，如果填写则触发幂等行为').optional(),
			completed_at: z.string().describe('任务的完成时刻时间戳(ms)').optional(),
			custom_complete: z.looseObject({
				android: z.looseObject({
					href: z.string().describe('Customized completed jump url').optional(),
					tip: z.record(z.string(), z.unknown()).describe('Pop-up tip shown for custom completion').optional(),
				}).describe('custom completion configuration of pc(include mac and windows)').optional(),
				ios: z.looseObject({
					href: z.string().describe('Customized completed jump url').optional(),
					tip: z.record(z.string(), z.unknown()).describe('Pop-up tip shown for custom completion').optional(),
				}).describe('custom completion configuration of pc(include mac and windows)').optional(),
				pc: z.looseObject({
					href: z.string().describe('Customized completed jump url').optional(),
					tip: z.record(z.string(), z.unknown()).describe('Pop-up tip shown for custom completion').optional(),
				}).describe('custom completion configuration of pc(include mac and windows)').optional(),
			}).describe('If set, the task is designed as custom complete: when the user clicks Complete in the task center, the task is not comp…').optional(),
			custom_fields: z.array(z.looseObject({
				datetime_value: z.string().describe('日期类型自定义字段值，可以输入一个表示日期的以毫秒为单位的字符串').optional(),
				guid: z.string().describe('自定义字段guid'),
				member_value: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('人员类型的自定义字段值').optional(),
				multi_select_value: z.array(z.unknown()).describe('多选类型字段值，可以填写一个或多个本字段的option_guid').optional(),
				number_value: z.string().describe('数字类型的自定义字段值，填写一个合法数字的字符串表示，空字符串表示设为空').optional(),
				single_select_value: z.string().describe('单选类型字段值，填写一个字段选项的option_guid').optional(),
				text_value: z.string().describe('文本类型字段值').optional(),
			})).describe('Custom field values').optional(),
			description: z.string().describe('任务描述').optional(),
			docx_source: z.looseObject({
				block_id: z.string().describe('The document associated with the task block_id, requiring block_id to exist in the document corresponding to the token,…'),
				token: z.string().describe('The document token associated with the task, requiring: if using tenant_access_token request, the request robot has doc…'),
			}).describe('任务的新版云文档来源').optional(),
			due: z.looseObject({
				is_all_day: z.boolean().describe('Whether to due on a date').optional(),
				timestamp: z.string().describe('The timestamp of the due time/date in milliseconds since 1970-01-01 00:00:00 UTC').optional(),
			}).describe('Task due timestamp (ms)').optional(),
			extra: z.string().describe('调用者可以传入的任意附带到任务上的数据').optional(),
			is_milestone: z.boolean().describe('Is it a milestone tasks').optional(),
			members: z.array(z.looseObject({
				id: z.string().describe('Member ID'),
				name: z.string().describe('成员名称').optional(),
				role: z.string().describe('Member roles, which can be "assignee" or "follower"'),
				type: z.string().describe('成员的类型').optional(),
			})).describe('A list of task members, including assignees and followers').optional(),
			mode: z.number().int().describe('Task completion mode, 1: countersign tasks').optional(),
			origin: z.looseObject({
				href: z.looseObject({
					title: z.string().describe('link\'s title').optional(),
					url: z.string().describe('link\'s url').optional(),
				}).describe('Link to the source platform detail page associated with the task').optional(),
				platform_i18n_name: z.looseObject({
					de_de: z.string().describe('German').optional(),
					en_us: z.string().describe('English').optional(),
					es_es: z.string().describe('Spanish').optional(),
					fr_fr: z.string().describe('French').optional(),
					it_it: z.string().describe('Italian').optional(),
					ja_jp: z.string().describe('Japanese').optional(),
					ko_kr: z.string().describe('Korean').optional(),
					ru_ru: z.string().describe('Russian').optional(),
					th_th: z.string().describe('Thai').optional(),
					zh_cn: z.string().describe('Chinese').optional(),
					zh_hk: z.string().describe('Traditional Chinese').optional(),
					zh_tw: z.string().describe('Traditional Chinese').optional(),
				}).describe('The name of the task import source, used for display on the task center details page').optional(),
				refer_resources: z.array(z.looseObject({
					resource_id: z.string().describe('refer resource id，对应任务上的 refer_resource_ids').optional(),
					source_message: z.record(z.string(), z.unknown()).describe('OAPI 返回已解码后的消息 payload，包含 content 和 decoded_messages').optional(),
					type: z.string().describe('资源类型').optional(),
					unavailable_reason: z.string().describe('解码失败时返回原因').optional(),
				})).describe('任务来源关联资源').optional(),
			}).describe('Origin information of the third-party platform associated with the task').optional(),
			positive_reminders: z.array(z.looseObject({
				relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数'),
			})).describe('正数协议每日提醒').optional(),
			reminders: z.array(z.looseObject({
				relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数'),
			})).describe('任务提醒').optional(),
			repeat_rule: z.string().describe('如果设置，则该任务为“重复任务”').optional(),
			start: z.looseObject({
				is_all_day: z.boolean().describe('Whether to start on a date').optional(),
				timestamp: z.string().describe('The timestamp of the start time/date in milliseconds since 1970-01-01 00:00:00').optional(),
			}).describe('Task start time').optional(),
			summary: z.string().describe('Task summary'),
			tasklists: z.array(z.looseObject({
				section_guid: z.string().describe('guid of tasklist section').optional(),
				tasklist_guid: z.string().describe('guid of tasklist').optional(),
			})).describe('任务所在清单的信息').optional(),
			text_deliveries: z.array(z.unknown()).describe('智能体文本类交付物').optional(),
		}),
		response: z.looseObject({
			task: z.looseObject({
				agent_task_progress: z.string().describe('Agent task progress').optional(),
				agent_task_status: z.number().int().describe('Agent task status').optional(),
				assignee_related: z.array(z.looseObject({
					completed_at: z.string().describe('Completion timestamp (ms) of the assignee in a countersign task').optional(),
					id: z.string().describe('assignee\'s id').optional(),
				})).describe('任务执行者相关信息，如会签任务各执行者完成时间等').optional(),
				attachment_deliveries: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
					url: z.string().describe('附件的临时下载url，有效时间3分钟，且只允许调用3次进行附件下载').optional(),
				})).describe('Attachment delivery list').optional(),
				attachments: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
				})).describe('List of attachments for tasks').optional(),
				completed_at: z.string().describe('The completion time of the tasks timestamp (ms)').optional(),
				created_at: z.string().describe('任务创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				custom_complete: z.looseObject({
					android: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					ios: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					pc: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
				}).describe('Custom completion configuration of task').optional(),
				custom_fields: z.array(z.looseObject({
					datetime_value: z.string().describe('Datetime value for custom fields of date type').optional(),
					guid: z.string().describe('Field guid').optional(),
					member_value: z.array(z.unknown()).describe('The custom field value of member type can set the ids of one or more users (following the member format and only suppor…').optional(),
					multi_select_value: z.array(z.unknown()).describe('For multi-select type field values, one or more option_guids of this field can be filled').optional(),
					name: z.string().describe('Custom field name').optional(),
					number_value: z.string().describe('The value of a custom field of number type is filled with a string representation of a legal number').optional(),
					single_select_value: z.string().describe('Single-select value field').optional(),
					text_value: z.string().describe('Text value field').optional(),
					type: z.string().describe('Custom field types, support five types: "member", "datetime", "number", "single_select", and "multi_select"').optional(),
				})).describe('任务的自定义字段值').optional(),
				dependencies: z.array(z.looseObject({
					task_guid: z.string().describe('依赖任务的GUID').optional(),
					type: z.string().describe('依赖类型').optional(),
				})).describe('任务依赖').optional(),
				description: z.string().describe('Task descriptions').optional(),
				due: z.looseObject({
					is_all_day: z.boolean().describe('Whether to due on a date').optional(),
					timestamp: z.string().describe('The timestamp of the due time/date in milliseconds since 1970-01-01 00:00:00 UTC').optional(),
				}).describe('Task due').optional(),
				extra: z.string().describe('Any data that the caller can pass in attached to the tasks').optional(),
				guid: z.string().describe('任务guid，任务的唯一ID').optional(),
				is_milestone: z.boolean().describe('Whether is a milestone tasks or not').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('任务成员列表').optional(),
				mode: z.number().int().describe('The completion mode of the tasks').optional(),
				next_task_guid: z.string().describe('GUID of the next task of a repeating task').optional(),
				origin: z.looseObject({
					href: z.record(z.string(), z.unknown()).describe('Link to the source platform detail page associated with the task').optional(),
					platform_i18n_name: z.record(z.string(), z.unknown()).describe('The name of the task import source, used for display on the task center details page').optional(),
					refer_resources: z.array(z.unknown()).describe('任务来源关联资源').optional(),
				}).describe('Origin information of the third-party platform associated with the task').optional(),
				parent_task_guid: z.string().describe('如果当前任务为某个任务的子任务，返回父任务的guid').optional(),
				positive_reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('Positive task reminder list').optional(),
				reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('任务的提醒配置列表').optional(),
				repeat_rule: z.string().describe('Task repeat rule').optional(),
				source: z.number().int().describe('任务创建的来源').optional(),
				start: z.looseObject({
					is_all_day: z.boolean().describe('Whether to start on a date').optional(),
					timestamp: z.string().describe('The timestamp of the start time/date in milliseconds since 1970-01-01 00:00:00').optional(),
				}).describe('Task start time').optional(),
				status: z.string().describe('任务的状态，支持"todo"和"done"两种状态').optional(),
				subtask_count: z.number().int().describe('该任务的子任务的个数').optional(),
				summary: z.string().describe('Task summary').optional(),
				task_id: z.string().describe('任务界面上的代码').optional(),
				tasklists: z.array(z.looseObject({
					section_guid: z.string().describe('guid of tasklist section').optional(),
					tasklist_guid: z.string().describe('guid of tasklist').optional(),
				})).describe('任务所属清单的名字').optional(),
				text_deliveries: z.array(z.unknown()).describe('Text delivery list').optional(),
				updated_at: z.string().describe('任务最后一次更新的时间戳(ms)').optional(),
				url: z.string().describe('任务的分享链接').optional(),
			}).describe('Generated tasks').optional(),
		}),
	},
	'task.tasks.delete': {
		pathParams: z.strictObject({
			task_guid: z.union([z.string(), z.number().transform(String)]).describe('GUID of task to delete'),
		}),
	},
	'task.tasks.get': {
		pathParams: z.strictObject({
			task_guid: z.union([z.string(), z.number().transform(String)]).describe('GUID of task to get'),
		}),
		query: z.looseObject({
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		response: z.looseObject({
			task: z.looseObject({
				agent_task_progress: z.string().describe('Agent task progress').optional(),
				agent_task_status: z.number().int().describe('Agent task status').optional(),
				assignee_related: z.array(z.looseObject({
					completed_at: z.string().describe('Completion timestamp (ms) of the assignee in a countersign task').optional(),
					id: z.string().describe('assignee\'s id').optional(),
				})).describe('任务执行者相关信息，如会签任务各执行者完成时间等').optional(),
				attachment_deliveries: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
					url: z.string().describe('附件的临时下载url，有效时间3分钟，且只允许调用3次进行附件下载').optional(),
				})).describe('Attachment delivery list').optional(),
				attachments: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
				})).describe('List of attachments for tasks').optional(),
				completed_at: z.string().describe('The completion time of the tasks timestamp (ms)').optional(),
				created_at: z.string().describe('任务创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				custom_complete: z.looseObject({
					android: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					ios: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					pc: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
				}).describe('Custom completion configuration of task').optional(),
				custom_fields: z.array(z.looseObject({
					datetime_value: z.string().describe('Datetime value for custom fields of date type').optional(),
					guid: z.string().describe('Field guid').optional(),
					member_value: z.array(z.unknown()).describe('The custom field value of member type can set the ids of one or more users (following the member format and only suppor…').optional(),
					multi_select_value: z.array(z.unknown()).describe('For multi-select type field values, one or more option_guids of this field can be filled').optional(),
					name: z.string().describe('Custom field name').optional(),
					number_value: z.string().describe('The value of a custom field of number type is filled with a string representation of a legal number').optional(),
					single_select_value: z.string().describe('Single-select value field').optional(),
					text_value: z.string().describe('Text value field').optional(),
					type: z.string().describe('Custom field types, support five types: "member", "datetime", "number", "single_select", and "multi_select"').optional(),
				})).describe('任务的自定义字段值').optional(),
				dependencies: z.array(z.looseObject({
					task_guid: z.string().describe('依赖任务的GUID').optional(),
					type: z.string().describe('依赖类型').optional(),
				})).describe('任务依赖').optional(),
				description: z.string().describe('Task descriptions').optional(),
				due: z.looseObject({
					is_all_day: z.boolean().describe('Whether to due on a date').optional(),
					timestamp: z.string().describe('The timestamp of the due time/date in milliseconds since 1970-01-01 00:00:00 UTC').optional(),
				}).describe('Task due').optional(),
				extra: z.string().describe('Any data that the caller can pass in attached to the tasks').optional(),
				guid: z.string().describe('任务guid，任务的唯一ID').optional(),
				is_milestone: z.boolean().describe('Whether is a milestone tasks or not').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('任务成员列表').optional(),
				mode: z.number().int().describe('The completion mode of the tasks').optional(),
				next_task_guid: z.string().describe('GUID of the next task of a repeating task').optional(),
				origin: z.looseObject({
					href: z.record(z.string(), z.unknown()).describe('Link to the source platform detail page associated with the task').optional(),
					platform_i18n_name: z.record(z.string(), z.unknown()).describe('The name of the task import source, used for display on the task center details page').optional(),
					refer_resources: z.array(z.unknown()).describe('任务来源关联资源').optional(),
				}).describe('Origin information of the third-party platform associated with the task').optional(),
				parent_task_guid: z.string().describe('如果当前任务为某个任务的子任务，返回父任务的guid').optional(),
				positive_reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('Positive task reminder list').optional(),
				reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('任务的提醒配置列表').optional(),
				repeat_rule: z.string().describe('Task repeat rule').optional(),
				source: z.number().int().describe('任务创建的来源').optional(),
				start: z.looseObject({
					is_all_day: z.boolean().describe('Whether to start on a date').optional(),
					timestamp: z.string().describe('The timestamp of the start time/date in milliseconds since 1970-01-01 00:00:00').optional(),
				}).describe('Task start time').optional(),
				status: z.string().describe('任务的状态，支持"todo"和"done"两种状态').optional(),
				subtask_count: z.number().int().describe('该任务的子任务的个数').optional(),
				summary: z.string().describe('Task summary').optional(),
				task_id: z.string().describe('任务界面上的代码').optional(),
				tasklists: z.array(z.looseObject({
					section_guid: z.string().describe('guid of tasklist section').optional(),
					tasklist_guid: z.string().describe('guid of tasklist').optional(),
				})).describe('任务所属清单的名字').optional(),
				text_deliveries: z.array(z.unknown()).describe('Text delivery list').optional(),
				updated_at: z.string().describe('任务最后一次更新的时间戳(ms)').optional(),
				url: z.string().describe('任务的分享链接').optional(),
			}).describe('Task details').optional(),
		}),
	},
	'task.tasks.list': {
		query: z.looseObject({
			agent_task_status: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('智能体任务状态，优先使用completed字段，如果要查细分状态，再使用agent_task_status').optional(),
			completed: z.union([z.boolean(), z.stringbool()]).describe('Whether to filter by task completion').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('Number of tasks per page').optional(),
			page_token: z.string().describe('Page identifier').optional(),
			type: z.string().describe('The type of column task currently only supports "my_tasks", that is, "Owned" tasks').optional(),
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('Whether there are more items').optional(),
			items: z.array(z.looseObject({
				agent_task_progress: z.string().describe('Agent task progress').optional(),
				agent_task_status: z.number().int().describe('Agent task status').optional(),
				assignee_related: z.array(z.looseObject({
					completed_at: z.string().describe('Completion timestamp (ms) of the assignee in a countersign task').optional(),
					id: z.string().describe('assignee\'s id').optional(),
				})).describe('任务执行者相关信息，如会签任务各执行者完成时间等').optional(),
				attachment_deliveries: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
					url: z.string().describe('附件的临时下载url，有效时间3分钟，且只允许调用3次进行附件下载').optional(),
				})).describe('Attachment delivery list').optional(),
				attachments: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
				})).describe('List of attachments for tasks').optional(),
				completed_at: z.string().describe('The completion time of the tasks timestamp (ms)').optional(),
				created_at: z.string().describe('任务创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				custom_complete: z.looseObject({
					android: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					ios: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					pc: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
				}).describe('Custom completion configuration of task').optional(),
				custom_fields: z.array(z.looseObject({
					datetime_value: z.string().describe('Datetime value for custom fields of date type').optional(),
					guid: z.string().describe('Field guid').optional(),
					member_value: z.array(z.unknown()).describe('The custom field value of member type can set the ids of one or more users (following the member format and only suppor…').optional(),
					multi_select_value: z.array(z.unknown()).describe('For multi-select type field values, one or more option_guids of this field can be filled').optional(),
					name: z.string().describe('Custom field name').optional(),
					number_value: z.string().describe('The value of a custom field of number type is filled with a string representation of a legal number').optional(),
					single_select_value: z.string().describe('Single-select value field').optional(),
					text_value: z.string().describe('Text value field').optional(),
					type: z.string().describe('Custom field types, support five types: "member", "datetime", "number", "single_select", and "multi_select"').optional(),
				})).describe('任务的自定义字段值').optional(),
				dependencies: z.array(z.looseObject({
					task_guid: z.string().describe('依赖任务的GUID').optional(),
					type: z.string().describe('依赖类型').optional(),
				})).describe('任务依赖').optional(),
				description: z.string().describe('Task descriptions').optional(),
				due: z.looseObject({
					is_all_day: z.boolean().describe('Whether to due on a date').optional(),
					timestamp: z.string().describe('The timestamp of the due time/date in milliseconds since 1970-01-01 00:00:00 UTC').optional(),
				}).describe('Task due').optional(),
				extra: z.string().describe('Any data that the caller can pass in attached to the tasks').optional(),
				guid: z.string().describe('任务guid，任务的唯一ID').optional(),
				is_milestone: z.boolean().describe('Whether is a milestone tasks or not').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('任务成员列表').optional(),
				mode: z.number().int().describe('The completion mode of the tasks').optional(),
				next_task_guid: z.string().describe('GUID of the next task of a repeating task').optional(),
				origin: z.looseObject({
					href: z.record(z.string(), z.unknown()).describe('Link to the source platform detail page associated with the task').optional(),
					platform_i18n_name: z.record(z.string(), z.unknown()).describe('The name of the task import source, used for display on the task center details page').optional(),
					refer_resources: z.array(z.unknown()).describe('任务来源关联资源').optional(),
				}).describe('Origin information of the third-party platform associated with the task').optional(),
				parent_task_guid: z.string().describe('如果当前任务为某个任务的子任务，返回父任务的guid').optional(),
				positive_reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('Positive task reminder list').optional(),
				reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('任务的提醒配置列表').optional(),
				repeat_rule: z.string().describe('Task repeat rule').optional(),
				source: z.number().int().describe('任务创建的来源').optional(),
				start: z.looseObject({
					is_all_day: z.boolean().describe('Whether to start on a date').optional(),
					timestamp: z.string().describe('The timestamp of the start time/date in milliseconds since 1970-01-01 00:00:00').optional(),
				}).describe('Task start time').optional(),
				status: z.string().describe('任务的状态，支持"todo"和"done"两种状态').optional(),
				subtask_count: z.number().int().describe('该任务的子任务的个数').optional(),
				summary: z.string().describe('Task summary').optional(),
				task_id: z.string().describe('任务界面上的代码').optional(),
				tasklists: z.array(z.looseObject({
					section_guid: z.string().describe('guid of tasklist section').optional(),
					tasklist_guid: z.string().describe('guid of tasklist').optional(),
				})).describe('任务所属清单的名字').optional(),
				text_deliveries: z.array(z.unknown()).describe('Text delivery list').optional(),
				updated_at: z.string().describe('任务最后一次更新的时间戳(ms)').optional(),
				url: z.string().describe('任务的分享链接').optional(),
			})).describe('List of tasks returned').optional(),
			page_token: z.string().describe('Page identifier, when has_more is true, a new page_token will also be returned').optional(),
		}),
	},
	'task.tasks.patch': {
		pathParams: z.strictObject({
			task_guid: z.union([z.string(), z.number().transform(String)]).describe('GUID of task to update'),
		}),
		query: z.looseObject({
			user_id_type: z.string().describe('表示user的ID的类型，支持open_id, user_id, union_id').optional(),
		}),
		body: z.looseObject({
			task: z.looseObject({
				agent_task_progress: z.string().describe('智能体任务进度').optional(),
				agent_task_status: z.number().int().describe('智能体任务状态').optional(),
				completed_at: z.string().describe('任务的完成时刻时间戳(ms)').optional(),
				custom_complete: z.looseObject({
					android: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					ios: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					pc: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
				}).describe('If set, the task is designed as custom complete: when the user clicks Complete in the task center, the task is not comp…').optional(),
				custom_fields: z.array(z.looseObject({
					datetime_value: z.string().describe('日期类型自定义字段值，可以输入一个表示日期的以毫秒为单位的字符串').optional(),
					guid: z.string().describe('自定义字段guid'),
					member_value: z.array(z.unknown()).describe('人员类型的自定义字段值').optional(),
					multi_select_value: z.array(z.unknown()).describe('多选类型字段值，可以填写一个或多个本字段的option_guid').optional(),
					number_value: z.string().describe('数字类型的自定义字段值，填写一个合法数字的字符串表示，空字符串表示设为空').optional(),
					single_select_value: z.string().describe('单选类型字段值，填写一个字段选项的option_guid').optional(),
					text_value: z.string().describe('文本类型字段值').optional(),
				})).describe('Custom field values').optional(),
				description: z.string().describe('任务描述').optional(),
				due: z.looseObject({
					is_all_day: z.boolean().describe('Whether to due on a date').optional(),
					timestamp: z.string().describe('The timestamp of the due time/date in milliseconds since 1970-01-01 00:00:00 UTC').optional(),
				}).describe('Task due timestamp (ms)').optional(),
				extra: z.string().describe('调用者可以传入的任意附带到任务上的数据').optional(),
				is_milestone: z.boolean().describe('是否是里程碑任务').optional(),
				mode: z.number().int().describe('任务的完成模式').optional(),
				positive_reminders: z.array(z.looseObject({
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数'),
				})).describe('正数协议每日提醒').optional(),
				repeat_rule: z.string().describe('如果设置，则该任务为“重复任务”').optional(),
				start: z.looseObject({
					is_all_day: z.boolean().describe('Whether to start on a date').optional(),
					timestamp: z.string().describe('The timestamp of the start time/date in milliseconds since 1970-01-01 00:00:00').optional(),
				}).describe('Task start time').optional(),
				summary: z.string().describe('任务标题').optional(),
				text_deliveries: z.array(z.unknown()).describe('智能体文本类交付物').optional(),
			}).describe('To update the tasks data, just set the field that appears in the `update_fields`').optional(),
			update_fields: z.array(z.unknown()).describe('Fields to modify'),
		}),
		response: z.looseObject({
			task: z.looseObject({
				agent_task_progress: z.string().describe('Agent task progress').optional(),
				agent_task_status: z.number().int().describe('Agent task status').optional(),
				assignee_related: z.array(z.looseObject({
					completed_at: z.string().describe('Completion timestamp (ms) of the assignee in a countersign task').optional(),
					id: z.string().describe('assignee\'s id').optional(),
				})).describe('任务执行者相关信息，如会签任务各执行者完成时间等').optional(),
				attachment_deliveries: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
					url: z.string().describe('附件的临时下载url，有效时间3分钟，且只允许调用3次进行附件下载').optional(),
				})).describe('Attachment delivery list').optional(),
				attachments: z.array(z.looseObject({
					file_token: z.string().describe('附件在云文档系统中的token').optional(),
					guid: z.string().describe('附件guid').optional(),
					is_cover: z.boolean().describe('是否是封面图').optional(),
					name: z.string().describe('附件名').optional(),
					resource: z.record(z.string(), z.unknown()).describe('Resource to which the attachment belongs to').optional(),
					size: z.number().int().describe('附件的字节大小').optional(),
					uploaded_at: z.string().describe('上传时间戳(ms)').optional(),
					uploader: z.record(z.string(), z.unknown()).describe('清单所有者').optional(),
				})).describe('List of attachments for tasks').optional(),
				completed_at: z.string().describe('The completion time of the tasks timestamp (ms)').optional(),
				created_at: z.string().describe('任务创建时间戳(ms)').optional(),
				creator: z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				}).describe('清单所有者').optional(),
				custom_complete: z.looseObject({
					android: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					ios: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
					pc: z.record(z.string(), z.unknown()).describe('custom completion configuration of pc(include mac and windows)').optional(),
				}).describe('Custom completion configuration of task').optional(),
				custom_fields: z.array(z.looseObject({
					datetime_value: z.string().describe('Datetime value for custom fields of date type').optional(),
					guid: z.string().describe('Field guid').optional(),
					member_value: z.array(z.unknown()).describe('The custom field value of member type can set the ids of one or more users (following the member format and only suppor…').optional(),
					multi_select_value: z.array(z.unknown()).describe('For multi-select type field values, one or more option_guids of this field can be filled').optional(),
					name: z.string().describe('Custom field name').optional(),
					number_value: z.string().describe('The value of a custom field of number type is filled with a string representation of a legal number').optional(),
					single_select_value: z.string().describe('Single-select value field').optional(),
					text_value: z.string().describe('Text value field').optional(),
					type: z.string().describe('Custom field types, support five types: "member", "datetime", "number", "single_select", and "multi_select"').optional(),
				})).describe('任务的自定义字段值').optional(),
				dependencies: z.array(z.looseObject({
					task_guid: z.string().describe('依赖任务的GUID').optional(),
					type: z.string().describe('依赖类型').optional(),
				})).describe('任务依赖').optional(),
				description: z.string().describe('Task descriptions').optional(),
				due: z.looseObject({
					is_all_day: z.boolean().describe('Whether to due on a date').optional(),
					timestamp: z.string().describe('The timestamp of the due time/date in milliseconds since 1970-01-01 00:00:00 UTC').optional(),
				}).describe('Task due').optional(),
				extra: z.string().describe('Any data that the caller can pass in attached to the tasks').optional(),
				guid: z.string().describe('任务guid，任务的唯一ID').optional(),
				is_milestone: z.boolean().describe('Whether is a milestone tasks or not').optional(),
				members: z.array(z.looseObject({
					id: z.string().describe('表示member的id').optional(),
					name: z.string().describe('成员名称').optional(),
					role: z.string().describe('成员角色').optional(),
					type: z.string().describe('成员的类型').optional(),
				})).describe('任务成员列表').optional(),
				mode: z.number().int().describe('The completion mode of the tasks').optional(),
				next_task_guid: z.string().describe('GUID of the next task of a repeating task').optional(),
				origin: z.looseObject({
					href: z.record(z.string(), z.unknown()).describe('Link to the source platform detail page associated with the task').optional(),
					platform_i18n_name: z.record(z.string(), z.unknown()).describe('The name of the task import source, used for display on the task center details page').optional(),
					refer_resources: z.array(z.unknown()).describe('任务来源关联资源').optional(),
				}).describe('Origin information of the third-party platform associated with the task').optional(),
				parent_task_guid: z.string().describe('如果当前任务为某个任务的子任务，返回父任务的guid').optional(),
				positive_reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('Positive task reminder list').optional(),
				reminders: z.array(z.looseObject({
					id: z.string().describe('提醒时间设置的 ID').optional(),
					relative_fire_minute: z.number().int().describe('相对于截止时间的提醒时间分钟数').optional(),
				})).describe('任务的提醒配置列表').optional(),
				repeat_rule: z.string().describe('Task repeat rule').optional(),
				source: z.number().int().describe('任务创建的来源').optional(),
				start: z.looseObject({
					is_all_day: z.boolean().describe('Whether to start on a date').optional(),
					timestamp: z.string().describe('The timestamp of the start time/date in milliseconds since 1970-01-01 00:00:00').optional(),
				}).describe('Task start time').optional(),
				status: z.string().describe('任务的状态，支持"todo"和"done"两种状态').optional(),
				subtask_count: z.number().int().describe('该任务的子任务的个数').optional(),
				summary: z.string().describe('Task summary').optional(),
				task_id: z.string().describe('任务界面上的代码').optional(),
				tasklists: z.array(z.looseObject({
					section_guid: z.string().describe('guid of tasklist section').optional(),
					tasklist_guid: z.string().describe('guid of tasklist').optional(),
				})).describe('任务所属清单的名字').optional(),
				text_deliveries: z.array(z.unknown()).describe('Text delivery list').optional(),
				updated_at: z.string().describe('任务最后一次更新的时间戳(ms)').optional(),
				url: z.string().describe('任务的分享链接').optional(),
			}).describe('Updated tasks').optional(),
		}),
	},
} satisfies Record<string, FeishuApiSchemas>;
