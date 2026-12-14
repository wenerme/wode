import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuAnnouncementSurface, feishuBlockWritePlan } from '../flows/blocks';
import {
	feishuBlockWriteInput,
	feishuBlockWriteMode,
	feishuBlockWriteOptions,
	feishuImagesUnsupported,
} from './block-writer';
import { feishuCommand } from './command';
import { feishuRefArg } from './ref';

/**
 * `chat update-announcement`: Markdown into the upgraded (docx) group announcement, through the same block write as
 * `docs write` (`flows/blocks.ts`: server conversion, image refusal, batches chained by revision, idempotency tokens,
 * write-then-delete overwrite with its layout check, and the partial and unknown outcome reports). The announcement
 * has no descendant API, only `children` create, one level at a time, so only flat content is written (paragraphs,
 * headings, list items, code, dividers), and nested content is refused before any write.
 */

const TOOLS = [
	'convertDocxMarkdown',
	'getChatAnnouncement',
	'listChatAnnouncementBlocks',
	'createChatAnnouncementBlocks',
] as const;

export const feishuChatAnnouncementWriteCommand = feishuCommand([...TOOLS, 'deleteChatAnnouncementBlocks'], {
	group: 'chat',
	name: 'update-announcement',
	argument: 'chat-id',
	description:
		'Append Markdown to the upgraded group announcement, or replace it with --mode overwrite (new blocks first, the ' +
		'old ones deleted after a layout check); only flat content: nested lists, quotes and tables are refused',
	gateText:
		'requires --yes and a writable service; --mode overwrite is a high-risk write that also requires --confirm-high-risk',
	examples: [
		{ command: "woctl feishu chat update-announcement oc_xxx --markdown '## Release 1.2 is out' --yes" },
		{
			command:
				'woctl feishu chat update-announcement oc_xxx --markdown @notice.md --mode overwrite --yes --confirm-high-risk',
		},
		{ command: 'woctl feishu chat update-announcement oc_xxx --markdown @notice.md --dry-run --json' },
	],
	options: feishuBlockWriteOptions,
	select: ({ options }) =>
		feishuBlockWriteMode(options) === 'overwrite' ? [...TOOLS, 'deleteChatAnnouncementBlocks'] : [...TOOLS],
	async steps(context) {
		const chatId = feishuRefArg(context, 0, 'Chat id', ['chat']);
		if (!/^oc_[A-Za-z0-9]{1,128}$/u.test(chatId)) throw new ServiceCliInputError('Chat id must be an oc_ chat ID');
		return feishuBlockWritePlan(feishuAnnouncementSurface(chatId), {
			id: chatId,
			// Whether announcement image blocks take a docx_image upload and replace_image is not verified: refused.
			...(await feishuBlockWriteInput(context, {
				upload: false,
				refuse: feishuImagesUnsupported('A chat announcement', 'remove them'),
			})),
		});
	},
});
