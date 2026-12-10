// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { type FeishuCallOptions, type FeishuRecord } from './types';

export class FeishuNoteApi extends FeishuApiBase {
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

	/** `GET vc/v1/notes/{note_id}`. */
	getNote(params: { noteId: string }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'vc/v1/notes/{note_id}', { note_id: params.noteId }, {}, undefined, options);
	}

	/** `GET vc/v1/notes/{note_id}/unified_note_transcript`. */
	getNoteTranscript(params: { noteId: string; transcriptFormat?: 'markdown' | 'plain_text'; locale?: string; pageSize?: number; cursorId?: string }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'vc/v1/notes/{note_id}/unified_note_transcript', { note_id: params.noteId }, { format: params.transcriptFormat ?? 'markdown', locale: params.locale, page_size: params.pageSize, cursor_id: params.cursorId }, undefined, options);
	}
}
