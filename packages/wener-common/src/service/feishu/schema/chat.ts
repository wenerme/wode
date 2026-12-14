import { FeishuApiImChatsCreateBody } from '@wener/client/feishu/openapi/bodies/im.chats.create';
import { FeishuApiImChatsUpdateBody } from '@wener/client/feishu/openapi/bodies/im.chats.update';
import { z } from 'zod';
import { dryRun, FeishuUserIdTypeSchema, id, pageOf, pageSize, pageToken } from './common';
import { FeishuDocxClientTokenSchema } from './docs';

export const FeishuChatSchema = z.looseObject({
	chat_id: z.string().optional(),
	name: z.string().optional(),
	description: z.string().optional(),
	avatar: z.string().optional(),
	owner_id: z.string().optional(),
	owner_id_type: z.string().optional(),
	external: z.boolean().optional(),
	tenant_key: z.string().optional(),
	chat_status: z.string().optional(),
});
export const FeishuChatMemberSchema = z.looseObject({
	member_id: z.string().optional(),
	member_id_type: z.string().optional(),
	name: z.string().optional(),
	tenant_key: z.string().optional(),
});

/** Chat kinds a list may hold: groups (the default), single chats (only a user may list them), or both. */
export const FeishuChatTypeFilterSchema = z.enum(['group', 'p2p']);
export const FeishuListChatInputSchema = z
	.strictObject({
		userIdType: FeishuUserIdTypeSchema.optional(),
		sortType: z.enum(['ByCreateTimeAsc', 'ByActiveTimeDesc']).optional(),
		types: z
			.array(FeishuChatTypeFilterSchema)
			.min(1)
			.max(2)
			.refine((value) => new Set(value).size === value.length, 'Duplicate chat type')
			.optional(),
		pageSize: pageSize(100),
		pageToken,
	})
	.default({});
export const FeishuListChatOutputSchema = pageOf(FeishuChatSchema);

export const FeishuSearchChatInputSchema = z.strictObject({
	query: z.string().trim().min(1).max(512),
	pageSize: pageSize(100),
	pageToken,
});
export const FeishuSearchChatOutputSchema = pageOf(z.looseObject({ meta_data: FeishuChatSchema.optional() })).extend({
	total: z.number().int().nonnegative().optional(),
	notice: z.string().optional(),
});

export const FeishuGetChatInputSchema = z.strictObject({ chatId: id, userIdType: FeishuUserIdTypeSchema.optional() });
export const FeishuGetChatOutputSchema = FeishuChatSchema;

export const FeishuListChatMemberInputSchema = z.strictObject({
	chatId: id,
	memberIdType: FeishuUserIdTypeSchema.optional(),
	pageSize: pageSize(100),
	pageToken,
});
export const FeishuListChatMemberOutputSchema = pageOf(FeishuChatMemberSchema).extend({
	memberTotal: z.number().int().optional(),
});

/**
 * Chat settings sent as the request body. The generated catalog schemas carry the documented field
 * types and enums (for example `group_message_type: chat | thread`); unknown fields pass through.
 */
export const FeishuCreateChatInputSchema = z.strictObject({
	dryRun,
	chat: FeishuApiImChatsCreateBody,
	userIdType: FeishuUserIdTypeSchema.optional(),
	uuid: z.string().min(1).max(50).optional(),
	/** With a user as `owner_id`, keep the creating bot as a manager. */
	setBotManager: z.boolean().optional(),
});
export const FeishuCreateChatOutputSchema = FeishuChatSchema;
/** Chat settings to change: at least one. */
export const FeishuUpdateChatSettingsSchema = FeishuApiImChatsUpdateBody.refine(
	(value) => Object.keys(value).length > 0,
	'Provide at least one chat setting',
);
export const FeishuUpdateChatInputSchema = z.strictObject({
	dryRun,
	chatId: id,
	chat: FeishuUpdateChatSettingsSchema,
	userIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuUpdateChatOutputSchema = z.looseObject({});
export const FeishuChatMemberIdTypeSchema = z.enum(['open_id', 'union_id', 'user_id', 'app_id']);
export const FeishuChatMembersInputSchema = z.strictObject({
	dryRun,
	chatId: id,
	ids: z.array(id).min(1).max(50),
	memberIdType: FeishuChatMemberIdTypeSchema.optional(),
});
export const FeishuChatMembersOutputSchema = z.looseObject({
	invalid_id_list: z.array(z.unknown()).optional(),
	not_existed_id_list: z.array(z.unknown()).optional(),
	pending_approval_id_list: z.array(z.unknown()).optional(),
});

export const FeishuDeleteChatInputSchema = z.strictObject({ dryRun, chatId: id });
export const FeishuDeleteChatOutputSchema = z.looseObject({});
/**
 * Manager IDs per request, as the `add_managers`/`delete_managers` notes: adding takes at most 20 users (a group
 * holds 10 managers, a super group 20; the group limit is Feishu's to check) and removing at most 50 users; either
 * takes at most 5 bots (`app_id`).
 */
const managers = (users: number) =>
	z
		.strictObject({
			dryRun,
			chatId: id,
			ids: z.array(id).min(1).max(users),
			memberIdType: FeishuChatMemberIdTypeSchema.optional(),
		})
		.refine(({ ids, memberIdType }) => memberIdType !== 'app_id' || ids.length <= 5, 'At most 5 bots per request');
export const FeishuAddChatManagersInputSchema = managers(20);
export const FeishuRemoveChatManagersInputSchema = managers(50);
export const FeishuChatManagersOutputSchema = z.looseObject({
	chat_managers: z.array(z.unknown()).optional(),
	chat_bot_managers: z.array(z.unknown()).optional(),
});
export const FeishuGetChatAnnouncementInputSchema = z.strictObject({
	chatId: id,
	userIdType: FeishuUserIdTypeSchema.optional(),
});
/**
 * The announcement's basic information. Feishu returns `create_time`/`update_time` as Unix-second numbers (and the
 * same instants as strings in `create_time_v2`/`update_time_v2`); either form is accepted.
 */
export const FeishuGetChatAnnouncementOutputSchema = z.looseObject({
	revision_id: z.number().optional(),
	announcement_type: z.string().optional(),
	create_time: z.union([z.number(), z.string()]).optional(),
	update_time: z.union([z.number(), z.string()]).optional(),
	create_time_v2: z.union([z.number(), z.string()]).optional(),
	update_time_v2: z.union([z.number(), z.string()]).optional(),
	owner_id: z.string().optional(),
	modifier_id: z.string().optional(),
});

/** Upgraded (docx) announcement blocks: a read of every block, and flat writes under the page block. */
const announcementRevision = z.number().int().min(-1);
const announcementBlockId = z.string().trim().min(1).max(256);
/** Blocks per create request, as the docx children API takes at most 50. */
export const FEISHU_ANNOUNCEMENT_CHILDREN_MAX = 50;
export const FeishuListChatAnnouncementBlocksInputSchema = z.strictObject({
	chatId: id,
	pageSize: pageSize(500),
	pageToken,
	revisionId: announcementRevision.optional(),
	userIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuListChatAnnouncementBlocksOutputSchema = pageOf(
	z.looseObject({
		block_id: z.string().optional(),
		block_type: z.number().optional(),
		children: z.array(z.string()).optional(),
	}),
);
/** One flat block: the announcement takes no nested children and assigns the IDs itself. */
const announcementChild = z
	.looseObject({ block_type: z.number().int().positive() })
	.refine((block) => !('block_id' in block) && !('children' in block), 'An announcement block takes no ID or children');
export const FeishuCreateChatAnnouncementBlocksInputSchema = z.strictObject({
	dryRun,
	chatId: id,
	blockId: announcementBlockId,
	children: z.array(announcementChild).min(1).max(FEISHU_ANNOUNCEMENT_CHILDREN_MAX),
	index: z.number().int().min(0).optional(),
	revisionId: announcementRevision.optional(),
	clientToken: FeishuDocxClientTokenSchema.optional(),
});
const announcementRevised = { revision_id: z.number().int().min(0), client_token: z.string().optional() };
export const FeishuCreateChatAnnouncementBlocksOutputSchema = z.looseObject({
	...announcementRevised,
	children: z.array(z.looseObject({ block_id: z.string().optional() })).optional(),
});
export const FeishuDeleteChatAnnouncementBlocksInputSchema = z
	.strictObject({
		dryRun,
		chatId: id,
		blockId: announcementBlockId,
		startIndex: z.number().int().min(0),
		endIndex: z.number().int().min(1),
		revisionId: announcementRevision.optional(),
		clientToken: FeishuDocxClientTokenSchema.optional(),
	})
	.refine(({ startIndex, endIndex }) => endIndex > startIndex, 'endIndex must be greater than startIndex');
export const FeishuDeleteChatAnnouncementBlocksOutputSchema = z.looseObject(announcementRevised);

/** The caller's single chats with each user (open_id by default): a user's with another user or a bot, a bot's with a user. */
export const FeishuGetP2pChatsInputSchema = z.strictObject({
	userIds: z.array(id).min(1).max(50),
	userIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuGetP2pChatsOutputSchema = z.looseObject({
	p2p_chats: z
		.array(
			z.looseObject({
				chat_id: z.string().optional(),
				chatter_id1: z.string().optional(),
				chatter_id2: z.string().optional(),
			}),
		)
		.optional(),
});

export const FeishuChatLinkValiditySchema = z.enum(['week', 'year', 'permanently']);
export const FeishuCreateChatLinkInputSchema = z.strictObject({
	dryRun,
	chatId: id,
	validityPeriod: FeishuChatLinkValiditySchema.optional(),
});
/** `expire_time` is Unix seconds, a string as observed (live 2026-11-28); a number is accepted too. */
export const FeishuCreateChatLinkOutputSchema = z.looseObject({
	share_link: z.string().optional(),
	expire_time: z.union([z.string(), z.number()]).optional(),
	is_permanent: z.boolean().optional(),
});

export const FeishuListChatBotsInputSchema = z.strictObject({ chatId: id });
export const FeishuListChatBotsOutputSchema = z.looseObject({
	items: z.array(z.looseObject({ bot_id: z.string().optional(), bot_name: z.string().optional() })),
});

/** The calling user's own settings in up to 10 chats per request (Feishu refuses 11, live 2026-11-28). */
export const FEISHU_CHAT_SETTINGS_MAX = 10;
export const FeishuGetChatUserSettingsInputSchema = z.strictObject({
	chatIds: z.array(id).min(1).max(FEISHU_CHAT_SETTINGS_MAX),
});
const invalidIds = z.array(z.looseObject({ id: z.string().optional(), msg: z.string().optional() })).optional();
export const FeishuGetChatUserSettingsOutputSchema = z.looseObject({
	items: z
		.array(
			z.looseObject({
				chat_id: z.string().optional(),
				is_muted: z.boolean().optional(),
				is_mute_at_all: z.boolean().optional(),
			}),
		)
		.optional(),
	invalid_ids: invalidIds,
});
export const FeishuUpdateChatUserSettingsInputSchema = z.strictObject({
	dryRun,
	settings: z
		.array(
			z
				.strictObject({ chatId: id, isMuted: z.boolean().optional(), isMuteAtAll: z.boolean().optional() })
				.refine(
					(value) => value.isMuted !== undefined || value.isMuteAtAll !== undefined,
					'Provide isMuted or isMuteAtAll',
				),
		)
		.min(1)
		.max(FEISHU_CHAT_SETTINGS_MAX),
});
export const FeishuUpdateChatUserSettingsOutputSchema = z.looseObject({ invalid_ids: invalidIds });

export const FeishuChatModerationSettingSchema = z.enum(['all_members', 'only_owner', 'moderator_list']);
export const FeishuGetChatModerationInputSchema = z.strictObject({
	chatId: id,
	userIdType: FeishuUserIdTypeSchema.optional(),
	pageSize: pageSize(100),
	pageToken,
});
export const FeishuGetChatModerationOutputSchema = pageOf(
	z.looseObject({
		user_id: z.string().optional(),
		user_id_type: z.string().optional(),
		tenant_key: z.string().optional(),
	}),
).extend({ moderation_setting: z.string().optional() });
/** Speakers added or removed apply to `moderator_list`; Feishu checks the rest. */
export const FeishuUpdateChatModerationInputSchema = z
	.strictObject({
		dryRun,
		chatId: id,
		moderationSetting: FeishuChatModerationSettingSchema.optional(),
		addIds: z.array(id).min(1).max(50).optional(),
		removeIds: z.array(id).min(1).max(50).optional(),
		userIdType: FeishuUserIdTypeSchema.optional(),
	})
	.refine(
		(value) => value.moderationSetting !== undefined || value.addIds !== undefined || value.removeIds !== undefined,
		'Provide a setting or speakers to add or remove',
	)
	.refine(
		(value) =>
			(!value.addIds && !value.removeIds) ||
			value.moderationSetting === undefined ||
			value.moderationSetting === 'moderator_list',
		'Speakers apply to the moderator_list setting',
	);
export const FeishuUpdateChatModerationOutputSchema = z.looseObject({});

export const FeishuChatNicknameInputSchema = z.strictObject({ chatId: id });
export const FeishuGetChatNicknameOutputSchema = z.looseObject({ nickname: z.string().optional() });
/** Feishu takes a non-empty nickname of at most 300 bytes. */
export const FeishuSetChatNicknameInputSchema = z.strictObject({
	dryRun,
	chatId: id,
	nickname: z
		.string()
		.min(1)
		.refine((value) => Boolean(value.trim()) && new TextEncoder().encode(value).byteLength <= 300, {
			message: 'nickname must be non-blank and at most 300 bytes',
		}),
});
export const FeishuClearChatNicknameInputSchema = z.strictObject({ dryRun, chatId: id });
export const FeishuChatNicknameWriteOutputSchema = z.looseObject({});

export const FeishuListChatJoinRequestsInputSchema = z.strictObject({
	chatId: id,
	memberIdType: FeishuUserIdTypeSchema.optional(),
	pageSize: pageSize(100),
	pageToken,
});
const joinMember = z.looseObject({
	member_id: z.string().optional(),
	member_type: z.string().optional(),
	app_id: z.string().optional(),
	name: z.string().optional(),
});
export const FeishuListChatJoinRequestsOutputSchema = pageOf(
	z.looseObject({
		applicant: joinMember.optional(),
		inviter: joinMember.optional(),
		apply_source: z.string().optional(),
		apply_time: z.union([z.number(), z.string()]).optional(),
		reason: z.string().optional(),
	}),
).extend({ total: z.number().int().optional() });
export const FeishuHandleChatJoinRequestsInputSchema = z.strictObject({
	dryRun,
	chatId: id,
	items: z
		.array(z.strictObject({ memberId: id, action: z.enum(['approve', 'reject']) }))
		.min(1)
		.max(50)
		.refine((items) => new Set(items.map((item) => item.memberId)).size === items.length, 'Duplicate memberId'),
	memberIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuHandleChatJoinRequestsOutputSchema = z.looseObject({
	results: z
		.array(
			z.looseObject({
				member_id: z.string().optional(),
				action: z.string().optional(),
				result: z.string().optional(),
				error_code: z.union([z.string(), z.number()]).optional(),
				error_message: z.string().optional(),
			}),
		)
		.optional(),
});
