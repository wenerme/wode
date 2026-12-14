import { FeishuApiBase } from './core';
import { FeishuOpenApiError, invalidResponse } from './errors';
import { feishuRoute } from './path';
import { type FeishuCallOptions, type FeishuRecord, isRecord } from './types';

/** A time window in Unix seconds; either bound may be open. */
export interface FeishuSearchTimeRange {
	start?: number;
	end?: number;
}

/**
 * The filter `search/v2/doc_wiki/search` applies to documents (`doc_filter`) and to wiki nodes (`wiki_filter`), with
 * the Feishu field names. `creator_ids` matches owners, `original_creator_ids` the people who created the documents.
 */
export interface FeishuDocSearchFilter {
	creator_ids?: string[];
	original_creator_ids?: string[];
	sharer_ids?: string[];
	chat_ids?: string[];
	/** Upper-case types: `DOC`, `SHEET`, `BITABLE`, `MINDNOTE`, `FILE`, `WIKI`, `DOCX`, `FOLDER`, `CATALOG`, `SLIDES`, `SHORTCUT`. */
	doc_types?: string[];
	/** Documents only. */
	folder_tokens?: string[];
	/** Wiki nodes only. */
	space_ids?: string[];
	create_time?: FeishuSearchTimeRange;
	open_time?: FeishuSearchTimeRange;
	my_edit_time?: FeishuSearchTimeRange;
	my_comment_time?: FeishuSearchTimeRange;
	only_title?: boolean;
	only_comment?: boolean;
	sort_type?: string;
}

/** The longest search cursor accepted back: Feishu's is JSON text, about 600 characters (live 2026-11-28). */
export const FEISHU_SEARCH_PAGE_TOKEN_MAX = 8192;

/** Search v2 (`client.search`). */
export class FeishuSearchApi extends FeishuApiBase {
	/**
	 * `POST search/v2/doc_wiki/search`: one page of documents and wiki nodes matching `query` (`res_units`, at most 20 a
	 * page; an empty query browses by filter). `docFilter` limits documents and `wikiFilter` wiki nodes; a side left out
	 * is not searched, as lark-cli `drive +search` sends only `doc_filter` for folders and only `wiki_filter` for spaces.
	 * The `page_token` Feishu hands back is opaque JSON text; pass it back unchanged. `total` is approximate.
	 */
	async searchDocWiki(
		params: {
			query: string;
			docFilter?: FeishuDocSearchFilter;
			wikiFilter?: FeishuDocSearchFilter;
			pageSize?: number;
			pageToken?: string;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { res_units: FeishuRecord[]; hasMore: boolean; pageToken?: string }> {
		if (!params.docFilter && !params.wikiFilter)
			throw new FeishuOpenApiError('Feishu document search needs a document or wiki filter');
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('search/v2/doc_wiki/search'),
				json: {
					query: params.query,
					...(params.docFilter ? { doc_filter: params.docFilter } : {}),
					...(params.wikiFilter ? { wiki_filter: params.wikiFilter } : {}),
					...(params.pageSize === undefined ? {} : { page_size: params.pageSize }),
					...(params.pageToken === undefined ? {} : { page_token: params.pageToken }),
				},
			},
			options,
		);
		const units = data.res_units ?? [];
		if (!Array.isArray(units) || !units.every(isRecord)) throw invalidResponse();
		const { has_more: more, page_token: token } = data;
		if (
			(more !== undefined && typeof more !== 'boolean') ||
			(token !== undefined && (typeof token !== 'string' || token.length > FEISHU_SEARCH_PAGE_TOKEN_MAX))
		)
			throw new FeishuOpenApiError('Feishu pagination response is invalid');
		// The cursor is kept only while more results remain (Feishu also hands one back on the last page).
		const hasMore = more === true;
		return {
			...data,
			res_units: units,
			hasMore,
			...(hasMore && typeof token === 'string' && token ? { pageToken: token } : {}),
		};
	}
}
