// Generated from larksuite/cli internal/registry/catalog @ b2b43630c560b00b5634e5614826801a94e1ae40 (MIT License, Copyright (c) 2026 Lark Technologies Pte. Ltd.). Do not edit.
// Regenerate: FEISHU_OPENAPI_CATALOG=<internal/registry/catalog> FEISHU_OPENAPI_COMMIT=<sha> node --import tsx packages/wener-client/scripts/generate-feishu-openapi.ts
import { z } from 'zod';
import type { FeishuApiSchemas } from '../types';

export const FeishuApiIm = {
	'im.chat.join_requests.handle': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('群 ID'),
		}),
		query: z.looseObject({
			member_id_type: z.enum(['open_id', 'union_id', 'user_id']).describe('成员 id 类型 open_id/union_id/user_id').optional(),
		}),
		body: z.looseObject({
			items: z.array(z.looseObject({
				action: z.string().describe('处理动作 approve/reject'),
				member_id: z.string().describe('申请人 member_id（不能传 inviter 的 app_id）'),
			})).describe('待处理的申请项，1-50 条'),
		}),
		response: z.looseObject({
			results: z.array(z.looseObject({
				action: z.string().describe('处理动作 approve/reject').optional(),
				error_code: z.string().describe('仅 result=failed 时返回，透传底层失败码').optional(),
				error_message: z.string().describe('仅 result=failed 时返回，失败描述').optional(),
				member_id: z.string().describe('申请人 member_id，与请求项对应').optional(),
				result: z.string().describe('处理结果 success/failed/already_handled').optional(),
			})).describe('逐条处理结果，与请求 items 数量、顺序完全一致').optional(),
		}),
	},
	'im.chat.join_requests.list': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('群 ID'),
		}),
		query: z.looseObject({
			member_id_type: z.enum(['open_id', 'union_id', 'user_id']).describe('成员 id 类型 open_id/union_id/user_id').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('分页大小').optional(),
			page_token: z.string().describe('分页标记，第一次请求不填').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('是否还有更多项').optional(),
			items: z.array(z.looseObject({
				applicant: z.looseObject({
					app_id: z.string().describe('应用 ID，仅当 member_type=bot 时返回').optional(),
					member_id: z.string().describe('成员 ID（按 member_id_type 返回').optional(),
					member_type: z.string().describe('成员类型 user/bot').optional(),
					name: z.string().describe('名称').optional(),
				}).describe('申请人（恒为 user，也是审批操作的目标）').optional(),
				apply_source: z.string().describe('入群来源 unknown/share/invitation/qr_code/search/department_structure/link/team_open_chat/calendar/team_private_discoverabl…').optional(),
				apply_time: z.number().int().describe('申请时间（秒级 unix 时间戳）').optional(),
				inviter: z.looseObject({
					app_id: z.string().describe('应用 ID，仅当 member_type=bot 时返回').optional(),
					member_id: z.string().describe('成员 ID（按 member_id_type 返回').optional(),
					member_type: z.string().describe('成员类型 user/bot').optional(),
					name: z.string().describe('名称').optional(),
				}).describe('邀请人（可能为空').optional(),
				reason: z.string().describe('申请理由').optional(),
			})).describe('待审批申请列表').optional(),
			page_token: z.string().describe('分页标记，has_more 为 true 时返回').optional(),
			total: z.number().int().describe('待审批申请总数').optional(),
		}),
	},
	'im.chat.managers.add_managers': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('Group ID'),
		}),
		query: z.looseObject({
			member_id_type: z.enum(['user_id', 'union_id', 'open_id', 'app_id']).describe('User ID categories').optional(),
		}),
		body: z.looseObject({
			manager_ids: z.array(z.unknown()).describe('To set the administrator\'s ID, the ID type is consistent with the query parameter member_id_type value.').optional(),
		}),
		response: z.looseObject({
			chat_bot_managers: z.array(z.unknown()).describe('The App ID of the bot administrator in the current group').optional(),
			chat_managers: z.array(z.unknown()).describe('The user ID of the user type administrator in the current group').optional(),
		}),
	},
	'im.chat.managers.delete_managers': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('Group ID'),
		}),
		query: z.looseObject({
			member_id_type: z.enum(['user_id', 'union_id', 'open_id', 'app_id']).describe('User ID categories').optional(),
		}),
		body: z.looseObject({
			manager_ids: z.array(z.unknown()).describe('The administrator ID to be deleted').optional(),
		}),
		response: z.looseObject({
			chat_bot_managers: z.array(z.unknown()).describe('The App ID of the robot administrator in the current group').optional(),
			chat_managers: z.array(z.unknown()).describe('The user ID of the user type administrator in the current group').optional(),
		}),
	},
	'im.chat.members.bots': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('群ID'),
		}),
		response: z.looseObject({
			items: z.array(z.looseObject({
				bot_id: z.string().describe('机器人的 open_id').optional(),
				bot_name: z.string().describe('机器人名称').optional(),
			})).describe('机器人列表').optional(),
		}),
	},
	'im.chat.members.create': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('Group ID'),
		}),
		query: z.looseObject({
			member_id_type: z.enum(['user_id', 'union_id', 'open_id', 'app_id']).describe('User ID categories').optional(),
			succeed_type: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().pipe(z.union([z.literal(0), z.literal(1), z.literal(2)]))).describe('How to deal with unavailable ID 0/1/2').optional(),
		}),
		body: z.looseObject({
			id_list: z.array(z.unknown()).describe('Member ID list.').optional(),
		}),
		response: z.looseObject({
			invalid_id_list: z.array(z.unknown()).describe('Invalid member list').optional(),
			not_existed_id_list: z.array(z.unknown()).describe('List of members whose ID does not exist').optional(),
			pending_approval_id_list: z.array(z.unknown()).describe('List of member whose ID awaiting approval from the chat owner or administrator').optional(),
		}),
	},
	'im.chat.members.delete': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('Group ID'),
		}),
		query: z.looseObject({
			member_id_type: z.enum(['user_id', 'union_id', 'open_id', 'app_id']).describe('User ID categories').optional(),
		}),
		body: z.looseObject({
			id_list: z.array(z.unknown()).describe('Member ID list').optional(),
		}),
		response: z.looseObject({
			invalid_id_list: z.array(z.unknown()).describe('Invalid member list').optional(),
		}),
	},
	'im.chat.members.get': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('Group ID'),
		}),
		query: z.looseObject({
			check_security_conf: z.union([z.boolean(), z.stringbool()]).describe('是否检查安全配置').optional(),
			member_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('User ID categories').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('分页大小，用来限制一次请求所返回的数据条目数').optional(),
			page_token: z.string().describe('分页标记，第一次请求不填，表示从头开始遍历').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('是否还有更多项').optional(),
			items: z.array(z.looseObject({
				member_id: z.string().describe('User ID of a member').optional(),
				member_id_type: z.string().describe('User ID type of a member, which is consistent with member_id_type in the query parameter').optional(),
				name: z.string().describe('Name').optional(),
				tenant_key: z.string().describe('Tenant Key, which is the unique identifier of the tenant on Feishu, which is used to exchange for the corresponding ten…').optional(),
			})).describe('Member list').optional(),
			member_total: z.number().int().describe('Amount of members').optional(),
			page_token: z.string().describe('分页标记，当 has_more 为 true 时，会同时返回新的 page_token，否则不返回 page_token').optional(),
			security_conf_limit: z.number().int().describe('安全配置支持的最大查询群成员数量').optional(),
			trigger_security_conf_limit: z.boolean().describe('是否触发了安全配置').optional(),
		}),
	},
	'im.chat.moderation.get': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('Group ID'),
		}),
		query: z.looseObject({
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('分页大小，用来限制一次请求返回的数据条目数').optional(),
			page_token: z.string().describe('分页标记，第一次请求不填，表示从头开始遍历').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('是否还有更多项').optional(),
			items: z.array(z.looseObject({
				tenant_key: z.string().describe('Tenant Key, which is the unique identifier of the tenant on Feishu, which is used to exchange for the corresponding ten…').optional(),
				user_id: z.string().describe('The ID of the user who can speak').optional(),
				user_id_type: z.string().describe('可发言用户 ID 类型').optional(),
			})).describe('List of users who can speak').optional(),
			moderation_setting: z.string().describe('Group speech mode, possible values are:').optional(),
			page_token: z.string().describe('分页标记，当 has_more 为 true 时，会同时返回新的 page_token，否则不返回 page_token').optional(),
		}),
	},
	'im.chat.moderation.update': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('Group ID'),
		}),
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		body: z.looseObject({
			moderation_setting: z.string().describe('Group speech mode').optional(),
			moderator_added_list: z.array(z.unknown()).describe('When `moderation_setting` is set to `moderator_list`, users who can speak are added as an ID list.').optional(),
			moderator_removed_list: z.array(z.unknown()).describe('When `moderation_setting` is set to `moderator_list`, users who can speak are removed in the form of an ID list.').optional(),
		}),
	},
	'im.chat.nickname.delete': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('群ID'),
		}),
	},
	'im.chat.nickname.get': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('群ID'),
		}),
		response: z.looseObject({
			nickname: z.string().describe('调用 user 在该群当前设置的群昵称').optional(),
		}),
	},
	'im.chat.nickname.update': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('群ID'),
		}),
		body: z.looseObject({
			nickname: z.string().describe('待设置的群昵称，必须是非空字符串，最大长度为 300 字节'),
		}),
	},
	'im.chat.user_setting.batch_query': {
		body: z.looseObject({
			chat_ids: z.array(z.unknown()).describe('待查询的群 ID 列表'),
		}),
		response: z.looseObject({
			invalid_ids: z.array(z.looseObject({
				id: z.string().describe('无效的群组ID').optional(),
				msg: z.string().describe('无效的原因').optional(),
			})).describe('未能返回群人设置的 chat_id 列表，每项含原始 id 与失败原因 msg').optional(),
			items: z.array(z.looseObject({
				chat_id: z.string().describe('群组 ID').optional(),
				is_mute_at_all: z.boolean().describe('是否对群内 @所有人 消息免打扰').optional(),
				is_muted: z.boolean().describe('是否对群内普通消息（不含 @所有人）免打扰').optional(),
			})).describe('调用 user 已是群成员、且成功查询到群人设置的 chat 列表，每项含 chat_id 与 is_muted / is_mute_at_all').optional(),
		}),
	},
	'im.chat.user_setting.batch_update': {
		body: z.looseObject({
			chat_settings: z.array(z.looseObject({
				chat_id: z.string().describe('群组 ID').optional(),
				is_mute_at_all: z.boolean().describe('是否对群内 @所有人 消息免打扰').optional(),
				is_muted: z.boolean().describe('是否对群内普通消息（不含 @所有人）免打扰').optional(),
			})).describe('待更新的群人设置列表'),
		}),
		response: z.looseObject({
			invalid_ids: z.array(z.looseObject({
				id: z.string().describe('无效的群组ID').optional(),
				msg: z.string().describe('无效的原因').optional(),
			})).describe('更新失败的 chat 列表，每项含 id（原始 chat_id 值）与 msg（失败原因）').optional(),
		}),
	},
	'im.chats.create': {
		query: z.looseObject({
			set_bot_manager: z.union([z.boolean(), z.stringbool()]).describe('If a user is specified as the group owner in the ==owner_id== field of the request body, you can choose whether to set…').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
			uuid: z.string().describe('A unique string sequence generated by the developer, used to request deduplication').optional(),
		}),
		body: z.looseObject({
			avatar: z.string().describe('Image Key of group avatar').optional(),
			bot_id_list: z.array(z.unknown()).describe('Group robots invited when creating a group.').optional(),
			chat_mode: z.string().describe('Group mode').optional(),
			chat_tags: z.array(z.unknown()).describe('群标签').optional(),
			chat_type: z.string().describe('Group type').optional(),
			description: z.string().describe('Group description').optional(),
			edit_permission: z.enum(['only_owner', 'all_members']).describe('Who can edit group info').optional(),
			external: z.boolean().describe('是否是外部群').optional(),
			group_message_type: z.enum(['chat', 'thread']).describe('群消息形式').optional(),
			hide_member_count_setting: z.enum(['all_members', 'only_owner']).describe('Hide member count setting').optional(),
			i18n_names: z.looseObject({
				en_us: z.string().describe('English name').optional(),
				ja_jp: z.string().describe('Japanese name').optional(),
				zh_cn: z.string().describe('Chinese name').optional(),
			}).describe('Internationalized name of the group').optional(),
			join_message_visibility: z.string().describe('Visibility of the messages on joining a group').optional(),
			labels: z.array(z.unknown()).describe('群标签').optional(),
			leave_message_visibility: z.string().describe('Visibility of the messages on leaving a group').optional(),
			membership_approval: z.string().describe('Group joining approval').optional(),
			name: z.string().describe('Group name').optional(),
			owner_id: z.string().describe('The group owner specified when a group was created').optional(),
			pin_manage_setting: z.enum(['only_owner', 'all_members']).describe('谁可以管理置顶').optional(),
			restricted_mode_setting: z.looseObject({
				download_has_permission_setting: z.enum(['all_members', 'not_anyone']).describe('Whether to allow downloading pictures, videos and files in messages').optional(),
				message_has_permission_setting: z.enum(['all_members', 'not_anyone']).describe('Whether to allow copying and forwarding of messages').optional(),
				screenshot_has_permission_setting: z.enum(['all_members', 'not_anyone']).describe('Whether to allow screenshots and screen recording').optional(),
				status: z.boolean().describe('Whether the restricted mode is enabled').optional(),
			}).describe('Restricted mode setting').optional(),
			toolkit_ids: z.array(z.unknown()).describe('群快捷组件列表').optional(),
			urgent_setting: z.enum(['only_owner', 'all_members']).describe('Who can buzz others').optional(),
			user_id_list: z.array(z.unknown()).describe('Group members invited when creating the group').optional(),
			video_conference_setting: z.enum(['only_owner', 'all_members']).describe('Who can start video calls').optional(),
		}),
		response: z.looseObject({
			add_member_permission: z.string().describe('Permission scopes to add users or bots to a group').optional(),
			at_all_permission: z.string().describe('@mention all scopes').optional(),
			avatar: z.string().describe('URL of group profile photo').optional(),
			chat_id: z.string().describe('Group ID').optional(),
			chat_mode: z.string().describe('Chat mode').optional(),
			chat_tag: z.string().describe('Group tag').optional(),
			chat_type: z.string().describe('Group type').optional(),
			description: z.string().describe('Group description').optional(),
			edit_permission: z.string().describe('Group editing permissions').optional(),
			external: z.boolean().describe('Whether it is an external group').optional(),
			group_message_type: z.string().describe('Group message type').optional(),
			hide_member_count_setting: z.string().describe('Hide group member number setting').optional(),
			i18n_names: z.looseObject({
				en_us: z.string().describe('English name').optional(),
				ja_jp: z.string().describe('Japanese name').optional(),
				zh_cn: z.string().describe('Chinese name').optional(),
			}).describe('Internationalized name of the group').optional(),
			join_message_visibility: z.string().describe('Visibility of the messages on joining a group').optional(),
			labels: z.array(z.unknown()).describe('群标签').optional(),
			leave_message_visibility: z.string().describe('Visibility of the messages on leaving a group').optional(),
			membership_approval: z.string().describe('Group joining approval').optional(),
			moderation_permission: z.string().describe('Speech scopes').optional(),
			name: z.string().describe('Group name').optional(),
			owner_id: z.string().describe('Group owner ID').optional(),
			owner_id_type: z.string().describe('Group owner ID type, which is consitent with ==user_id_type== in the query parameter').optional(),
			pin_manage_setting: z.string().describe('谁可以管理置顶').optional(),
			restricted_mode_setting: z.looseObject({
				download_has_permission_setting: z.string().describe('Whether to allow downloading pictures, videos and files in messages').optional(),
				message_has_permission_setting: z.string().describe('Whether to allow copying and forwarding of messages').optional(),
				screenshot_has_permission_setting: z.string().describe('Whether to allow screenshots').optional(),
				status: z.boolean().describe('Whether the restricted mode is enabled').optional(),
			}).describe('Restricted mode setting').optional(),
			share_card_permission: z.string().describe('Group sharing scopes').optional(),
			tenant_key: z.string().describe('A tenant\'s unique ID in Feishu').optional(),
			toolkit_ids: z.array(z.unknown()).describe('群快捷组件列表').optional(),
			urgent_setting: z.string().describe('谁可以加急').optional(),
			video_conference_setting: z.string().describe('谁可以发起视频会议').optional(),
		}),
	},
	'im.chats.get': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('Group ID'),
		}),
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		response: z.looseObject({
			add_member_permission: z.string().describe('Permission scopes to add users or bots to a group.').optional(),
			at_all_permission: z.string().describe('@mention all scopes.').optional(),
			avatar: z.string().describe('URL of group profile photo').optional(),
			bot_count: z.string().describe('Number of bots').optional(),
			bot_manager_id_list: z.array(z.unknown()).describe('List of bot administrator IDs, where the ID type is the App ID of the app').optional(),
			chat_mode: z.string().describe('Group mode.').optional(),
			chat_status: z.string().describe('Chat status').optional(),
			chat_tag: z.string().describe('Group tag').optional(),
			chat_type: z.string().describe('Group type.').optional(),
			description: z.string().describe('Group description').optional(),
			edit_permission: z.string().describe('Group edit scopes.').optional(),
			external: z.boolean().describe('Whether it is an external group').optional(),
			group_message_type: z.string().describe('群消息模式').optional(),
			hide_member_count_setting: z.string().describe('Hide group member number setting').optional(),
			i18n_names: z.looseObject({
				en_us: z.string().describe('English name').optional(),
				ja_jp: z.string().describe('Japanese name').optional(),
				zh_cn: z.string().describe('Chinese name').optional(),
			}).describe('Internationalized name of the group').optional(),
			join_message_visibility: z.string().describe('Visibility of the messages on joining a group.').optional(),
			labels: z.array(z.unknown()).describe('群标签').optional(),
			leave_message_visibility: z.string().describe('Visibility of the messages on leaving a group.').optional(),
			membership_approval: z.string().describe('Group joining approval.').optional(),
			moderation_permission: z.string().describe('Speech scopes').optional(),
			name: z.string().describe('Group name').optional(),
			owner_id: z.string().describe('The user ID of the group owner').optional(),
			owner_id_type: z.string().describe('The user ID type of the group owner, which is the same as the user_id_type in the query parameter').optional(),
			pin_manage_setting: z.string().describe('谁可以管理置顶').optional(),
			restricted_mode_setting: z.looseObject({
				download_has_permission_setting: z.string().describe('Whether to allow downloading pictures, videos and files in messages').optional(),
				message_has_permission_setting: z.string().describe('Whether to allow copying and forwarding of messages').optional(),
				screenshot_has_permission_setting: z.string().describe('Whether to allow screenshots').optional(),
				status: z.boolean().describe('Whether the restricted mode is enabled').optional(),
			}).describe('Restricted mode setting').optional(),
			share_card_permission: z.string().describe('Group sharing scopes.').optional(),
			tenant_key: z.string().describe('Tenant Key, which is the unique identifier of the tenant on Feishu, which is used to exchange for the corresponding ten…').optional(),
			toolkit_ids: z.array(z.unknown()).describe('群快捷组件列表').optional(),
			urgent_setting: z.string().describe('Who can buzz others').optional(),
			user_count: z.string().describe('Number of users').optional(),
			user_manager_id_list: z.array(z.unknown()).describe('A list of user administrator IDs').optional(),
			video_conference_setting: z.string().describe('谁可以发起视频会议').optional(),
		}),
	},
	'im.chats.link': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('Group ID'),
		}),
		body: z.looseObject({
			validity_period: z.enum(['week', 'year', 'permanently']).describe('The validity period of the group share link').optional(),
		}),
		response: z.looseObject({
			expire_time: z.string().describe('Share link expiration timestamp (second level timestamp)').optional(),
			is_permanent: z.boolean().describe('Is the share link permanently valid').optional(),
			share_link: z.string().describe('Group share link').optional(),
		}),
	},
	'im.chats.update': {
		pathParams: z.strictObject({
			chat_id: z.union([z.string(), z.number().transform(String)]).describe('Group ID'),
		}),
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		body: z.looseObject({
			add_member_permission: z.string().describe('Who can add group members, including users or bots').optional(),
			at_all_permission: z.string().describe('@mention all permission').optional(),
			avatar: z.string().describe('The image key that corresponds to the group profile photo').optional(),
			chat_type: z.string().describe('Group type').optional(),
			description: z.string().describe('Group description, No more than 100 characters are recommended').optional(),
			edit_permission: z.string().describe('Group edit permission').optional(),
			group_message_type: z.enum(['chat', 'thread']).describe('Group message type').optional(),
			hide_member_count_setting: z.enum(['all_members', 'only_owner']).describe('Hide member count setting').optional(),
			i18n_names: z.looseObject({
				en_us: z.string().describe('English name').optional(),
				ja_jp: z.string().describe('Japanese name').optional(),
				zh_cn: z.string().describe('Chinese name').optional(),
			}).describe('Internationalized name of the group').optional(),
			join_message_visibility: z.string().describe('Visibility of the messages on joining a group').optional(),
			labels: z.array(z.unknown()).describe('群标签').optional(),
			leave_message_visibility: z.string().describe('Visibility of the messages on leaving a group').optional(),
			membership_approval: z.string().describe('Group joining approval').optional(),
			name: z.string().describe('Group name').optional(),
			owner_id: z.string().describe('New group owner ID, no need to fill in if the group owner is not transferred').optional(),
			pin_manage_setting: z.enum(['only_owner', 'all_members']).describe('谁可以管理置顶').optional(),
			restricted_mode_setting: z.looseObject({
				download_has_permission_setting: z.enum(['all_members', 'not_anyone']).describe('Whether to allow downloading pictures, videos and files in messages').optional(),
				message_has_permission_setting: z.enum(['all_members', 'not_anyone']).describe('Whether to allow copying and forwarding of messages').optional(),
				screenshot_has_permission_setting: z.enum(['all_members', 'not_anyone']).describe('Whether to allow screenshots').optional(),
				status: z.boolean().describe('Whether the restricted mode is enabled').optional(),
			}).describe('Restricted mode setting').optional(),
			share_card_permission: z.string().describe('Group sharing permission').optional(),
			toolkit_ids: z.array(z.unknown()).describe('群快捷组件列表').optional(),
			urgent_setting: z.enum(['only_owner', 'all_members']).describe('Who can buzz others').optional(),
			video_conference_setting: z.enum(['only_owner', 'all_members']).describe('谁可以发起视频会议').optional(),
		}),
	},
	'im.feed.groups.batch_add_item': {
		pathParams: z.strictObject({
			feed_group_id: z.union([z.string(), z.number().transform(String)]).describe('标签ID'),
		}),
		body: z.looseObject({
			items: z.array(z.looseObject({
				feed_id: z.string().describe('消息卡片ID').optional(),
				feed_type: z.string().describe('消息卡片类型').optional(),
			})).describe('标签项列表'),
		}),
		response: z.looseObject({
			failed_items: z.array(z.looseObject({
				error_code: z.number().int().describe('错误码').optional(),
				error_message: z.string().describe('错误信息').optional(),
				item: z.looseObject({
					feed_id: z.string().describe('消息卡片ID').optional(),
					feed_type: z.string().describe('消息卡片类型').optional(),
				}).describe('标签项').optional(),
			})).describe('处理失败的标签项列表').optional(),
		}),
	},
	'im.feed.groups.batch_query': {
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		body: z.looseObject({
			group_ids: z.array(z.unknown()).describe('标签ID列表'),
		}),
		response: z.looseObject({
			deleted_groups: z.array(z.looseObject({
				group_id: z.string().describe('标签 ID').optional(),
				name: z.string().describe('标签名').optional(),
				rules: z.looseObject({
					rules: z.array(z.unknown()).describe('规则列表').optional(),
				}).describe('标签规则').optional(),
				type: z.string().describe('标签类型').optional(),
			})).describe('已删除的标签数据列表').optional(),
			groups: z.array(z.looseObject({
				group_id: z.string().describe('标签 ID').optional(),
				name: z.string().describe('标签名').optional(),
				rules: z.looseObject({
					rules: z.array(z.unknown()).describe('规则列表').optional(),
				}).describe('标签规则').optional(),
				type: z.string().describe('标签类型').optional(),
			})).describe('标签数据列表').optional(),
		}),
	},
	'im.feed.groups.batch_remove_item': {
		pathParams: z.strictObject({
			feed_group_id: z.union([z.string(), z.number().transform(String)]).describe('标签ID'),
		}),
		body: z.looseObject({
			items: z.array(z.looseObject({
				feed_id: z.string().describe('消息卡片ID').optional(),
				feed_type: z.string().describe('消息卡片类型').optional(),
			})).describe('标签项列表'),
		}),
		response: z.looseObject({
			failed_items: z.array(z.looseObject({
				error_code: z.number().int().describe('错误码').optional(),
				error_message: z.string().describe('错误信息').optional(),
				item: z.looseObject({
					feed_id: z.string().describe('消息卡片ID').optional(),
					feed_type: z.string().describe('消息卡片类型').optional(),
				}).describe('标签项').optional(),
			})).describe('处理失败的标签项列表').optional(),
		}),
	},
	'im.feed.groups.create': {
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		body: z.looseObject({
			feed_group_creator: z.looseObject({
				name: z.string().describe('标签名称'),
				rules: z.looseObject({
					rules: z.array(z.unknown()).describe('规则列表'),
				}).describe('标签规则').optional(),
				type: z.string(),
			}).describe('创建标签数据'),
		}),
		response: z.looseObject({
			group_id: z.string().describe('标签ID').optional(),
		}),
	},
	'im.feed.groups.delete': {
		pathParams: z.strictObject({
			feed_group_id: z.union([z.string(), z.number().transform(String)]).describe('标签ID'),
		}),
	},
	'im.feed.groups.update': {
		pathParams: z.strictObject({
			feed_group_id: z.union([z.string(), z.number().transform(String)]).describe('标签ID'),
		}),
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		body: z.looseObject({
			feed_group_updater: z.looseObject({
				name: z.string().describe('标签名').optional(),
				rules: z.looseObject({
					rules: z.array(z.unknown()).describe('规则列表'),
				}).describe('标签规则列表').optional(),
				update_fields: z.array(z.unknown()).describe('更新字段列表').optional(),
			}).describe('标签更新数据'),
		}),
	},
	'im.files.create': {
		body: z.looseObject({
			duration: z.number().int().describe('Duration of the video or audio file, in milliseconds').optional(),
			file: z.unknown().describe('File content'),
			file_name: z.string().describe('File name with a suffix'),
			file_type: z.enum(['opus', 'mp4', 'pdf', 'doc', 'xls', 'ppt', 'stream']).describe('File type'),
		}),
		response: z.looseObject({
			file_key: z.string().describe('File key').optional(),
		}),
	},
	'im.files.folder': {
		pathParams: z.strictObject({
			file_key: z.union([z.string(), z.number().transform(String)]).describe('待浏览子文件的文件夹 file_key'),
		}),
		query: z.looseObject({
			recursive: z.union([z.boolean(), z.stringbool()]).describe('是否递归展开全部层级').optional(),
			srcid: z.string().describe('资源来源 ID'),
			srctype: z.string().describe('资源来源类型'),
		}),
		response: z.looseObject({
			all_count: z.string().describe('子项总数（folder 子项数').optional(),
			items: z.array(z.looseObject({
				children: z.array(z.unknown()).optional(),
				children_count: z.string().optional(),
				file_key: z.string().optional(),
				is_folder: z.boolean().optional(),
				mimetype: z.string().optional(),
				name: z.string().optional(),
				parent_folder_key: z.string().optional(),
				size: z.string().optional(),
			})).describe('文件夹子文件项[]（file 项或 folder 子项，folder 子项带 children_count）').optional(),
		}),
	},
	'im.images.create': {
		body: z.looseObject({
			image: z.unknown().describe('Image content'),
			image_type: z.enum(['message', 'avatar']).describe('Image type'),
		}),
		response: z.looseObject({
			image_key: z.string().describe('Image key').optional(),
		}),
	},
	'im.messages.delete': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('The ID of the message to be withdrawn.'),
		}),
	},
	'im.messages.forward': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('The ID of the message to be forwarded'),
		}),
		query: z.looseObject({
			receive_id_type: z.enum(['open_id', 'user_id', 'union_id', 'email', 'chat_id', 'thread_id']).describe('Message recipient ID type'),
			uuid: z.string().describe('A custom unique string sequence used to request deduplication when forwarding messages').optional(),
		}),
		body: z.looseObject({
			receive_id: z.string().describe('Message receiver ID'),
		}),
		response: z.looseObject({
			body: z.looseObject({
				content: z.string().describe('消息jsonContent').optional(),
			}).describe('消息内容,json结构').optional(),
			chat_id: z.string().describe('所属的群').optional(),
			create_time: z.string().describe('消息生成的时间戳(毫秒)').optional(),
			deleted: z.boolean().describe('消息是否被撤回').optional(),
			mentions: z.array(z.looseObject({
				id: z.string().describe('open_id of the mentioned user or bot').optional(),
				id_type: z.string().describe('被 @ 的用户或机器人 ID 类型').optional(),
				key: z.string().describe('被 @ 的用户或机器人序号').optional(),
				name: z.string().describe('被 @ 的用户或机器人的姓名').optional(),
				tenant_key: z.string().describe('租户唯一标识').optional(),
			})).describe('List of IDs of the mentioned users or bots').optional(),
			message_app_link: z.string().describe('消息跳转链接').optional(),
			message_id: z.string().describe('消息id open_message_id').optional(),
			message_position: z.string().describe('消息在普通群里面的位置信息，仅普通群可用').optional(),
			msg_type: z.string().describe('消息类型 text post card image等等').optional(),
			parent_id: z.string().describe('父消息的id open_message_id').optional(),
			root_id: z.string().describe('根消息id open_message_id').optional(),
			sender: z.looseObject({
				id: z.string().describe('该字段标识发送者的id').optional(),
				id_type: z.string().describe('该字段标识发送者的id类型').optional(),
				open_bot_id: z.string().describe('该字段表示bot发送者的openid').optional(),
				sender_i18n_names: z.looseObject({
					en_us: z.string().describe('English name').optional(),
					ja_jp: z.string().describe('Japanese name').optional(),
					zh_cn: z.string().describe('Chinese name').optional(),
				}).describe('Internationalized name of the group').optional(),
				sender_name: z.string().describe('该字段标识发送者的名称').optional(),
				sender_type: z.string().describe('该字段标识发送者的类型').optional(),
				tenant_key: z.string().describe('tenant key').optional(),
			}).describe('发送者，可以是用户或应用').optional(),
			sync_to_chat_info: z.looseObject({
				related_message_id: z.string().describe('关联的消息id').optional(),
				thread_id: z.string().describe('话题回复消息对应的根话题').optional(),
				type: z.number().int().describe('同步群消息对应的类型，分话题回复消息和同步的群消息').optional(),
			}).describe('话题回复的时候，选择了同步发送到群时相关的信息').optional(),
			thread_id: z.string().describe('消息所属的话题 ID').optional(),
			thread_message_position: z.string().describe('话题回复消息在话题回复里面的位置信息，仅话题回复生效').optional(),
			update_time: z.string().describe('消息更新的时间戳').optional(),
			updated: z.boolean().describe('消息是否被更新').optional(),
			upper_message_id: z.string().describe('合并消息的上一层级消息id open_message_id').optional(),
		}),
	},
	'im.messages.merge_forward': {
		query: z.looseObject({
			receive_id_type: z.enum(['open_id', 'user_id', 'union_id', 'email', 'chat_id', 'thread_id']).describe('Message recipient ID type'),
			uuid: z.string().describe('A custom-set unique string sequence, used to request deduplication when merging and forwarding messages').optional(),
		}),
		body: z.looseObject({
			message_id_list: z.array(z.unknown()).describe('The list of message IDs to be forwarded'),
			receive_id: z.string().describe('Message receiver ID'),
		}),
		response: z.looseObject({
			invalid_message_id_list: z.array(z.unknown()).describe('A list of invalid message IDs, such as non-existent messages, withdrawn messages, historical messages that are not visi…').optional(),
			message: z.looseObject({
				body: z.looseObject({
					content: z.string().describe('消息jsonContent').optional(),
				}).describe('消息内容,json结构').optional(),
				chat_id: z.string().describe('所属的群').optional(),
				create_time: z.string().describe('消息生成的时间戳(毫秒)').optional(),
				deleted: z.boolean().describe('消息是否被撤回').optional(),
				mentions: z.array(z.looseObject({
					id: z.string().describe('open_id of the mentioned user or bot').optional(),
					id_type: z.string().describe('被 @ 的用户或机器人 ID 类型').optional(),
					key: z.string().describe('被 @ 的用户或机器人序号').optional(),
					name: z.string().describe('被 @ 的用户或机器人的姓名').optional(),
					tenant_key: z.string().describe('租户唯一标识').optional(),
				})).describe('List of IDs of the mentioned users or bots').optional(),
				message_app_link: z.string().describe('消息跳转链接').optional(),
				message_id: z.string().describe('消息id open_message_id').optional(),
				message_position: z.string().describe('消息在普通群里面的位置信息，仅普通群可用').optional(),
				msg_type: z.string().describe('消息类型 text post card image等等').optional(),
				parent_id: z.string().describe('父消息的id open_message_id').optional(),
				root_id: z.string().describe('根消息id open_message_id').optional(),
				sender: z.looseObject({
					id: z.string().describe('该字段标识发送者的id').optional(),
					id_type: z.string().describe('该字段标识发送者的id类型').optional(),
					open_bot_id: z.string().describe('该字段表示bot发送者的openid').optional(),
					sender_i18n_names: z.record(z.string(), z.unknown()).describe('Internationalized name of the group').optional(),
					sender_name: z.string().describe('该字段标识发送者的名称').optional(),
					sender_type: z.string().describe('该字段标识发送者的类型').optional(),
					tenant_key: z.string().describe('tenant key').optional(),
				}).describe('发送者，可以是用户或应用').optional(),
				sync_to_chat_info: z.looseObject({
					related_message_id: z.string().describe('关联的消息id').optional(),
					thread_id: z.string().describe('话题回复消息对应的根话题').optional(),
					type: z.number().int().describe('同步群消息对应的类型，分话题回复消息和同步的群消息').optional(),
				}).describe('话题回复的时候，选择了同步发送到群时相关的信息').optional(),
				thread_id: z.string().describe('消息所属的话题 ID').optional(),
				thread_message_position: z.string().describe('话题回复消息在话题回复里面的位置信息，仅话题回复生效').optional(),
				update_time: z.string().describe('消息更新的时间戳').optional(),
				updated: z.boolean().describe('消息是否被更新').optional(),
				upper_message_id: z.string().describe('合并消息的上一层级消息id open_message_id').optional(),
			}).describe('Merge the new messages generated by forwarding').optional(),
		}),
	},
	'im.messages.patch': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('The ID of the message to be updated'),
		}),
		body: z.looseObject({
			content: z.string().describe('Message card content'),
		}),
	},
	'im.messages.read_status': {
		body: z.looseObject({
			message_ids: z.array(z.unknown()).describe('待查询的消息 ID 列表，单次最多 50 条'),
		}),
		response: z.looseObject({
			invalid_message_ids: z.array(z.unknown()).describe('不存在、当前用户不可见或暂不支持查询的消息 ID 列表').optional(),
			items: z.array(z.looseObject({
				is_read: z.boolean().describe('当前用户是否已读该消息').optional(),
				message_id: z.string().describe('消息 ID').optional(),
			})).describe('可见且成功查询到的消息已读状态').optional(),
		}),
	},
	'im.messages.read_users': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('The ID of the message to be queried'),
		}),
		query: z.looseObject({
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('The paging size is used to limit the number of data items returned in a single request').optional(),
			page_token: z.string().describe('Page identifier').optional(),
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型'),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('Whether there are more items').optional(),
			items: z.array(z.looseObject({
				tenant_key: z.string().describe('The unique ID of the tenant').optional(),
				timestamp: z.string().describe('The time when the message was read, in milliseconds').optional(),
				user_id: z.string().describe('User ID').optional(),
				user_id_type: z.string().describe('用户id类型').optional(),
			})).describe('-').optional(),
			page_token: z.string().describe('Page identifier, when has_more is true, a new page_token will also be returned').optional(),
		}),
	},
	'im.messages.urgent_app': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('ID of the message to be buzzed'),
		}),
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型'),
		}),
		body: z.looseObject({
			user_id_list: z.array(z.unknown()).describe('The target user ID list of Buzz'),
		}),
		response: z.looseObject({
			invalid_user_id_list: z.array(z.unknown()).describe('Invalid user ID').optional(),
		}),
	},
	'im.messages.urgent_phone': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('ID of the message to be buzzed'),
		}),
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型'),
		}),
		body: z.looseObject({
			user_id_list: z.array(z.unknown()).describe('The target user ID list of Buzz'),
		}),
		response: z.looseObject({
			invalid_user_id_list: z.array(z.unknown()).describe('Invalid user ID').optional(),
		}),
	},
	'im.messages.urgent_sms': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('ID of the message to be buzzed'),
		}),
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型'),
		}),
		body: z.looseObject({
			user_id_list: z.array(z.unknown()).describe('The target user ID list of Buzz'),
		}),
		response: z.looseObject({
			invalid_user_id_list: z.array(z.unknown()).describe('Invalid user ID').optional(),
		}),
	},
	'im.pins.create': {
		body: z.looseObject({
			message_id: z.string().describe('Message ID to be pinned'),
		}),
		response: z.looseObject({
			pin: z.looseObject({
				chat_id: z.string().describe('Chat ID of the pined message').optional(),
				create_time: z.string().describe('Creation time of pin (millisecond timestamp)').optional(),
				message_id: z.string().describe('Message ID of pin').optional(),
				operator_id: z.string().describe('Operator ID of pin').optional(),
				operator_id_type: z.string().describe('Operator ID type of pin').optional(),
			}).describe('Pin information').optional(),
		}),
	},
	'im.pins.delete': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('Message ID to be unpin'),
		}),
	},
	'im.pins.list': {
		query: z.looseObject({
			chat_id: z.string().describe('Group ID'),
			end_time: z.string().describe('End time of pin (millisecond timestamp)').optional(),
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('分页大小，用于限制一次请求返回的数据条目数').optional(),
			page_token: z.string().describe('下一页分页的token').optional(),
			start_time: z.string().describe('Start time of pin (millisecond timestamp)').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('是否还有更多项').optional(),
			items: z.array(z.looseObject({
				chat_id: z.string().describe('Chat ID of the pined message').optional(),
				create_time: z.string().describe('Creation time of pin (millisecond timestamp)').optional(),
				message_id: z.string().describe('Message ID of pin').optional(),
				operator_id: z.string().describe('Operator ID of pin').optional(),
				operator_id_type: z.string().describe('Operator ID type of pin').optional(),
			})).describe('Information of pin').optional(),
			page_token: z.string().describe('分页标记，当 has_more 为 true 时，会同时返回新的 page_token，否则不返回 page_token').optional(),
		}),
	},
	'im.reactions.batch_query': {
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('用户 ID 类型，控制接口返回值中表情添加者的ID').optional(),
		}),
		body: z.looseObject({
			page_size_per_message: z.number().int().describe('The maximum number of emojis that can be returned per message;Default value: 10').optional(),
			queries: z.array(z.looseObject({
				message_id: z.string().describe('Message ID').optional(),
				page_token: z.string().describe('分页标记，第一次请求不填，表示从头开始遍历').optional(),
			})).describe('Message to be inquired'),
			reaction_type: z.string().describe('The type of emoji to be queried.').optional(),
		}),
		response: z.looseObject({
			fail_msg_reaction_details: z.array(z.looseObject({
				fail_reason: z.string().describe('获取表情失败的原因').optional(),
				message_id: z.string().describe('Message ID').optional(),
			})).describe('Messages not successfully retrieved').optional(),
			success_msg_reaction_counts: z.array(z.looseObject({
				message_id: z.string().describe('Message ID').optional(),
				reaction_count: z.array(z.looseObject({
					count: z.string().describe('表情数量').optional(),
					reaction_type: z.string().describe('表情类型').optional(),
				})).describe('消息上不同表情的数量').optional(),
			})).describe('The statistics of the number of expressions successfully obtained').optional(),
			success_msg_reaction_details: z.array(z.looseObject({
				has_more: z.boolean().describe('是否还有更多项').optional(),
				message_id: z.string().describe('Message ID').optional(),
				message_reaction_items: z.array(z.looseObject({
					action_time: z.string().describe('表情添加时间').optional(),
					emoji_type: z.string().describe('表情类型').optional(),
					operator: z.record(z.string(), z.unknown()).describe('Operator Info').optional(),
					reaction_id: z.string().describe('表情ID').optional(),
				})).describe('emoji entity').optional(),
				page_token: z.string().describe('分页标记，当 has_more 为 true 时，会同时返回新的 page_token，否则不返回 page_token').optional(),
			})).describe('List of successfully obtained expressions').optional(),
		}),
	},
	'im.reactions.create': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('Message ID of the reaction to be added'),
		}),
		body: z.looseObject({
			reaction_type: z.looseObject({
				emoji_type: z.string().describe('Emoji type'),
			}).describe('Reaction type'),
		}),
		response: z.looseObject({
			action_time: z.string().describe('The time when the message emoticon reply was added').optional(),
			operator: z.looseObject({
				operator_id: z.string().describe('Operator ID').optional(),
				operator_type: z.string().describe('Operator identity').optional(),
			}).describe('Operator Info').optional(),
			reaction_id: z.string().describe('reaction资源ID').optional(),
			reaction_type: z.looseObject({
				emoji_type: z.string().describe('Emoji type').optional(),
			}).describe('Reaction type').optional(),
		}),
	},
	'im.reactions.delete': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('Message ID of the reaction to be deleted'),
			reaction_id: z.union([z.string(), z.number().transform(String)]).describe('ID of the reaction to be deleted, how to get the ID:'),
		}),
		response: z.looseObject({
			action_time: z.string().describe('The time when the message emoticon reply was added').optional(),
			operator: z.looseObject({
				operator_id: z.string().describe('Operator ID').optional(),
				operator_type: z.string().describe('Operator identity').optional(),
			}).describe('Operator Info').optional(),
			reaction_id: z.string().describe('reaction资源ID').optional(),
			reaction_type: z.looseObject({
				emoji_type: z.string().describe('Emoji type').optional(),
			}).describe('Reaction type').optional(),
		}),
	},
	'im.reactions.list': {
		pathParams: z.strictObject({
			message_id: z.union([z.string(), z.number().transform(String)]).describe('Message ID of the reaction to be obtained'),
		}),
		query: z.looseObject({
			page_size: z.preprocess((value) => (typeof value === 'string' && !value.trim() ? undefined : value), z.coerce.number().int()).describe('分页大小，用于限制一次请求返回的数据条目数').optional(),
			page_token: z.string().describe('分页标记，第一次请求不填，表示从头开始遍历').optional(),
			reaction_type: z.string().describe('The type of emoji to be queried.').optional(),
			user_id_type: z.enum(['open_id', 'union_id', 'user_id']).describe('当操作人为用户时返回用户ID的类型').optional(),
		}),
		response: z.looseObject({
			has_more: z.boolean().describe('是否还有更多项').optional(),
			items: z.array(z.looseObject({
				action_time: z.string().describe('The time when the message emoticon reply was added').optional(),
				operator: z.looseObject({
					operator_id: z.string().describe('Operator ID').optional(),
					operator_type: z.string().describe('Operator identity').optional(),
				}).describe('Operator Info').optional(),
				reaction_id: z.string().describe('reaction资源ID').optional(),
				reaction_type: z.looseObject({
					emoji_type: z.string().describe('Emoji type').optional(),
				}).describe('Reaction type').optional(),
			})).describe('A list of reactions').optional(),
			page_token: z.string().describe('分页标记，当 has_more 为 true 时，会同时返回新的 page_token，否则不返回 page_token').optional(),
		}),
	},
	'im.threads.forward': {
		pathParams: z.strictObject({
			thread_id: z.union([z.string(), z.number().transform(String)]).describe('The ID of the thread to be forwarded'),
		}),
		query: z.looseObject({
			receive_id_type: z.enum(['open_id', 'user_id', 'union_id', 'email', 'chat_id', 'thread_id']).describe('Message recipient ID type'),
			uuid: z.string().describe('A custom unique string sequence used to request deduplication when forwarding thread').optional(),
		}),
		body: z.looseObject({
			receive_id: z.string().describe('Message receiver ID'),
		}),
		response: z.looseObject({
			body: z.looseObject({
				content: z.string().describe('消息jsonContent').optional(),
			}).describe('消息内容,json结构').optional(),
			chat_id: z.string().describe('所属的群').optional(),
			create_time: z.string().describe('消息生成的时间戳(毫秒)').optional(),
			deleted: z.boolean().describe('消息是否被撤回').optional(),
			mentions: z.array(z.looseObject({
				id: z.string().describe('open_id of the mentioned user or bot').optional(),
				id_type: z.string().describe('被 @ 的用户或机器人 ID 类型').optional(),
				key: z.string().describe('被 @ 的用户或机器人序号').optional(),
				name: z.string().describe('被 @ 的用户或机器人的姓名').optional(),
				tenant_key: z.string().describe('租户唯一标识').optional(),
			})).describe('List of IDs of the mentioned users or bots').optional(),
			message_app_link: z.string().describe('消息跳转链接').optional(),
			message_id: z.string().describe('消息id open_message_id').optional(),
			message_position: z.string().describe('消息在普通群里面的位置信息，仅普通群可用').optional(),
			msg_type: z.string().describe('消息类型 text post card image等等').optional(),
			parent_id: z.string().describe('父消息的id open_message_id').optional(),
			root_id: z.string().describe('根消息id open_message_id').optional(),
			sender: z.looseObject({
				id: z.string().describe('该字段标识发送者的id').optional(),
				id_type: z.string().describe('该字段标识发送者的id类型').optional(),
				open_bot_id: z.string().describe('该字段表示bot发送者的openid').optional(),
				sender_i18n_names: z.looseObject({
					en_us: z.string().describe('English name').optional(),
					ja_jp: z.string().describe('Japanese name').optional(),
					zh_cn: z.string().describe('Chinese name').optional(),
				}).describe('Internationalized name of the group').optional(),
				sender_name: z.string().describe('该字段标识发送者的名称').optional(),
				sender_type: z.string().describe('该字段标识发送者的类型').optional(),
				tenant_key: z.string().describe('tenant key').optional(),
			}).describe('发送者，可以是用户或应用').optional(),
			sync_to_chat_info: z.looseObject({
				related_message_id: z.string().describe('关联的消息id').optional(),
				thread_id: z.string().describe('话题回复消息对应的根话题').optional(),
				type: z.number().int().describe('同步群消息对应的类型，分话题回复消息和同步的群消息').optional(),
			}).describe('话题回复的时候，选择了同步发送到群时相关的信息').optional(),
			thread_id: z.string().describe('消息所属的话题 ID').optional(),
			thread_message_position: z.string().describe('话题回复消息在话题回复里面的位置信息，仅话题回复生效').optional(),
			update_time: z.string().describe('消息更新的时间戳').optional(),
			updated: z.boolean().describe('消息是否被更新').optional(),
			upper_message_id: z.string().describe('合并消息的上一层级消息id open_message_id').optional(),
		}),
	},
} satisfies Record<string, FeishuApiSchemas>;
