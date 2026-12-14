// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { type FeishuCallOptions, type FeishuRecord, type FeishuUserIdType } from './types';

export class FeishuMindnotesApi extends FeishuApiBase {
	#json(
		method: string,
		template: string,
		params: Record<string, string>,
		query: Record<string, string | number | boolean | undefined>,
		json: unknown,
		options: FeishuCallOptions,
	) {
		return this.transport.json(
			{
				method,
				...feishuRoute(template, params),
				query,
				...(json === undefined ? {} : { json }),
			},
			options,
		);
	}

	/** `GET mindnote/v1/mindnotes/{mindnote_id}/nodes`. */
	listMindnoteNodes(params: { mindnoteId: string; userIdType?: FeishuUserIdType }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'mindnote/v1/mindnotes/{mindnote_id}/nodes', { mindnote_id: params.mindnoteId }, { user_id_type: params.userIdType ?? 'open_id' }, undefined, options);
	}

	/** `POST mindnote/v1/mindnotes/{mindnote_id}/nodes`. */
	createMindnoteNodes(params: { mindnoteId: string; userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'mindnote/v1/mindnotes/{mindnote_id}/nodes', { mindnote_id: params.mindnoteId }, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
	}
}
