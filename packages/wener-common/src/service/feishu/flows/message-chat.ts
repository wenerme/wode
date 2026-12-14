import { z } from 'zod';
import type { FeishuServiceInputs } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import { type FeishuFlowOptions, feishuAsRecord } from './bind';
import { type FeishuFlowPreview, type FeishuPlan, type FeishuStep, feishuRunPlan, feishuStep } from './plan';

/**
 * Creating a group chat, as lark-cli `+chat-create` does: the chat (members, bots, owner, mode, type) is created, then,
 * when asked, its share link is fetched as the same caller. lark-cli drops a link that fails; here a failed link is a
 * partial flow whose report names the new `chat_id`, so the chat is never lost from view.
 */

export const FeishuChatIdSchema = z.string().regex(/^oc_[A-Za-z0-9_-]{1,252}$/u);

export interface FeishuCreateChatInput {
	/** The `createChat` input: the chat settings body, user ID type, deduplication key, and `setBotManager`. */
	chat: Omit<FeishuServiceInputs['createChat'], 'dryRun'>;
	/** Fetch the share link after the chat exists, valid for a week (the default), a year or permanently. */
	link?: { validityPeriod?: 'week' | 'year' | 'permanently' };
}

const CREATE_TOOLS = ['createChat', 'createChatLink'] as const;

/**
 * The plan of {@link feishuCreateChat}: one `createChat` step (a plain step list, so it makes one call), or with `link`
 * a plan that adds a `createChatLink` step reading the new `chat_id`, whose result is the created chat with the link
 * under `link`.
 */
export function feishuCreateChatPlan(input: FeishuCreateChatInput): readonly FeishuStep[] | FeishuPlan {
	const create = (keep?: (output: unknown) => void) =>
		feishuStep({
			tool: 'createChat',
			input: () => input.chat,
			...(keep
				? {
						produces: { name: 'chat_id', format: FeishuChatIdSchema, read: (output) => feishuAsRecord(output).chat_id },
						confirmed: keep,
					}
				: {}),
		});
	const link = input.link;
	if (!link) return [create()];
	let created: Record<string, unknown> | undefined;
	const steps = (): FeishuStep[] => [
		create((output) => {
			created = feishuAsRecord(output);
		}),
		feishuStep({
			tool: 'createChatLink',
			label: 'share link',
			uses: ['chat_id'],
			input: (values) => ({
				chatId: values.chat_id!,
				...(link.validityPeriod ? { validityPeriod: link.validityPeriod } : {}),
			}),
		}),
	];
	return {
		build: async () => steps(),
		preview: () => ({ steps: steps() }),
		progress: (completed, values) =>
			completed && values.chat_id
				? `the chat ${values.chat_id} was created; get its share link with: woctl feishu chat link ${values.chat_id}`
				: 'no chat was created',
		detail: (completed, values) => (completed && values.chat_id ? { chat_id: values.chat_id } : {}),
		result: ({ output }) => {
			const { steps: _made, ...answer } = feishuAsRecord(output);
			return { ...created, link: answer };
		},
	};
}

/**
 * Create a group chat as the bot and, with `link`, fetch its share link, both as one caller. A dry run previews both
 * requests. When the link fails after the chat was created, the {@link FeishuFlowError} report is `partial` and its
 * `detail.chat_id` names the chat.
 */
export async function feishuCreateChat(
	service: IFeishuService,
	input: FeishuCreateChatInput,
	options: FeishuFlowOptions = {},
): Promise<Record<string, unknown> | FeishuFlowPreview> {
	return (await feishuRunPlan(service, 'chat create', feishuCreateChatPlan(input), CREATE_TOOLS, options)) as
		| Record<string, unknown>
		| FeishuFlowPreview;
}
