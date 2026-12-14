// Generated from larksuite/cli internal/registry/catalog @ b2b43630c560b00b5634e5614826801a94e1ae40 (MIT License, Copyright (c) 2026 Lark Technologies Pte. Ltd.). Do not edit.
// Regenerate: FEISHU_OPENAPI_CATALOG=<internal/registry/catalog> FEISHU_OPENAPI_COMMIT=<sha> node --import tsx packages/wener-client/scripts/generate-feishu-openapi.ts
import { z } from 'zod';
import type { FeishuApiSchemas } from '../types';

export const FeishuApiApproval = {
	'approval.approvals.get': {
		pathParams: z.strictObject({
			approval_code: z.union([z.string(), z.number().transform(String)]).describe('审批定义 Code'),
		}),
		query: z.looseObject({
			locale: z.enum(['zh-CN', 'en-US', 'ja-JP', 'zh-HK', 'zh-TW', 'de-DE', 'es-ES', 'fr-FR', 'id-ID', 'it-IT', 'ko-KR', 'pt-BR', 'th-TH', 'vi-VN', 'ms-MY', 'ru-RU']).describe('语言可选值').optional(),
		}),
		response: z.looseObject({
			approval_name: z.string().describe('审批名称').optional(),
			form: z.string().describe('表单定义快照，JSON 字符串，可作为创建审批实例时 form 参数的来源').optional(),
			node_list: z.array(z.looseObject({
				approver_chosen_multi: z.boolean().describe('是否支持多选：true 表示该节点允许传入多个审批人 open_id').optional(),
				approver_chosen_range: z.array(z.looseObject({
					approver_range_ids: z.array(z.unknown()).describe('Resource ID.;- approver_range_type value is 0, the parameter is empty.;- approver_range_type value is 1, the value of t…').optional(),
					approver_range_type: z.number().int().describe('specified range').optional(),
				})).describe('发起人自选范围，可用于约束节点审批人的候选范围').optional(),
				custom_node_id: z.string().describe('节点自定义 ID，如果没有设置则不返回').optional(),
				name: z.string().describe('节点名称').optional(),
				need_approver: z.boolean().describe('是否需要发起人自选审批人').optional(),
				node_id: z.string().describe('节点 ID，可作为创建审批实例时节点参数中的 key').optional(),
				node_type: z.string().describe('审批方式').optional(),
				require_signature: z.boolean().describe('是否签名').optional(),
			})).describe('流程节点信息列表，可作为创建审批实例时节点相关参数的来源').optional(),
		}),
	},
	'approval.approvals.search': {
		body: z.looseObject({
			keyword: z.string().describe('Keywords used to search for approval definitions').optional(),
			locale: z.string().describe('language type').optional(),
			page_size: z.number().int().describe('paging size').optional(),
			page_token: z.string().describe('分页标记，第一次请求不填，表示从头开始遍历').optional(),
		}),
		response: z.looseObject({
			approvals: z.array(z.looseObject({
				approval_code: z.string().describe('Approval Definition Code').optional(),
				approval_name: z.string().describe('approval definition name').optional(),
				create_link: z.string().describe('The bill of lading link can be used to initiate approval').optional(),
				description: z.string().describe('Approval Definition Description').optional(),
				is_external: z.boolean().describe('Whether a three-way definition').optional(),
			})).describe('An approval definition list can be initiated').optional(),
			has_more: z.boolean().describe('还有更多数据').optional(),
			page_token: z.string().describe('分页标记').optional(),
		}),
	},
	'approval.instances.cancel': {
		body: z.looseObject({
			instance_code: z.string().describe('Approval instance Code, which can be obtained by querying the task list interface'),
		}),
	},
	'approval.instances.cc': {
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id', 'user_key']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		body: z.looseObject({
			cc_user_ids: z.array(z.unknown()).describe('List of user IDs of the CC recipients'),
			comment: z.string().describe('CC message, no more than 500 characters').optional(),
			instance_code: z.string().describe('Approval instance Code, which can be obtained through the task list interface'),
		}),
	},
	'approval.instances.create': {
		body: z.looseObject({
			approval_code: z.string().describe('审批定义 Code'),
			form: z.string().describe('填写的审批表单控件值，JSON 数组，传值时需要压缩转义为字符串').optional(),
			node_approver_list: z.array(z.looseObject({
				key: z.string().describe('节点参数 key，可填写审批定义详情中返回的 custom_node_id 或 node_id').optional(),
				value: z.array(z.unknown()).describe('审批人 open_id 列表').optional(),
			})).describe('用于填写节点审批人').optional(),
			node_cc_list: z.array(z.looseObject({
				key: z.string().describe('节点参数 key，可填写审批定义详情中返回的 custom_node_id 或 node_id').optional(),
				value: z.array(z.unknown()).describe('抄送人 open_id 列表').optional(),
			})).describe('用于填写节点抄送人').optional(),
			uuid: z.string().describe('审批实例 uuid，用于幂等操作，单个企业内的唯一 key').optional(),
		}),
		response: z.looseObject({
			instance_code: z.string().describe('审批实例 Code').optional(),
			instance_link: z.string().describe('审批实例链接').optional(),
		}),
	},
	'approval.instances.get': {
		query: z.looseObject({
			instance_code: z.string().describe('Approval instance code, obtained through the approval task list'),
			locale: z.enum(['zh-CN', 'en-US', 'ja-JP', 'zh-HK', 'zh-TW', 'de-DE', 'es-ES', 'fr-FR', 'id-ID', 'it-IT', 'ko-KR', 'pt-BR', 'th-TH', 'vi-VN', 'ms-MY', 'ru-RU']).describe('Language, default to zh-CN').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id', 'user_key']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		response: z.looseObject({
			comments: z.array(z.looseObject({
				comment: z.string().describe('Comment content').optional(),
				create_time: z.string().describe('The time of the comment, in milliseconds timestamp').optional(),
				files: z.array(z.looseObject({
					file_size: z.number().int().describe('Attachment size, in bytes').optional(),
					title: z.string().describe('Attachment title').optional(),
					type: z.string().describe('Attachment type:').optional(),
					url: z.string().describe('Resource path').optional(),
				})).describe('Comment attachments').optional(),
				id: z.string().describe('Comment id').optional(),
				user_id: z.string().describe('The user_id of the user who posted the comment').optional(),
			})).describe('List of comments').optional(),
			current_nodes: z.array(z.looseObject({
				approvers: z.array(z.looseObject({
					task_id: z.string().describe('Approval task ID').optional(),
					user_id: z.string().describe('User corresponding to the approval task ID').optional(),
				})).describe('Current node approver').optional(),
				node_id: z.string().describe('node id').optional(),
				node_name: z.string().describe('node name').optional(),
				type: z.string().describe('Current Node Approval Method').optional(),
			})).describe('current nod').optional(),
			definition_code: z.string().describe('Approval definition code').optional(),
			definition_name: z.string().describe('approval title').optional(),
			department_id: z.string().describe('The department of user that initiated the approval').optional(),
			end_time: z.string().describe('Approval completion time, not completed is 0').optional(),
			form: z.string().describe('json string, value of the form').optional(),
			instance_code: z.string().describe('Approval Instance Code').optional(),
			operation_records: z.array(z.looseObject({
				cc_user_ids: z.array(z.unknown()).describe('List of Cc user id, which contains user_ids').optional(),
				comment: z.string().describe('Reason').optional(),
				create_time: z.string().describe('Occurrence time, in milliseconds timestamp').optional(),
				files: z.array(z.looseObject({
					file_size: z.number().int().describe('Attachment size, in bytes').optional(),
					title: z.string().describe('Attachment title').optional(),
					type: z.string().describe('Attachment type:').optional(),
					url: z.string().describe('Resource path').optional(),
				})).describe('Approval attachments').optional(),
				node_id: z.string().describe('Generate the node id of the task').optional(),
				task_id: z.string().describe('task_id for generating dynamic associations').optional(),
				type: z.string().describe('Dynamic type').optional(),
				user_id: z.string().describe('User who generated the dynamic, user_id').optional(),
			})).describe('Approval dynamic').optional(),
			reverted: z.boolean().describe('Whether the document has been revoked').optional(),
			serial_number: z.string().describe('instance number').optional(),
			start_time: z.string().describe('approval creation time').optional(),
			status: z.string().describe('instance status').optional(),
			tasks: z.array(z.looseObject({
				end_time: z.string().describe('The completion time of the approval task, in milliseconds timestamp').optional(),
				id: z.string().describe('task id').optional(),
				node_id: z.string().describe('task\'s node ID').optional(),
				node_name: z.string().describe('task\'s node name').optional(),
				start_time: z.string().describe('The start time of the approval task, in milliseconds timestamp').optional(),
				status: z.string().describe('instance status').optional(),
				type: z.string().describe('Approval Method').optional(),
				user_id: z.string().describe('The approver\'s user ID, empty when automatically approving or rejecting').optional(),
			})).describe('task list').optional(),
			user_id: z.string().describe('Initiating approval user').optional(),
		}),
	},
	'approval.instances.initiated': {
		query: z.looseObject({
			definition_code: z.string().describe('Approval Definition Code, corresponding to the definition_code of the return value, and approval_code the same concept…').optional(),
			end_timestamp: z.string().describe('按发起时间查询单据，时间范围的结束区间时间戳，精确到秒').optional(),
			keyword: z.string().describe('搜索关键词').optional(),
			locale: z.enum(['zh-CN', 'en-US', 'ja-JP']).describe('Language, default to zh-CN').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('Page size, default 100, controlled between 1 and 100').optional(),
			page_token: z.string().describe('分页标记，第一次请求不填，表示从头开始遍历').optional(),
			start_timestamp: z.string().describe('按发起时间查询单据，时间范围的开始区间时间戳，精确到秒').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id', 'user_key']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		response: z.looseObject({
			count: z.number().int().describe('List count, only returned on the first page of the page, 99 will be returned when there are 100 tasks or more').optional(),
			has_more: z.boolean().describe('是否有更多任务可供拉取').optional(),
			instances: z.array(z.looseObject({
				definition_code: z.string().describe('Approval Definition Code').optional(),
				definition_group_id: z.string().describe('Approval Definition Packet ID').optional(),
				definition_group_name: z.string().describe('Approval definition group name').optional(),
				definition_name: z.string().describe('approval definition name').optional(),
				initiator: z.string().describe('Promoter ID').optional(),
				initiator_name: z.string().describe('Promoter name').optional(),
				instance_code: z.string().describe('Approval Instance Code').optional(),
				instance_external_id: z.string().describe('The three-party approval instance ID, only the third-party approval instance exists in this field, and it needs to be u…').optional(),
				instance_status: z.string().describe('Approval instance status').optional(),
				link: z.string().describe('The three-party approval jump link is used to jump back to the three-party approval system to view the document details').optional(),
				summaries: z.array(z.looseObject({
					key: z.string().describe('Field key').optional(),
					value: z.string().describe('Field value').optional(),
				})).describe('abstract').optional(),
			})).describe('task list').optional(),
			page_token: z.string().describe('翻页 Token').optional(),
		}),
	},
	'approval.tasks.add_sign': {
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id', 'user_key']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		body: z.looseObject({
			add_sign_type: z.union([z.literal(1), z.literal(2), z.literal(3)]).describe('1/2/3 stand for Pre-approver/post-approver/and sign'),
			add_sign_user_ids: z.array(z.unknown()).describe('ID of the user to add as an approver'),
			approval_method: z.union([z.literal(1), z.literal(2), z.literal(3)]).describe('It is only required to fill in the pre-approver and post-approver, 1/2 represents or sign/countersign respectively').optional(),
			comment: z.string().describe('Approval comments, controlled within 500 characters').optional(),
			instance_code: z.string().describe('Approval instance code, obtained through the approval task list'),
			task_id: z.string().describe('Task id, obtained through the approval task list'),
		}),
	},
	'approval.tasks.approve': {
		body: z.looseObject({
			comment: z.string().describe('approval comment').optional(),
			form: z.string().describe('Form data does not need to be passed by default').optional(),
			instance_code: z.string().describe('Approval instance Code, which can be obtained through the relevant interface of the approval list'),
			task_id: z.string().describe('The approval task ID can be obtained through the relevant interface of the approval list'),
		}),
	},
	'approval.tasks.query': {
		query: z.looseObject({
			definition_code: z.string().describe('Approval Definition Code, corresponding to the definition_code of the return value, and approval_code the same concept…').optional(),
			end_timestamp: z.string().describe('按时间查询任务，时间范围的结束区间时间戳，精确到秒').optional(),
			keyword: z.string().describe('搜索关键词').optional(),
			locale: z.enum(['zh-CN', 'en-US', 'ja-JP']).describe('Language, default to zh-CN').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('Page size, the default value is 100, and the limit is between 1 and 100').optional(),
			page_token: z.string().describe('分页标记，第一次请求不填，表示从头开始遍历').optional(),
			start_timestamp: z.string().describe('按时间查询任务，时间范围的开始区间时间戳，精确到秒').optional(),
			topic: z.enum(['1', '2', '17', '18']).describe('The task grouping topics that need to be queried, such as "to-do", "done", etc'),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id', 'user_key']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		response: z.looseObject({
			count: z.number().int().describe('List count, only returned on the first page of the pagination, 99 will be returned when there are 100 tasks or more').optional(),
			has_more: z.boolean().describe('是否有更多任务可供拉取').optional(),
			page_token: z.string().describe('翻页 Token').optional(),
			tasks: z.array(z.looseObject({
				definition_code: z.string().describe('Approval Definition Code').optional(),
				definition_group_id: z.string().describe('Approval Definition Packet ID').optional(),
				definition_group_name: z.string().describe('Approval definition group name').optional(),
				definition_name: z.string().describe('approval definition name').optional(),
				initiator: z.string().describe('Promoter ID').optional(),
				initiator_name: z.string().describe('Promoter name').optional(),
				instance_code: z.string().describe('Approval Instance Code').optional(),
				instance_external_id: z.string().describe('The three-party approval instance ID, only the third-party approval instance exists in this field, and it needs to be u…').optional(),
				instance_status: z.string().describe('Approval instance status').optional(),
				link: z.string().describe('The three-party approval jump link is used to jump back to the three-party approval system to view the document details').optional(),
				status: z.string().describe('task status').optional(),
				summaries: z.array(z.looseObject({
					key: z.string().describe('Field key').optional(),
					value: z.string().describe('Field value').optional(),
				})).describe('abstract').optional(),
				support_api_operate: z.boolean().describe('Whether to support agreeing or rejecting tasks through the API interface').optional(),
				task_external_id: z.string().describe('Tripartite task ID, this field exists only for third-party approval tasks, and needs to be unique within the current ap…').optional(),
				task_id: z.string().describe('Task ID, globally unique').optional(),
				title: z.string().describe('task title').optional(),
				topic: z.string().describe('The task group to which the task belongs, such as "to-do", "done", etc').optional(),
				user_id: z.string().describe('The user ID to which the task belongs').optional(),
			})).describe('task list').optional(),
		}),
	},
	'approval.tasks.reject': {
		body: z.looseObject({
			comment: z.string().describe('Approval comments should be limited to 500 characters').optional(),
			instance_code: z.string().describe('Approval instance Code, which can be obtained through the query task list interface'),
			task_id: z.string().describe('The approval task ID can be obtained by querying the task list interface'),
		}),
	},
	'approval.tasks.remind': {
		body: z.looseObject({
			comment: z.string().describe('Comments should be limited to 500 characters').optional(),
			instance_code: z.string().describe('Approval instance Code, which can be obtained through the "Get a single approval instance details interface", is the sa…'),
			task_ids: z.array(z.unknown()).describe('The urged task ID is obtained through the "Get individual approval instance details interface"'),
		}),
	},
	'approval.tasks.rollback': {
		body: z.looseObject({
			comment: z.string().describe('Approval comments are limited to 500 characters').optional(),
			instance_code: z.string().describe('Approval instance code, obtained through the approval task list'),
			node_ids: z.array(z.unknown()).describe('Node id, originating node id is START'),
			task_id: z.string().describe('Task id, obtained through the approval task list'),
		}),
	},
	'approval.tasks.transfer': {
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id', 'user_key']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		body: z.looseObject({
			comment: z.string().describe('Approval comments, no more than 500 characters').optional(),
			instance_code: z.string().describe('Approval instance Code, which can be obtained by querying the approval list interface'),
			task_id: z.string().describe('The approval task ID can be obtained by querying the approval list interface'),
			transfer_user_id: z.string().describe('User ID of the person being transferred, consistent with user_id_type type'),
		}),
	},
} satisfies Record<string, FeishuApiSchemas>;
