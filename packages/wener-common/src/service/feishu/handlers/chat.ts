import type { FeishuChatContract } from '../contract/chat';
import type { FeishuHandlers, FeishuInputChecks } from './types';

export const feishuChatHandlers: FeishuHandlers<keyof typeof FeishuChatContract> = {
	listChat: (client, input, { call }) => client.im.chat.list(input, call),
	searchChat: (client, input, { call }) => client.im.chat.search(input, call),
	getChat: (client, input, { call }) => client.im.chat.get(input, call),
	listChatMember: (client, input, { call }) => client.im.chat.listMembers(input, call),
	listChatBots: (client, input, { call }) => client.im.chat.listBots(input, call),
	getP2pChats: (client, { userIds, userIdType }, { call }) =>
		client.im.chat.p2pChats({ chatterIds: userIds, chatterIdType: userIdType }, call),
	createChat: (client, input, { call }) => client.im.chat.create(input, call),
	createChatLink: (client, input, { call }) => client.im.chat.createLink(input, call),
	getChatUserSettings: (client, input, { call }) => client.im.chat.getUserSettings(input, call),
	updateChatUserSettings: (client, input, { call }) => client.im.chat.updateUserSettings(input, call),
	getChatModeration: (client, input, { call }) => client.im.chat.getModeration(input, call),
	updateChatModeration: (client, input, { call }) => client.im.chat.updateModeration(input, call),
	getChatNickname: (client, input, { call }) => client.im.chat.getNickname(input, call),
	setChatNickname: (client, input, { call }) => client.im.chat.setNickname(input, call),
	clearChatNickname: (client, input, { call }) => client.im.chat.clearNickname(input, call),
	listChatJoinRequests: (client, input, { call }) => client.im.chat.listJoinRequests(input, call),
	handleChatJoinRequests: (client, input, { call }) => client.im.chat.handleJoinRequests(input, call),
	updateChat: (client, input, { call }) => client.im.chat.update(input, call),
	addChatMembers: (client, input, { call }) => client.im.chat.addMembers(input, call),
	removeChatMembers: (client, input, { call }) => client.im.chat.removeMembers(input, call),
	deleteChat: (client, input, { call }) => client.im.chat.delete(input, call),
	addChatManagers: (client, input, { call }) => client.im.chat.addManagers(input, call),
	removeChatManagers: (client, input, { call }) => client.im.chat.removeManagers(input, call),
	getChatAnnouncement: (client, input, { call }) => client.im.chat.getAnnouncement(input, call),
	listChatAnnouncementBlocks: (client, input, { call }) => client.im.chat.listAnnouncementBlocks(input, call),
	createChatAnnouncementBlocks: (client, input, { call }) => client.im.chat.createAnnouncementBlocks(input, call),
	deleteChatAnnouncementBlocks: (client, input, { call }) => client.im.chat.deleteAnnouncementBlocks(input, call),
};

/** Feishu refuses single chats to a tenant token (232001, live 2026-11-28); say so before any credential is read. */
export const feishuChatInputChecks: FeishuInputChecks = {
	listChat: (input, { identity }) =>
		identity === 'tenant' && input.types?.includes('p2p') ? 'Only a user can list single chats (types p2p)' : undefined,
};
