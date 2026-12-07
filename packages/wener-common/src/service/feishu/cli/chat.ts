import { type ServiceCliInputContext, serviceCliString, serviceCliStrings } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import type { z } from 'zod';
import { FeishuApiImChatsCreateBody } from '@wener/client/feishu/openapi/bodies/im.chats.create';
import { feishuCreateChatPlan } from '../flows/message-chat';
import { feishuCheckListChats, feishuListChats } from '../flows/message-read';
import type { IFeishuService } from '../IFeishuService';
import * as s from '../schema';
import { feishuChatAnnouncementWriteCommand } from './chat-announcement';
import { feishuCommand } from './command';
import {
	feishuChoice,
	feishuEnum,
	feishuFlag,
	feishuList,
	feishuMemberChangeIdType,
	feishuMemberIdType,
	feishuOptions,
	feishuPageInput,
	feishuParseInput,
	feishuReadJson,
	feishuRequired,
	feishuUserIdType,
} from './input';
import { feishuCliTable } from './output';
import { feishuRefArg } from './ref';

const chatId = (context: Parameters<typeof feishuRefArg>[0]) => feishuRefArg(context, 0, 'Chat id', ['chat']);
/** Every positional chat ID (or link), at least one. */
const chatIds = ({ args, serviceConfig }: Parameters<typeof feishuRefArg>[0]) =>
	(args.length ? args : ['']).map((_, index) => feishuRefArg({ args, serviceConfig }, index, 'Chat id', ['chat']));
const chatSettings = [
	{ name: 'name', description: 'Chat name' },
	{ name: 'description', description: 'Chat description' },
	{
		name: 'data',
		description: 'Chat settings as a JSON object, @file or - for stdin, instead of --name and --description',
	},
	feishuOptions.userIdType,
];
const members = [
	{ name: 'member', description: 'Member ID; repeat for each member', repeatable: true },
	feishuOptions.memberChangeIdType,
];
const managers = [
	{
		name: 'manager',
		description: 'Member ID; repeat for each (add: 20 users, remove: 50 users; at most 5 bots)',
		repeatable: true,
	},
	feishuOptions.memberChangeIdType,
];

/** Whether a members result lists bots (`bot_id`), for its table. */
const bots = (value: unknown) => {
	const items = (value as { items?: unknown })?.items;
	return Array.isArray(items) && items.some((item) => (item as { bot_id?: unknown })?.bot_id !== undefined);
};

/** The members, bots, owner and kind `chat create` takes as flags, in the create body's field names. */
function createMembers(options: ServiceCliInputContext['options']): Record<string, unknown> {
	const users = serviceCliStrings(options, 'user')?.map((value) => value.trim());
	const bots = serviceCliStrings(options, 'bot')?.map((value) => value.trim());
	if (users && (users.length > 50 || users.some((value) => !value)))
		throw new ServiceCliInputError('--user takes 1 to 50 non-empty IDs');
	if (bots && (bots.length > 5 || bots.some((value) => !/^cli_[A-Za-z0-9]+$/u.test(value))))
		throw new ServiceCliInputError('--bot takes 1 to 5 app IDs (cli_xxx)');
	const owner = serviceCliString(options, 'owner')?.trim();
	if (owner === '') throw new ServiceCliInputError('--owner requires a value');
	const type = feishuEnum(options, 'type', ['private', 'public'] as const);
	if (options.type !== undefined && !type) throw new ServiceCliInputError('--type must be private or public');
	return {
		...(users ? { user_id_list: users } : {}),
		...(bots ? { bot_id_list: bots } : {}),
		...(owner ? { owner_id: owner } : {}),
		...(options.topic === true ? { chat_mode: 'topic' } : {}),
		...(type ? { chat_type: type } : {}),
	};
}

/** `--name`/`--description`, or a full `--data` settings object; never both. Reads input only after the gate. */
async function readChatSettings<T extends z.ZodType>(context: ServiceCliInputContext, schema: T): Promise<z.output<T>> {
	const { options } = context;
	const data = serviceCliString(options, 'data');
	const fields = { name: serviceCliString(options, 'name'), description: serviceCliString(options, 'description') };
	const flags = Object.values(fields).some((value) => value !== undefined);
	if ((data !== undefined) === flags)
		throw new ServiceCliInputError('Provide --name or --description, or use --data alone');
	// Validated against the catalog body schema here, so the error names the offending field.
	return feishuParseInput(schema, data === undefined ? fields : await feishuReadJson(context, data, 'data'));
}

/** Chats: listing, search, details, members, management, share links and the user's own chat settings. */
export const feishuChatCommands = [
	feishuCommand(['listChat', 'getChatUserSettings'], {
		pagination: { tools: ['listChat'] },
		group: 'chat',
		name: 'list',
		aliases: ['ls'],
		description:
			'List chats the caller belongs to: groups by default, single chats with --type p2p (user only); --exclude-muted leaves out chats the user muted (user only)',
		examples: [
			{ command: 'woctl feishu chat list --page-size 20' },
			{ command: 'woctl feishu chat list --type p2p --type group --as user --page-all' },
			{ command: 'woctl feishu chat list --exclude-muted --as user' },
		],
		options: [
			{ name: 'sort', description: 'Sort order: created or active' },
			{
				name: 'type',
				description: 'Chat kind: group or p2p (single chats, user only); repeat for both',
				repeatable: true,
			},
			{
				name: 'exclude-muted',
				description: "Leave out chats the user muted (reads the user's own settings, 10 chats a request; user only)",
				type: 'boolean',
			},
			feishuOptions.userIdType,
			...feishuOptions.page(100),
		],
		table: feishuCliTable('chats'),
		select: ({ options }) => (options['exclude-muted'] === true ? ['listChat', 'getChatUserSettings'] : 'listChat'),
		async orchestrate(context, { maxPages }) {
			const { options } = context;
			const types = serviceCliStrings(options, 'type')?.map((value) => {
				if (value !== 'group' && value !== 'p2p') throw new ServiceCliInputError('--type must be group or p2p');
				return value;
			});
			const input = {
				...feishuPageInput(options, 100),
				userIdType: feishuUserIdType(options),
				sortType: feishuChoice(options, 'sort', { created: 'ByCreateTimeAsc', active: 'ByActiveTimeDesc' } as const),
				...(types?.length ? { types } : {}),
				...(maxPages ? { maxPages } : {}),
				...(options['exclude-muted'] === true ? { excludeMuted: true } : {}),
			};
			// Single chats and the mute filter need the user: a bot is refused here, before any credential.
			feishuCheckListChats(input, context.identity);
			return (client: IFeishuService, { signal }) =>
				feishuListChats(client, input, {
					signal,
					...(context.identity === undefined ? {} : { identity: context.identity }),
				});
		},
	}),
	feishuCommand('searchChat', {
		pagination: {},
		group: 'chat',
		name: 'search',
		description: 'Search visible group chats as bot or user',
		examples: [{ command: 'woctl feishu chat search --query "Release team" --page-size 20' }],
		options: [{ name: 'query', description: 'Group search text' }, ...feishuOptions.page(100)],
		table: feishuCliTable('chatSearch'),
		input: ({ options }) => ({ query: feishuRequired(options, 'query'), ...feishuPageInput(options, 100) }),
	}),
	feishuCommand('getChat', {
		group: 'chat',
		name: 'get',
		argument: 'chat-id',
		description: 'Get chat information',
		examples: [{ command: 'woctl feishu chat get oc_xxx' }],
		options: [feishuOptions.userIdType],
		table: feishuCliTable('chat'),
		input: ({ args, options, serviceConfig }) => ({
			chatId: chatId({ args, serviceConfig }),
			userIdType: feishuUserIdType(options),
		}),
	}),
	feishuCommand(['listChatMember', 'listChatBots'], {
		pagination: { tools: ['listChatMember'] },
		group: 'chat',
		name: 'members',
		argument: 'chat-id',
		description: 'List chat members (users), or with --bots the bots in the chat (one list, not paged)',
		examples: [{ command: 'woctl feishu chat members oc_xxx' }, { command: 'woctl feishu chat members oc_xxx --bots' }],
		options: [
			{ name: 'bots', description: 'List the bots in the chat instead of the users', type: 'boolean' },
			feishuOptions.memberIdType,
			...feishuOptions.page(100),
		],
		table: (value) => (bots(value) ? feishuCliTable('chatBots')(value) : feishuCliTable('members')(value)),
		select({ options }) {
			if (options.bots !== true) return 'listChatMember';
			for (const name of ['member-id-type', 'page-size', 'page-token'])
				if (options[name] !== undefined) throw new ServiceCliInputError(`--${name} does not apply to --bots`);
			return 'listChatBots';
		},
		input: ({ args, options, serviceConfig }, tool) =>
			tool === 'listChatBots'
				? { chatId: chatId({ args, serviceConfig }) }
				: {
						chatId: chatId({ args, serviceConfig }),
						memberIdType: feishuMemberIdType(options),
						...feishuPageInput(options, 100),
					},
	}),
	feishuCommand(['createChat', 'createChatLink'], {
		group: 'chat',
		name: 'create',
		description:
			'Create a group chat as the bot: members (--user), bots (--bot), owner, a topic chat, public or private; --link also fetches its share link',
		examples: [
			{ command: 'woctl feishu chat create --name "Release" --yes' },
			{ command: 'woctl feishu chat create --name "Release" --user ou_a --user ou_b --owner ou_a --link --yes' },
			{ command: 'woctl feishu chat create --name "Topics" --topic --bot cli_xxx --yes' },
			{ command: 'woctl feishu chat create --data @chat.json --yes' },
		],
		options: [
			...chatSettings,
			{
				name: 'user',
				description: 'Member to invite (open_id unless --user-id-type); repeat, at most 50',
				repeatable: true,
			},
			{ name: 'bot', description: 'Bot to invite by app ID (cli_xxx); repeat, at most 5', repeatable: true },
			{ name: 'owner', description: 'Owner (a user ID of --user-id-type); the bot when omitted' },
			{ name: 'topic', description: 'Create a topic chat (chat_mode topic)', type: 'boolean' },
			{ name: 'type', description: 'Chat type: private (default) or public (needs a name of at least 2 characters)' },
			{ name: 'set-bot-manager', description: 'With --owner, keep the creating bot as a manager', type: 'boolean' },
			{ name: 'link', description: 'Also fetch the share link of the new chat', type: 'boolean' },
			{ name: 'link-validity', description: 'Share link validity: week (default), year or permanently' },
			{ name: 'uuid', description: 'Creation deduplication key, at most 50 characters' },
		],
		table: feishuCliTable('chat'),
		select({ options }) {
			if (options['link-validity'] !== undefined && options.link !== true)
				throw new ServiceCliInputError('--link-validity applies only to --link');
			return options.link === true ? ['createChat', 'createChatLink'] : 'createChat';
		},
		async steps(context) {
			const { options } = context;
			const members = createMembers(options);
			const settingFlags = Object.keys(members).length > 0;
			const data = serviceCliString(options, 'data');
			if (data !== undefined && settingFlags)
				throw new ServiceCliInputError('Provide the chat settings as flags, or use --data alone');
			if (options['set-bot-manager'] === true && members.owner_id === undefined && data === undefined)
				throw new ServiceCliInputError('--set-bot-manager applies with --owner');
			const fields = {
				userIdType: feishuUserIdType(options),
				uuid: serviceCliString(options, 'uuid'),
				...(feishuFlag(options, 'set-bot-manager') ? { setBotManager: true } : {}),
			};
			// Without --data, flags make the body (an empty body creates an unnamed private group, as Feishu allows).
			const body =
				data === undefined
					? feishuParseInput(FeishuApiImChatsCreateBody, {
							...members,
							...(serviceCliString(options, 'name') !== undefined ? { name: serviceCliString(options, 'name') } : {}),
							...(serviceCliString(options, 'description') !== undefined
								? { description: serviceCliString(options, 'description') }
								: {}),
						})
					: await readChatSettings(context, FeishuApiImChatsCreateBody);
			if (body.chat_type === 'public' && [...String(body.name ?? '').trim()].length < 2)
				throw new ServiceCliInputError('A public chat needs a name of at least 2 characters');
			const validity = feishuEnum(options, 'link-validity', ['week', 'year', 'permanently'] as const);
			const plan = feishuCreateChatPlan({
				chat: { ...fields, chat: body },
				...(options.link === true ? { link: validity ? { validityPeriod: validity } : {} } : {}),
			});
			return plan;
		},
	}),
	feishuCommand('updateChat', {
		group: 'chat',
		name: 'update',
		argument: 'chat-id',
		description: 'Update chat settings',
		examples: [{ command: 'woctl feishu chat update oc_xxx --description "Release room" --yes --confirm-high-risk' }],
		options: chatSettings,
		async input(context) {
			const id = chatId(context);
			const userIdType = feishuUserIdType(context.options);
			return {
				chatId: id,
				userIdType,
				chat: await readChatSettings(context, s.FeishuUpdateChatSettingsSchema),
			};
		},
	}),
	feishuCommand('addChatMembers', {
		group: 'chat',
		name: 'add-members',
		argument: 'chat-id',
		description: 'Add users or bots to a chat',
		examples: [{ command: 'woctl feishu chat add-members oc_xxx --member ou_a --member ou_b --yes' }],
		options: members,
		input: ({ args, options, serviceConfig }) => ({
			chatId: chatId({ args, serviceConfig }),
			ids: feishuList(options, 'member'),
			memberIdType: feishuMemberChangeIdType(options),
		}),
	}),
	feishuCommand('removeChatMembers', {
		group: 'chat',
		name: 'remove-members',
		argument: 'chat-id',
		description: 'Remove users or bots from a chat',
		examples: [{ command: 'woctl feishu chat remove-members oc_xxx --member ou_a --yes --confirm-high-risk' }],
		options: members,
		input: ({ args, options, serviceConfig }) => ({
			chatId: chatId({ args, serviceConfig }),
			ids: feishuList(options, 'member'),
			memberIdType: feishuMemberChangeIdType(options),
		}),
	}),
	feishuCommand('deleteChat', {
		group: 'chat',
		name: 'delete',
		argument: 'chat-id',
		description: 'Disband a group chat; its message history is not kept',
		examples: [{ command: 'woctl feishu chat delete oc_xxx --yes --confirm-high-risk' }],
		input: ({ args, serviceConfig }) => ({ chatId: chatId({ args, serviceConfig }) }),
	}),
	feishuCommand('addChatManagers', {
		group: 'chat',
		name: 'add-managers',
		argument: 'chat-id',
		description: 'Make chat members managers (at most 10 in a group, 20 in a super group)',
		examples: [{ command: 'woctl feishu chat add-managers oc_xxx --manager ou_a --yes' }],
		options: managers,
		input: ({ args, options, serviceConfig }) => ({
			chatId: chatId({ args, serviceConfig }),
			ids: feishuList(options, 'manager'),
			memberIdType: feishuMemberChangeIdType(options),
		}),
	}),
	feishuCommand('removeChatManagers', {
		group: 'chat',
		name: 'remove-managers',
		argument: 'chat-id',
		description: 'Remove chat managers; they stay members',
		examples: [{ command: 'woctl feishu chat remove-managers oc_xxx --manager ou_a --yes --confirm-high-risk' }],
		options: managers,
		input: ({ args, options, serviceConfig }) => ({
			chatId: chatId({ args, serviceConfig }),
			ids: feishuList(options, 'manager'),
			memberIdType: feishuMemberChangeIdType(options),
		}),
	}),
	feishuCommand('createChatLink', {
		group: 'chat',
		name: 'link',
		argument: 'chat-id',
		description: 'Get a share link of a group, valid for a week (default), a year or permanently',
		examples: [{ command: 'woctl feishu chat link oc_xxx --validity year --yes' }],
		options: [{ name: 'validity', description: 'week (default), year or permanently' }],
		input: ({ args, options, serviceConfig }) => {
			const validity = feishuEnum(options, 'validity', ['week', 'year', 'permanently'] as const);
			if (options.validity !== undefined && !validity)
				throw new ServiceCliInputError('--validity must be week, year or permanently');
			return { chatId: chatId({ args, serviceConfig }), ...(validity ? { validityPeriod: validity } : {}) };
		},
	}),
	feishuCommand('getChatUserSettings', {
		group: 'chat',
		name: 'settings',
		arguments: '<chat-id...>',
		description: "Read the signed-in user's own settings (muted, muted @all) in up to 10 chats (user identity only)",
		examples: [{ command: 'woctl feishu chat settings oc_a oc_b --as user' }],
		table: feishuCliTable('chatSettings'),
		input: ({ args, serviceConfig }) => ({ chatIds: chatIds({ args, serviceConfig }) }),
	}),
	feishuCommand('updateChatUserSettings', {
		group: 'chat',
		name: 'mute',
		arguments: '<chat-id...>',
		description:
			'Mute or unmute up to 10 chats for the signed-in user (their own setting; user identity only); --at-all also sets @all',
		examples: [
			{ command: 'woctl feishu chat mute oc_a --as user --yes' },
			{ command: 'woctl feishu chat mute oc_a --off --at-all --as user --yes' },
		],
		options: [
			{ name: 'off', description: 'Unmute instead', type: 'boolean' },
			{ name: 'at-all', description: 'Also mute (or unmute) @all messages', type: 'boolean' },
		],
		input: ({ args, options, serviceConfig }) => {
			const muted = options.off !== true;
			return {
				settings: chatIds({ args, serviceConfig }).map((id) => ({
					chatId: id,
					isMuted: muted,
					...(options['at-all'] === true ? { isMuteAtAll: muted } : {}),
				})),
			};
		},
	}),
	feishuCommand('getChatModeration', {
		pagination: {},
		group: 'chat',
		name: 'moderation',
		argument: 'chat-id',
		description: 'Read who may speak in a chat (moderation_setting) and the speakers of a moderator_list',
		examples: [{ command: 'woctl feishu chat moderation oc_xxx' }],
		options: [feishuOptions.userIdType, ...feishuOptions.page(100)],
		input: ({ args, options, serviceConfig }) => ({
			chatId: chatId({ args, serviceConfig }),
			userIdType: feishuUserIdType(options),
			...feishuPageInput(options, 100),
		}),
	}),
	feishuCommand('updateChatModeration', {
		group: 'chat',
		name: 'set-moderation',
		argument: 'chat-id',
		description:
			'Change who may speak: all_members, only_owner, or moderator_list with speakers added (--add) or removed (--remove)',
		examples: [
			{ command: 'woctl feishu chat set-moderation oc_xxx --setting only_owner --yes --confirm-high-risk' },
			{
				command:
					'woctl feishu chat set-moderation oc_xxx --setting moderator_list --add ou_a --yes --confirm-high-risk',
			},
		],
		options: [
			{ name: 'setting', description: 'all_members, only_owner or moderator_list' },
			{ name: 'add', description: 'User who may speak (moderator_list); repeat for each', repeatable: true },
			{
				name: 'remove',
				description: 'User who may no longer speak (moderator_list); repeat for each',
				repeatable: true,
			},
			feishuOptions.userIdType,
		],
		input: ({ args, options, serviceConfig }) => {
			const setting = feishuEnum(options, 'setting', ['all_members', 'only_owner', 'moderator_list'] as const);
			if (options.setting !== undefined && !setting)
				throw new ServiceCliInputError('--setting must be all_members, only_owner or moderator_list');
			return {
				chatId: chatId({ args, serviceConfig }),
				moderationSetting: setting,
				addIds: options.add !== undefined ? feishuList(options, 'add') : undefined,
				removeIds: options.remove !== undefined ? feishuList(options, 'remove') : undefined,
				userIdType: feishuUserIdType(options),
			};
		},
	}),
	feishuCommand('getChatNickname', {
		group: 'chat',
		name: 'nickname',
		argument: 'chat-id',
		description: "Read the signed-in user's own nickname in a chat (user identity only)",
		examples: [{ command: 'woctl feishu chat nickname oc_xxx --as user' }],
		input: ({ args, serviceConfig }) => ({ chatId: chatId({ args, serviceConfig }) }),
	}),
	feishuCommand(['setChatNickname', 'clearChatNickname'], {
		group: 'chat',
		name: 'set-nickname',
		argument: 'chat-id',
		description: "Set (--nickname) or clear (--clear) the signed-in user's own nickname in a chat (user identity only)",
		examples: [
			{ command: 'woctl feishu chat set-nickname oc_xxx --nickname "Ops" --as user --yes' },
			{ command: 'woctl feishu chat set-nickname oc_xxx --clear --as user --yes' },
		],
		options: [
			{ name: 'nickname', description: 'New nickname (at most 300 bytes)' },
			{ name: 'clear', description: 'Clear the nickname', type: 'boolean' },
		],
		select({ options }) {
			if ((options.nickname !== undefined) === (options.clear === true))
				throw new ServiceCliInputError('Provide exactly one of --nickname or --clear');
			return options.clear === true ? 'clearChatNickname' : 'setChatNickname';
		},
		input: ({ args, options, serviceConfig }, tool) => ({
			chatId: chatId({ args, serviceConfig }),
			...(tool === 'setChatNickname' ? { nickname: serviceCliString(options, 'nickname') } : {}),
		}),
	}),
	feishuCommand('listChatJoinRequests', {
		pagination: {},
		group: 'chat',
		name: 'join-requests',
		argument: 'chat-id',
		description: 'List pending requests to join a chat (as its owner or a manager; user identity only)',
		examples: [{ command: 'woctl feishu chat join-requests oc_xxx --as user' }],
		options: [feishuOptions.memberIdType, ...feishuOptions.page(100)],
		input: ({ args, options, serviceConfig }) => ({
			chatId: chatId({ args, serviceConfig }),
			memberIdType: feishuMemberIdType(options),
			...feishuPageInput(options, 100),
		}),
	}),
	feishuCommand('handleChatJoinRequests', {
		group: 'chat',
		name: 'handle-join-requests',
		argument: 'chat-id',
		description:
			'Approve (--approve) or reject (--reject) up to 50 requests to join a chat (owner or manager; user only)',
		examples: [
			{ command: 'woctl feishu chat handle-join-requests oc_xxx --approve ou_a --reject ou_b --as user --yes' },
		],
		options: [
			{ name: 'approve', description: 'Applicant to let in; repeat for each', repeatable: true },
			{ name: 'reject', description: 'Applicant to turn down; repeat for each', repeatable: true },
			feishuOptions.memberIdType,
		],
		input: ({ args, options, serviceConfig }) => {
			const approve = options.approve !== undefined ? feishuList(options, 'approve') : [];
			const reject = options.reject !== undefined ? feishuList(options, 'reject') : [];
			if (!approve.length && !reject.length) throw new ServiceCliInputError('Provide --approve or --reject');
			return {
				chatId: chatId({ args, serviceConfig }),
				items: [
					...approve.map((memberId) => ({ memberId, action: 'approve' as const })),
					...reject.map((memberId) => ({ memberId, action: 'reject' as const })),
				],
				memberIdType: feishuMemberIdType(options),
			};
		},
	}),
	feishuCommand('getChatAnnouncement', {
		group: 'chat',
		name: 'get-announcement',
		argument: 'chat-id',
		description: 'Get the basic information of the group announcement (revision and type); read only',
		examples: [{ command: 'woctl feishu chat get-announcement oc_xxx --json' }],
		options: [feishuOptions.userIdType],
		input: ({ args, options, serviceConfig }) => ({
			chatId: chatId({ args, serviceConfig }),
			userIdType: feishuUserIdType(options),
		}),
	}),
	feishuChatAnnouncementWriteCommand,
];
