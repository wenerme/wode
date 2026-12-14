import type { FeishuDocSearchFilter, FeishuSearchTimeRange } from '@wener/client/feishu/server';
import type { FeishuSearchContract } from '../contract/search';
import { feishuSearchTime } from '../schema/search';
import type { FeishuHandlers } from './types';

type Range = { from?: string | number; to?: string | number };
const HOUR = 3600;

/** A window in Unix seconds; `hours` rounds it out to whole hours (Feishu keeps my edit and comment times by hour). */
function range(value: Range | undefined, hours = false): FeishuSearchTimeRange | undefined {
	if (!value) return undefined;
	let start = value.from === undefined ? undefined : feishuSearchTime(value.from, 'from');
	let end = value.to === undefined ? undefined : feishuSearchTime(value.to, 'to');
	if (hours) {
		if (start !== undefined) start = Math.floor(start / HOUR) * HOUR;
		if (end !== undefined) end = Math.ceil(end / HOUR) * HOUR;
	}
	return { ...(start === undefined ? {} : { start }), ...(end === undefined ? {} : { end }) };
}

export const feishuSearchHandlers: FeishuHandlers<keyof typeof FeishuSearchContract> = {
	searchDocs: (client, input, { call }) => {
		const filter: FeishuDocSearchFilter = {
			...(input.ownerIds ? { creator_ids: input.ownerIds } : {}),
			...(input.creatorIds ? { original_creator_ids: input.creatorIds } : {}),
			...(input.sharerIds ? { sharer_ids: input.sharerIds } : {}),
			...(input.chatIds ? { chat_ids: input.chatIds } : {}),
			...(input.types ? { doc_types: input.types.map((type) => type.toUpperCase()) } : {}),
			...(input.created ? { create_time: range(input.created) } : {}),
			...(input.opened ? { open_time: range(input.opened) } : {}),
			...(input.edited ? { my_edit_time: range(input.edited, true) } : {}),
			...(input.commented ? { my_comment_time: range(input.commented, true) } : {}),
			...(input.onlyTitle ? { only_title: true } : {}),
			...(input.onlyComment ? { only_comment: true } : {}),
			// Feishu names the default sort DEFAULT_TYPE; the others are their upper-case names.
			...(input.sort ? { sort_type: input.sort === 'default' ? 'DEFAULT_TYPE' : input.sort.toUpperCase() } : {}),
		};
		// Folders limit the search to documents and spaces to wiki nodes (as lark-cli sends only that side's filter).
		const scope = input.folderTokens
			? { docFilter: { ...filter, folder_tokens: input.folderTokens } }
			: input.spaceIds
				? { wikiFilter: { ...filter, space_ids: input.spaceIds } }
				: { docFilter: filter, wikiFilter: { ...filter } };
		return client.search.searchDocWiki(
			{ query: input.query, ...scope, pageSize: input.pageSize, pageToken: input.pageToken },
			call,
		);
	},
};
