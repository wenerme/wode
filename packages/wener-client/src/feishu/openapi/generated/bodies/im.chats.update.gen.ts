// Generated from larksuite/cli internal/registry/catalog @ b2b43630c560b00b5634e5614826801a94e1ae40 (MIT License, Copyright (c) 2026 Lark Technologies Pte. Ltd.). Do not edit.
// Regenerate: FEISHU_OPENAPI_CATALOG=<internal/registry/catalog> FEISHU_OPENAPI_COMMIT=<sha> node --import tsx packages/wener-client/scripts/generate-feishu-openapi.ts
import { z } from 'zod';

/** Request body of `im.chats.update`. */
export const FeishuApiImChatsUpdateBody = z.looseObject({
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
});
