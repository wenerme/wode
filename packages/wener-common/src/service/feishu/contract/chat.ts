import { FeishuApiImChatsCreateBody } from '@wener/client/feishu/openapi/bodies/im.chats.create';
import { FeishuApiImChatsUpdateBody } from '@wener/client/feishu/openapi/bodies/im.chats.update';
import * as s from '../schema';
import { previewable } from '../schema/common';
import { both, bot, feishu, highRisk, read, write } from './meta';

export const FeishuChatContract = {
	listChat: feishu
		.input(s.FeishuListChatInputSchema)
		.output(s.FeishuListChatOutputSchema)
		.meta(
			read(
				both,
				'List chats the caller belongs to, paginated with pageToken; single chats (types p2p) for a user only.',
			),
		),
	searchChat: feishu
		.input(s.FeishuSearchChatInputSchema)
		.output(s.FeishuSearchChatOutputSchema)
		.meta(read(both, 'Search visible group chats as bot or user, paginated with pageToken.')),
	getChat: feishu
		.input(s.FeishuGetChatInputSchema)
		.output(s.FeishuGetChatOutputSchema)
		.meta(read(both, 'Get chat information.', { catalog: 'im.chats.get' })),
	listChatMember: feishu
		.input(s.FeishuListChatMemberInputSchema)
		.output(s.FeishuListChatMemberOutputSchema)
		.meta(read(both, 'List chat members, paginated with pageToken.', { catalog: 'im.chat.members.get' })),
	listChatBots: feishu
		.input(s.FeishuListChatBotsInputSchema)
		.output(s.FeishuListChatBotsOutputSchema)
		.meta(read(both, 'List the bots in a chat.', { catalog: 'im.chat.members.bots' })),
	getP2pChats: feishu
		.input(s.FeishuGetP2pChatsInputSchema)
		.output(s.FeishuGetP2pChatsOutputSchema)
		.meta(read(both, "Find the caller's single chats with up to 50 users (a bot finds its chats with users).")),
	createChat: feishu
		.input(s.FeishuCreateChatInputSchema)
		.output(previewable(s.FeishuCreateChatOutputSchema))
		.meta(
			write(bot, 'Create a group chat as the bot; requires a writable service.', {
				catalog: 'im.chats.create',
				previewFields: { json: Object.keys(FeishuApiImChatsCreateBody.shape) },
			}),
		),
	updateChat: feishu
		.input(s.FeishuUpdateChatInputSchema)
		.output(previewable(s.FeishuUpdateChatOutputSchema))
		.meta(
			highRisk(both, 'Update chat settings; a high-risk write.', {
				catalog: 'im.chats.update',
				previewFields: { json: Object.keys(FeishuApiImChatsUpdateBody.shape) },
			}),
		),
	addChatMembers: feishu
		.input(s.FeishuChatMembersInputSchema)
		.output(previewable(s.FeishuChatMembersOutputSchema))
		.meta(write(both, 'Add members to a chat; requires a writable service.', { catalog: 'im.chat.members.create' })),
	removeChatMembers: feishu
		.input(s.FeishuChatMembersInputSchema)
		.output(previewable(s.FeishuChatMembersOutputSchema))
		.meta(highRisk(both, 'Remove members from a chat; a high-risk write.', { catalog: 'im.chat.members.delete' })),
	// Not in the generated catalog or the lark-cli shortcuts; identities follow lark-openapi-mcp `im_v1`/`docx_v1`
	// (tenant and user for each), risks mirror members: disbanding and removing managers are high-risk.
	deleteChat: feishu
		.input(s.FeishuDeleteChatInputSchema)
		.output(previewable(s.FeishuDeleteChatOutputSchema))
		.meta(highRisk(both, 'Disband a group chat; its history is not kept. A high-risk write.')),
	addChatManagers: feishu
		.input(s.FeishuAddChatManagersInputSchema)
		.output(previewable(s.FeishuChatManagersOutputSchema))
		.meta(write(both, 'Make chat members managers.', { catalog: 'im.chat.managers.add_managers' })),
	// Stricter than the catalog entry (write); see `StricterThanCatalog` in catalog.test.ts.
	removeChatManagers: feishu
		.input(s.FeishuRemoveChatManagersInputSchema)
		.output(previewable(s.FeishuChatManagersOutputSchema))
		.meta(
			highRisk(both, 'Remove chat managers (they stay members); a high-risk write.', {
				catalog: 'im.chat.managers.delete_managers',
			}),
		),
	createChatLink: feishu
		.input(s.FeishuCreateChatLinkInputSchema)
		.output(previewable(s.FeishuCreateChatLinkOutputSchema))
		.meta(
			write(both, 'Get a share link of a group, valid for a week, a year or permanently.', {
				catalog: 'im.chats.link',
				previewFields: { values: ['validity_period'] },
			}),
		),
	getChatUserSettings: feishu
		.input(s.FeishuGetChatUserSettingsInputSchema)
		.output(s.FeishuGetChatUserSettingsOutputSchema)
		.meta(
			read(['user'], "Read the signed-in user's own settings (mute) in up to 10 chats; user only.", {
				catalog: 'im.chat.user_setting.batch_query',
			}),
		),
	updateChatUserSettings: feishu
		.input(s.FeishuUpdateChatUserSettingsInputSchema)
		.output(previewable(s.FeishuUpdateChatUserSettingsOutputSchema))
		.meta(
			write(['user'], "Change the signed-in user's own settings (mute) in up to 10 chats; user only.", {
				catalog: 'im.chat.user_setting.batch_update',
			}),
		),
	getChatModeration: feishu
		.input(s.FeishuGetChatModerationInputSchema)
		.output(s.FeishuGetChatModerationOutputSchema)
		.meta(read(both, 'Read who may speak in a chat, paginated with pageToken.', { catalog: 'im.chat.moderation.get' })),
	// Stricter than the catalog entry (write); see `StricterThanCatalog` in catalog.test.ts.
	updateChatModeration: feishu
		.input(s.FeishuUpdateChatModerationInputSchema)
		.output(previewable(s.FeishuUpdateChatModerationOutputSchema))
		.meta(
			highRisk(both, 'Change who may speak in a chat (it can silence every member); a high-risk write.', {
				catalog: 'im.chat.moderation.update',
				previewFields: { values: ['moderation_setting'] },
			}),
		),
	getChatNickname: feishu
		.input(s.FeishuChatNicknameInputSchema)
		.output(s.FeishuGetChatNicknameOutputSchema)
		.meta(
			read(['user'], "Read the signed-in user's own nickname in a chat; user only.", {
				catalog: 'im.chat.nickname.get',
			}),
		),
	setChatNickname: feishu
		.input(s.FeishuSetChatNicknameInputSchema)
		.output(previewable(s.FeishuChatNicknameWriteOutputSchema))
		.meta(
			write(['user'], "Set the signed-in user's own nickname in a chat; user only.", {
				catalog: 'im.chat.nickname.update',
			}),
		),
	clearChatNickname: feishu
		.input(s.FeishuClearChatNicknameInputSchema)
		.output(previewable(s.FeishuChatNicknameWriteOutputSchema))
		.meta(
			write(['user'], "Clear the signed-in user's own nickname in a chat; user only.", {
				catalog: 'im.chat.nickname.delete',
			}),
		),
	listChatJoinRequests: feishu
		.input(s.FeishuListChatJoinRequestsInputSchema)
		.output(s.FeishuListChatJoinRequestsOutputSchema)
		.meta(
			read(['user'], 'List pending requests to join a chat (owner or manager), paginated; user only.', {
				catalog: 'im.chat.join_requests.list',
			}),
		),
	handleChatJoinRequests: feishu
		.input(s.FeishuHandleChatJoinRequestsInputSchema)
		.output(previewable(s.FeishuHandleChatJoinRequestsOutputSchema))
		.meta(
			write(['user'], 'Approve or reject up to 50 requests to join a chat (owner or manager); user only.', {
				catalog: 'im.chat.join_requests.handle',
			}),
		),
	getChatAnnouncement: feishu
		.input(s.FeishuGetChatAnnouncementInputSchema)
		.output(s.FeishuGetChatAnnouncementOutputSchema)
		.meta(read(both, 'Get the basic information of the upgraded group announcement (docx).')),
	// The announcement block APIs are not in the catalog; identities follow lark-openapi-mcp `docx_v1`
	// `chatAnnouncementBlock.list` and `chatAnnouncementBlockChildren.create|batchDelete` (tenant and user), and the
	// risks mirror the Docx block writes (create write, delete high-risk).
	listChatAnnouncementBlocks: feishu
		.input(s.FeishuListChatAnnouncementBlocksInputSchema)
		.output(s.FeishuListChatAnnouncementBlocksOutputSchema)
		.meta(read(both, 'List the blocks of the upgraded group announcement, paginated.')),
	createChatAnnouncementBlocks: feishu
		.input(s.FeishuCreateChatAnnouncementBlocksInputSchema)
		.output(previewable(s.FeishuCreateChatAnnouncementBlocksOutputSchema))
		.meta(write(both, 'Create up to 50 flat blocks under a block of the group announcement, at a revision.')),
	deleteChatAnnouncementBlocks: feishu
		.input(s.FeishuDeleteChatAnnouncementBlocksInputSchema)
		.output(previewable(s.FeishuDeleteChatAnnouncementBlocksOutputSchema))
		.meta(highRisk(both, 'Delete a range of child blocks from the group announcement, at a revision.')),
};
