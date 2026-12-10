// Generated from larksuite/cli internal/registry/catalog @ b2b43630c560b00b5634e5614826801a94e1ae40 (MIT License, Copyright (c) 2026 Lark Technologies Pte. Ltd.). Do not edit.
// Regenerate: FEISHU_OPENAPI_CATALOG=<internal/registry/catalog> FEISHU_OPENAPI_COMMIT=<sha> node --import tsx packages/wener-client/scripts/generate-feishu-openapi.ts
import { z } from 'zod';
import type { FeishuApiSchemas } from '../types';

export const FeishuApiDrive = {
	'drive.file.comment.reply.reactions.update_reaction': {
		pathParams: z.strictObject({
			file_token: z.union([z.string(), z.number().transform(String)]).describe('The unique identifier token of the file, used to locate the target file'),
		}),
		query: z.looseObject({
			file_type: z.string().describe('File type, used to distinguish different types of cloud documents'),
		}),
		body: z.looseObject({
			action: z.enum(['add', 'delete']).describe('Operation Type'),
			reaction_type: z.string().describe('Reaction Type'),
			reply_id: z.string().describe('Reply ID'),
		}),
	},
	'drive.file.comment.replys.create': {
		pathParams: z.strictObject({
			comment_id: z.union([z.string(), z.number().transform(String)]).describe('Comment ID'),
			file_token: z.union([z.string(), z.number().transform(String)]).describe('Document Token'),
		}),
		query: z.looseObject({
			file_type: z.enum(['doc', 'sheet', 'file', 'docx', 'slides', 'bitable', 'apps']).describe('Type of the document'),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		body: z.looseObject({
			content: z.looseObject({
				elements: z.array(z.looseObject({
					docs_link: z.record(z.string(), z.unknown()).describe('云文档链接').optional(),
					person: z.record(z.string(), z.unknown()).describe('Contact').optional(),
					text_run: z.record(z.string(), z.unknown()).describe('文本内容').optional(),
					type: z.enum(['text_run', 'docs_link', 'person']).describe('回复内容的元素类型'),
				})).describe('Element list of reply content'),
			}).describe('Reply content'),
			extra: z.string().describe('额外信息').optional(),
		}),
		response: z.looseObject({
			content: z.looseObject({
				elements: z.array(z.looseObject({
					docs_link: z.record(z.string(), z.unknown()).describe('云文档链接').optional(),
					person: z.record(z.string(), z.unknown()).describe('Contact').optional(),
					text_run: z.record(z.string(), z.unknown()).describe('文本内容').optional(),
					type: z.string().describe('回复内容的元素类型').optional(),
				})).describe('Element list of reply content').optional(),
			}).describe('Reply content').optional(),
			create_time: z.number().int().describe('Creation time(Unit: seconds)').optional(),
			extra: z.looseObject({
				image_list: z.array(z.unknown()).describe('Image token list').optional(),
			}).describe('Store other type replies item').optional(),
			reactions: z.array(z.looseObject({
				ahead_users: z.array(z.unknown()).describe('Used to prioritize the display of core interactive users on the interface').optional(),
				count: z.number().int().describe('The cumulative usage count of this emoji reply is calculated based on the valid reply records of all users under the cu…').optional(),
				reaction_key: z.string().describe('The unique identifier for emoji replies, used to distinguish between different types of comment emojis (such as thumbs…').optional(),
			})).describe('Reply with the corresponding emoji on the card').optional(),
			reply_id: z.string().describe('Reply ID').optional(),
			update_time: z.number().int().describe('Last update(Unit: seconds)').optional(),
			user_id: z.string().describe('User ID').optional(),
		}),
	},
	'drive.file.comment.replys.delete': {
		pathParams: z.strictObject({
			comment_id: z.union([z.string(), z.number().transform(String)]).describe('Comment ID'),
			file_token: z.union([z.string(), z.number().transform(String)]).describe('Token of the document'),
			reply_id: z.union([z.string(), z.number().transform(String)]).describe('Reply ID'),
		}),
		query: z.looseObject({
			file_type: z.enum(['doc', 'docx', 'sheet', 'file', 'slides', 'bitable', 'apps']).describe('Type of the document'),
		}),
		response: z.looseObject({
			data: z.string().optional(),
		}),
	},
	'drive.file.comment.replys.list': {
		pathParams: z.strictObject({
			comment_id: z.union([z.string(), z.number().transform(String)]).describe('Comment ID'),
			file_token: z.union([z.string(), z.number().transform(String)]).describe('Document Token'),
		}),
		query: z.looseObject({
			file_type: z.enum(['doc', 'docx', 'sheet', 'file', 'slides', 'bitable', 'apps']).describe('Document type'),
			need_reaction: z.union([z.boolean(), z.stringbool()]).describe('是否需要获取评论卡片上挂载的Reaction数据，默认值为false').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('Page size, the amount of data returned per page').optional(),
			page_token: z.string().describe('Page identifier').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().optional(),
			items: z.array(z.looseObject({
				content: z.looseObject({
					elements: z.array(z.unknown()).describe('Reply content').optional(),
				}).describe('Reply content').optional(),
				create_time: z.number().int().describe('创建时间').optional(),
				extra: z.looseObject({
					image_list: z.array(z.unknown()).describe('Image token list').optional(),
				}).describe('Store other type replies item').optional(),
				reactions: z.array(z.looseObject({
					ahead_users: z.array(z.unknown()).describe('Used to prioritize the display of core interactive users on the interface').optional(),
					count: z.number().int().describe('The cumulative usage count of this emoji reply is calculated based on the valid reply records of all users under the cu…').optional(),
					reaction_key: z.string().describe('The unique identifier for emoji replies, used to distinguish between different types of comment emojis (such as thumbs…').optional(),
				})).describe('评论回复卡片上对应的表情回复信息').optional(),
				reply_id: z.string().describe('回复 ID').optional(),
				update_time: z.number().int().describe('更新时间').optional(),
				user_id: z.string().describe('User ID').optional(),
			})).describe('Reply list').optional(),
			page_token: z.string().optional(),
		}),
	},
	'drive.file.comment.replys.update': {
		pathParams: z.strictObject({
			comment_id: z.union([z.string(), z.number().transform(String)]).describe('Comment ID'),
			file_token: z.union([z.string(), z.number().transform(String)]).describe('Token of the document'),
			reply_id: z.union([z.string(), z.number().transform(String)]).describe('Reply ID'),
		}),
		query: z.looseObject({
			file_type: z.enum(['doc', 'docx', 'sheet', 'file', 'slides', 'bitable', 'apps']).describe('Type of the document'),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		body: z.looseObject({
			content: z.looseObject({
				elements: z.array(z.looseObject({
					docs_link: z.record(z.string(), z.unknown()).describe('云文档链接').optional(),
					person: z.record(z.string(), z.unknown()).describe('user_id of the user to add').optional(),
					text_run: z.record(z.string(), z.unknown()).describe('文本内容').optional(),
					type: z.enum(['text_run', 'docs_link', 'person']).describe('回复内容的元素类型'),
				})).describe('Reply content'),
			}).describe('Reply content'),
		}),
		response: z.looseObject({
			data: z.string().optional(),
		}),
	},
	'drive.file.comments.batch_query': {
		pathParams: z.strictObject({
			file_token: z.union([z.string(), z.number().transform(String)]).describe('Document token'),
		}),
		query: z.looseObject({
			file_type: z.enum(['doc', 'docx', 'sheet', 'file', 'slides', 'bitable', 'apps']).describe('Document type'),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		body: z.looseObject({
			comment_ids: z.array(z.unknown()).describe('Comment ID list'),
			need_reaction: z.boolean().describe('Do we need to obtain the Reaction data attached to the comment card').optional(),
			need_relation: z.boolean().describe('是否需要获取评论关系').optional(),
		}),
		response: z.looseObject({
			items: z.array(z.looseObject({
				comment_id: z.string().describe('评论 ID').optional(),
				create_time: z.number().int().describe('创建时间').optional(),
				has_more: z.boolean().describe('是否有更多回复').optional(),
				is_solved: z.boolean().describe('是否已解决').optional(),
				is_whole: z.boolean().describe('是否是全文评论').optional(),
				page_token: z.string().describe('回复分页标记').optional(),
				quote: z.string().describe('局部评论的引用字段').optional(),
				reply_list: z.looseObject({
					replies: z.array(z.unknown()).describe('Reply list').optional(),
				}).describe('List of replies in the comment').optional(),
				solved_time: z.number().int().describe('解决评论时间').optional(),
				solver_user_id: z.string().describe('User ID of the comment solver').optional(),
				update_time: z.number().int().describe('更新时间').optional(),
				user_id: z.string().describe('User ID').optional(),
			})).describe('Comment replies').optional(),
		}),
	},
	'drive.file.comments.create_v2': {
		pathParams: z.strictObject({
			file_token: z.union([z.string(), z.number().transform(String)]).describe('文档 Token'),
		}),
		body: z.looseObject({
			anchor: z.looseObject({
				base_record_id: z.string().describe('base划线评论的行记录标识').optional(),
				base_view_id: z.string().describe('base划线评论的视图标识').optional(),
				block_id: z.string().describe('文档块级元素的唯一标识,用于将评论锚定到指定的内容块'),
				content_anchor_id: z.string().describe('划线锚点信息').optional(),
				file_extra: z.string().describe('file类型的extra内容').optional(),
				file_page_num: z.string().describe('file类型划线评论的页序号').optional(),
				parent_file_token: z.string().describe('父文件token，可选').optional(),
				parent_file_type: z.string().describe('父文件类型，可选').optional(),
				sheet_col: z.number().int().describe('sheet划线评论的列序号，可选').optional(),
				sheet_row: z.number().int().describe('sheet划线评论的行序号，可选').optional(),
				slide_block_type: z.string().describe('slide划线block元素类型').optional(),
			}).describe('评论锚点配置,用于指定评论在文档中的关联位置').optional(),
			extra: z.string().describe('额外信息').optional(),
			file_type: z.string().describe('文档类型标识，用于区分不同类型的云文档'),
			reply_elements: z.array(z.looseObject({
				link: z.string().describe('跳转链接地址').optional(),
				mention_user: z.string().describe('被@用户的唯一标识').optional(),
				text: z.string().describe('评论元素的文本内容').optional(),
				type: z.string().describe('text | mention_user | link'),
			})).describe('评论内容元素集合，支持文本、@用户、链接等多种元素类型的组合，用于构建结构化的评论内容'),
		}),
		response: z.looseObject({
			comment_id: z.string().describe('新增评论的唯一标识，可用于后续的评论回复、删除等操作').optional(),
			created_at: z.string().describe('评论创建时间，采用ISO 8601格式，精确到毫秒').optional(),
			idempotency_key: z.string().describe('返回请求中传入的幂等键，用于关联请求与响应结果').optional(),
			reply_id: z.string().describe('回复 ID').optional(),
		}),
	},
	'drive.file.comments.list': {
		pathParams: z.strictObject({
			file_token: z.union([z.string(), z.number().transform(String)]).describe('Token of the document'),
		}),
		query: z.looseObject({
			file_type: z.enum(['doc', 'docx', 'sheet', 'file', 'slides', 'bitable', 'apps']).describe('Type of the document'),
			is_solved: z.union([z.boolean(), z.stringbool()]).describe('Specifies whether the comment is solved').optional(),
			is_whole: z.union([z.boolean(), z.stringbool()]).describe('Whether whole comment').optional(),
			need_reaction: z.union([z.boolean(), z.stringbool()]).describe('Do we need to obtain the Reaction data attached to the comment card').optional(),
			need_relation: z.union([z.boolean(), z.stringbool()]).describe('是否需要评论关系').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('分页大小，默认每页返回 50 个评论').optional(),
			page_token: z.string().describe('Page identifier').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('是否还有更多项').optional(),
			items: z.array(z.looseObject({
				comment_id: z.string().describe('评论 ID').optional(),
				create_time: z.number().int().describe('创建时间').optional(),
				has_more: z.boolean().describe('是否有更多回复').optional(),
				is_solved: z.boolean().describe('是否已解决').optional(),
				is_whole: z.boolean().describe('是否是全文评论').optional(),
				page_token: z.string().describe('回复分页标记').optional(),
				quote: z.string().describe('局部评论的引用字段').optional(),
				reply_list: z.looseObject({
					replies: z.array(z.unknown()).describe('Reply list').optional(),
				}).describe('List of replies in the comment').optional(),
				solved_time: z.number().int().describe('解决评论时间').optional(),
				solver_user_id: z.string().describe('User ID of the comment solver').optional(),
				update_time: z.number().int().describe('更新时间').optional(),
				user_id: z.string().describe('User ID').optional(),
			})).describe('Comment list').optional(),
			page_token: z.string().describe('分页标记，当 has_more 为 true 时，会同时返回新的 page_token，否则不返回 page_token').optional(),
		}),
	},
	'drive.file.comments.patch': {
		pathParams: z.strictObject({
			comment_id: z.union([z.string(), z.number().transform(String)]).describe('Comment ID'),
			file_token: z.union([z.string(), z.number().transform(String)]).describe('Token of the document'),
		}),
		query: z.looseObject({
			file_type: z.enum(['doc', 'docx', 'sheet', 'file', 'slides', 'bitable', 'apps']).describe('Type of the document'),
		}),
		body: z.looseObject({
			is_solved: z.boolean().describe('Icon that indicates whether the comment is solved'),
		}),
		response: z.looseObject({
			data: z.string().optional(),
		}),
	},
	'drive.file.statistics.get': {
		pathParams: z.strictObject({
			file_token: z.union([z.string(), z.number().transform(String)]).describe('File token'),
		}),
		query: z.looseObject({
			file_type: z.enum(['doc', 'sheet', 'mindnote', 'bitable', 'wiki', 'file', 'docx']).describe('File type'),
		}),
		response: z.looseObject({
			file_token: z.string().describe('Document token').optional(),
			file_type: z.string().describe('File type').optional(),
			statistics: z.looseObject({
				like_count: z.number().int().describe('Total number of historical likes of the document').optional(),
				like_count_today: z.number().int().describe('今日新增文档点赞数').optional(),
				pv: z.number().int().describe('Number of historical visits of the file').optional(),
				pv_today: z.number().int().describe('今日新增文档访问次数').optional(),
				timestamp: z.number().int().describe('Timestamp in seconds').optional(),
				uv: z.number().int().describe('Number of historical visitors of the file').optional(),
				uv_today: z.number().int().describe('Number of visitors today').optional(),
			}).describe('Document statistics').optional(),
		}),
	},
	'drive.file.view_records.list': {
		pathParams: z.strictObject({
			file_token: z.union([z.string(), z.number().transform(String)]).describe('File token'),
		}),
		query: z.looseObject({
			file_type: z.enum(['doc', 'docx', 'sheet', 'bitable', 'mindnote', 'wiki', 'file']).describe('File type'),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('分页大小'),
			page_token: z.string().describe('分页标记，第一次请求不填，表示从头开始遍历').optional(),
			viewer_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('Type of viewer ID used in this call').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('是否还有更多项').optional(),
			items: z.array(z.looseObject({
				avatar_url: z.string().describe('Visitor profile photo URL').optional(),
				last_view_time: z.string().describe('Latest access time, in seconds timestamp').optional(),
				name: z.string().describe('Visitor name').optional(),
				viewer_id: z.string().describe('Visitor ID').optional(),
			})).describe('Access record list').optional(),
			page_token: z.string().describe('分页标记，当 has_more 为 true 时，会同时返回新的 page_token，否则不返回 page_token').optional(),
		}),
	},
	'drive.files.copy': {
		pathParams: z.strictObject({
			file_token: z.union([z.string(), z.number().transform(String)]).describe('File token that needs to be copied'),
		}),
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		body: z.looseObject({
			extra: z.array(z.looseObject({
				key: z.string().describe('Custom property key'),
				value: z.string().describe('Custom property value'),
			})).describe('Additional parameters for special replication semantics').optional(),
			folder_token: z.string().describe('The target folder token to which the file is copied'),
			name: z.string().describe('The new name of the copied file.'),
			type: z.enum(['file', 'doc', 'sheet', 'bitable', 'docx', 'mindnote', 'slides']).describe('File type that need to be copied').optional(),
		}),
		response: z.looseObject({
			file: z.looseObject({
				created_time: z.string().describe('File created time').optional(),
				modified_time: z.string().describe('File edited time').optional(),
				name: z.string().describe('文件名').optional(),
				owner_id: z.string().describe('File owner').optional(),
				parent_token: z.string().describe('父文件夹标识').optional(),
				shortcut_info: z.looseObject({
					target_token: z.string().describe('The original file token that the shortcut points to').optional(),
					target_type: z.string().describe('The original file type that the shortcut points to').optional(),
				}).describe('Shortcut file information').optional(),
				token: z.string().describe('文件标识符').optional(),
				type: z.string().describe('文件类型').optional(),
				url: z.string().describe('在浏览器中查看的链接').optional(),
			}).describe('The copied file resource').optional(),
		}),
	},
	'drive.files.create_folder': {
		body: z.looseObject({
			folder_token: z.string().describe('Parent folder token'),
			name: z.string().describe('The name of the folder you wish to create.'),
		}),
		response: z.looseObject({
			token: z.string().describe('The token of the created folder').optional(),
			url: z.string().describe('The url of the created folder').optional(),
		}),
	},
	'drive.files.list': {
		query: z.looseObject({
			direction: z.enum(['ASC', 'DESC']).describe('定义清单中文件的排序规则，与 order_by 配合使用').optional(),
			folder_token: z.string().describe('Folder\'s token').optional(),
			option: z.string().describe('指定获取文件清单的特殊方式').optional(),
			order_by: z.enum(['EditedTime', 'CreatedTime']).describe('定义清单中文件的排序方式').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('指定每页显示的数据项的数量，默认值为100').optional(),
			page_token: z.string().describe('分页标记，第一次请求不填，表示从头开始遍历').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		response: z.looseObject({
			files: z.array(z.looseObject({
				created_time: z.string().describe('File created time').optional(),
				modified_time: z.string().describe('File edited time').optional(),
				name: z.string().describe('文件名').optional(),
				owner_id: z.string().describe('File owner').optional(),
				parent_token: z.string().describe('父文件夹标识').optional(),
				shortcut_info: z.looseObject({
					target_token: z.string().describe('The original file token that the shortcut points to').optional(),
					target_type: z.string().describe('The original file type that the shortcut points to').optional(),
				}).describe('Shortcut file information').optional(),
				token: z.string().describe('文件标识符').optional(),
				type: z.string().describe('文件类型').optional(),
				url: z.string().describe('在浏览器中查看的链接').optional(),
			})).describe('List of files in the folder').optional(),
			has_more: z.boolean().describe('是否还有更多项').optional(),
			next_page_token: z.string().describe('Paging tag, when has_more is true, the next_page_token of the next traversal will be returned at the same time, otherwi…').optional(),
		}),
	},
	'drive.files.patch': {
		pathParams: z.strictObject({
			file_token: z.union([z.string(), z.number().transform(String)]).describe('需要修改标题的文件token'),
		}),
		query: z.looseObject({
			type: z.enum(['doc', 'docx', 'sheet', 'bitable', 'file', 'folder', 'wiki', 'slides', 'mindnote']).describe('文件类型'),
		}),
		body: z.looseObject({
			new_title: z.string().describe('新标题').optional(),
		}),
	},
	'drive.metas.batch_query': {
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		body: z.looseObject({
			request_docs: z.array(z.looseObject({
				doc_token: z.string().describe('Token of the file'),
				doc_type: z.enum(['doc', 'sheet', 'bitable', 'mindnote', 'file', 'wiki', 'docx', 'folder', 'synced_block', 'slides']).describe('Type of the file'),
			})).describe('The tokens and types of the request files'),
			with_url: z.boolean().describe('Whether to get File\'s URL').optional(),
		}),
		response: z.looseObject({
			failed_list: z.array(z.looseObject({
				code: z.number().int().describe('Error code for failure to get metadata').optional(),
				token: z.string().describe('File Token').optional(),
			})).describe('List of file tokens that the API fails to get metadata').optional(),
			metas: z.array(z.looseObject({
				create_time: z.string().describe('Creation time (Unix timestamp in seconds)').optional(),
				doc_token: z.string().describe('File token').optional(),
				doc_type: z.string().describe('File type').optional(),
				latest_modify_time: z.string().describe('Last edited time (Unix timestamp in seconds)').optional(),
				latest_modify_user: z.string().describe('Last editor').optional(),
				owner_id: z.string().describe('File owner').optional(),
				request_doc_info: z.looseObject({
					doc_token: z.string().describe('Token of the file').optional(),
					doc_type: z.string().describe('Type of the file').optional(),
				}).describe('用于回显入参(requst_doc_info中的字段信息即为为请求体中的request_docs字段信息)，如果入参中有相同token时无效').optional(),
				sec_label_name: z.string().describe('Security label').optional(),
				title: z.string().describe('Title').optional(),
				url: z.string().describe('File link').optional(),
			})).describe('Metadatas of the file').optional(),
		}),
	},
	'drive.permission.members.auth': {
		pathParams: z.strictObject({
			token: z.union([z.string(), z.number().transform(String)]).describe('Token of the file'),
		}),
		query: z.looseObject({
			action: z.enum(['view', 'edit', 'share', 'comment', 'export', 'copy', 'print', 'manage_public']).describe('Permission to check'),
			type: z.enum(['doc', 'sheet', 'file', 'wiki', 'bitable', 'docx', 'mindnote', 'minutes', 'slides', 'apps']).describe('File type, which needs to match the token of the file'),
		}),
		response: z.looseObject({
			auth_result: z.boolean().describe('Indicates whether the user has the specified permission').optional(),
		}),
	},
	'drive.permission.members.create': {
		pathParams: z.strictObject({
			token: z.union([z.string(), z.number().transform(String)]).describe('Token of the file'),
		}),
		query: z.looseObject({
			need_notification: z.union([z.boolean(), z.stringbool()]).describe('Specifies whether to notify the user after the permissions are added for the user.').optional(),
			type: z.enum(['doc', 'sheet', 'file', 'wiki', 'bitable', 'docx', 'folder', 'mindnote', 'minutes', 'slides', 'apps']).describe('File type, which needs to match the token of the file'),
		}),
		body: z.looseObject({
			member_id: z.string().describe('Collaborator ID, which needs to match the collaborator type').optional(),
			member_type: z.enum(['email', 'openid', 'unionid', 'openchat', 'opendepartmentid', 'userid', 'groupid', 'wikispaceid', 'appid']).describe('Collaborator type, which needs to match the collaborator id').optional(),
			perm: z.enum(['view', 'edit', 'full_access']).describe('Permission role of the collaborator').optional(),
			perm_type: z.enum(['container', 'single_page']).describe('Collaborator\'s permission role type').optional(),
			type: z.enum(['user', 'chat', 'department', 'group', 'wiki_space_member', 'wiki_space_viewer', 'wiki_space_editor']).describe('Type of collaborator').optional(),
		}),
		response: z.looseObject({
			member: z.looseObject({
				member_id: z.string().describe('协作者ID，与协作者ID类型需要对应').optional(),
				member_type: z.string().describe('协作者ID类型').optional(),
				perm: z.string().describe('Permission role of the collaborator').optional(),
				perm_type: z.string().describe('Collaborator\'s permission role type').optional(),
				type: z.string().describe('协作者类型').optional(),
			}).describe('Information about the user for whom you need to add the permissions').optional(),
		}),
	},
	'drive.permission.members.transfer_owner': {
		pathParams: z.strictObject({
			token: z.union([z.string(), z.number().transform(String)]).describe('Token of the file'),
		}),
		query: z.looseObject({
			need_notification: z.union([z.boolean(), z.stringbool()]).describe('Whether to notify the new file owner (true = notify the new owner, false = do not notify)').optional(),
			old_owner_perm: z.string().describe('This parameter takes effect only when remove_old_owner = false, retaining the permissions role specified by the origina…').optional(),
			remove_old_owner: z.union([z.boolean(), z.stringbool()]).describe('If the value is true, the permissions of the previous owner are deleted after the owner is transferred').optional(),
			stay_put: z.union([z.boolean(), z.stringbool()]).describe('This parameter will only take effect if the file is in a personal folder').optional(),
			type: z.enum(['doc', 'sheet', 'file', 'wiki', 'bitable', 'docx', 'mindnote', 'minutes', 'slides', 'folder', 'apps']).describe('File type, which needs to match the token of the file'),
		}),
		body: z.looseObject({
			member_id: z.string().describe('Collaborator id, which needs to match the collaborator type').optional(),
			member_type: z.enum(['email', 'openid', 'userid', 'appid']).describe('Collaborator type, which needs to match the collaborator id').optional(),
		}),
	},
	'drive.permission.public.get': {
		pathParams: z.strictObject({
			token: z.union([z.string(), z.number().transform(String)]).describe('Token of the file'),
		}),
		query: z.looseObject({
			type: z.enum(['doc', 'sheet', 'file', 'wiki', 'bitable', 'docx', 'mindnote', 'minutes', 'slides']).describe('File type, which needs to match the token of the file'),
		}),
		response: z.looseObject({
			permission_public: z.looseObject({
				comment_entity: z.string().describe('Settings of the permission to comment on the document').optional(),
				external_access: z.boolean().describe('Indicates whether sharing out of the tenant is allowed').optional(),
				invite_external: z.boolean().describe('Specifies whether users without full access and non-owners are allowed to invite external participants').optional(),
				link_share_entity: z.string().describe('Link sharing').optional(),
				lock_switch: z.boolean().describe('Node lock state').optional(),
				security_entity: z.string().describe('Settings of the permission to make a copy of, print, export, and copy the document').optional(),
				share_entity: z.string().describe('Indicates who can add and manage collaborators').optional(),
			}).describe('Returned document permission settings').optional(),
		}),
	},
	'drive.permission.public.patch': {
		pathParams: z.strictObject({
			token: z.union([z.string(), z.number().transform(String)]).describe('Token of the file'),
		}),
		query: z.looseObject({
			type: z.enum(['doc', 'sheet', 'file', 'wiki', 'bitable', 'docx', 'mindnote', 'minutes', 'slides']).describe('File type, which needs to match the token of the file'),
		}),
		body: z.looseObject({
			comment_entity: z.enum(['anyone_can_view', 'anyone_can_edit']).describe('Settings of the permission to comment on the document').optional(),
			external_access: z.boolean().describe('Indicates whether sharing out of the tenant is allowed').optional(),
			invite_external: z.boolean().describe('Whether users without manage permission are allowed to share outside the organization').optional(),
			link_share_entity: z.enum(['tenant_readable', 'tenant_editable', 'anyone_readable', 'anyone_editable', 'closed']).describe('Link sharing').optional(),
			security_entity: z.enum(['anyone_can_view', 'anyone_can_edit', 'only_full_access']).describe('Settings of the permission to make a copy of, print, export, and copy the document').optional(),
			share_entity: z.enum(['anyone', 'same_tenant', 'only_full_access']).describe('Who can view, add and remove collaborators').optional(),
		}),
		response: z.looseObject({
			permission_public: z.looseObject({
				comment_entity: z.string().describe('Settings of the permission to comment on the document').optional(),
				external_access: z.boolean().describe('Indicates whether sharing out of the tenant is allowed').optional(),
				invite_external: z.boolean().describe('Specifies whether users without full access and non-owners are allowed to invite external participants').optional(),
				link_share_entity: z.string().describe('Link sharing').optional(),
				lock_switch: z.boolean().describe('Node lock state').optional(),
				security_entity: z.string().describe('Settings of the permission to make a copy of, print, export, and copy the document').optional(),
				share_entity: z.string().describe('Indicates who can add and manage collaborators').optional(),
			}).describe('New common settings of the document after the current update').optional(),
		}),
	},
	'drive.quota_details.get': {
		pathParams: z.strictObject({
			quota_detail_id: z.union([z.string(), z.number().transform(String)]).describe('传当前用户user_id，且只返回当前用户的容量信息'),
		}),
		response: z.looseObject({
			biz_infos: z.array(z.looseObject({
				name: z.string().describe('业务名称，ccm代表云文档容量，vc代表视频会议，mail代表邮箱，im代表聊天文件').optional(),
				quota: z.string().describe('额度，单位byte，最大可能为int64，需要自己转换为数字').optional(),
				unlimited: z.boolean().describe('是否没设置容量限制').optional(),
				used: z.string().describe('业务已经使用的容量，单位byte，最大可能为int64，需要自己转换为数字').optional(),
			})).describe('当前用户各业务的容量使用列表（ccm=云文档容量、im=聊天文件、vc=视频会议、mail=邮箱）').optional(),
			department_quota: z.looseObject({
				id: z.string().describe('配额归属实体ID，租户/用户/部门三选一，具体含义由所在字段区分（TenantQuota/UserQuota/DepartmentQuota）').optional(),
				limit: z.string().describe('配额上限，单位byte，最大可能为int64，需要自己转换为数字').optional(),
				type: z.number().int().describe('配额作用范围').optional(),
				usage: z.string().describe('已使用容量，单位byte，最大可能为int64，需要自己转换为数字').optional(),
			}).describe('用户/部门/租户的容量配额配置（上限与已使用量）').optional(),
			is_tenant_quota_exceeded: z.boolean().describe('租户额度是否超限').optional(),
			user_quota: z.looseObject({
				id: z.string().describe('配额归属实体ID，租户/用户/部门三选一，具体含义由所在字段区分（TenantQuota/UserQuota/DepartmentQuota）').optional(),
				limit: z.string().describe('配额上限，单位byte，最大可能为int64，需要自己转换为数字').optional(),
				type: z.number().int().describe('配额作用范围').optional(),
				usage: z.string().describe('已使用容量，单位byte，最大可能为int64，需要自己转换为数字').optional(),
			}).describe('用户/部门/租户的容量配额配置（上限与已使用量）').optional(),
		}),
	},
	'drive.user.remove_subscription': {
		query: z.looseObject({
			event_type: z.string().describe('Event type.'),
		}),
	},
	'drive.user.subscription': {
		body: z.looseObject({
			event_type: z.string().describe('Event type.'),
		}),
	},
	'drive.user.subscription_status': {
		query: z.looseObject({
			event_type: z.string().describe('Event type.'),
		}),
		response: z.looseObject({
			data: z.string().describe('\\-').optional(),
		}),
	},
} satisfies Record<string, FeishuApiSchemas>;
