import * as s from '../schema';
import { both, feishu, read } from './meta';

/**
 * Document search. Not in the catalog; lark-cli `drive +search` (the same `doc_wiki/search` with flat filters) is a
 * read for user and bot (`docs +search`, its JSON-filter form, declares the user only); the bot was confirmed live
 * (2026-11-28) and finds what the app can see.
 */
export const FeishuSearchContract = {
	searchDocs: feishu
		.input(s.FeishuSearchDocsInputSchema)
		.output(s.FeishuSearchDocsOutputSchema)
		.meta(
			read(
				both,
				'Search documents and wiki nodes by keyword and filters (owners, creators, sharers, chats, types, folders or spaces, created/opened/edited/commented times, title or comments only), paginated with pageToken.',
			),
		),
};
