// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import type { FeishuHandlers } from './types';

export const feishuNoteHandlers: FeishuHandlers<'getNote' | 'getNoteTranscript'> = {
	getNote: (client, input, { call }) => client.note.getNote({ noteId: input.noteId }, call),
	getNoteTranscript: (client, input, { call }) => client.note.getNoteTranscript({ noteId: input.noteId, transcriptFormat: input.transcriptFormat, locale: input.locale, pageSize: input.pageSize, cursorId: input.cursorId }, call),
};
