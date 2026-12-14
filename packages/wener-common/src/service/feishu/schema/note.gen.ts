// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { z } from 'zod';
import { feishuSpecSchemas } from '../spec-runtime';
import { pageSize } from './common';

export const FeishuNoteOutputSchema = z.looseObject({
	note: z.looseObject({}).optional(),
	note_display_type: z.string().optional(),
	verbatim_doc_token: z.string().optional(),
});
export const FeishuNoteTranscriptOutputSchema = z.looseObject({
	content: z.string().optional(),
	has_more: z.boolean().optional(),
	cursor_id: z.string().optional(),
});

export const FeishuGetNoteInputSchema = z.strictObject({
	noteId: feishuSpecSchemas.pathId,
});

export const FeishuGetNoteTranscriptInputSchema = z.strictObject({
	noteId: feishuSpecSchemas.pathId,
	transcriptFormat: z.enum(['markdown', 'plain_text']).optional(),
	locale: z.string().trim().min(2).max(16).optional(),
	pageSize: pageSize(200),
	cursorId: feishuSpecSchemas.pageToken.optional(),
});
