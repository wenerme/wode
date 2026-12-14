// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import * as s from '../schema/note.gen';
import { both, feishu, read } from './meta';

const user = ['user'] as const;

export const FeishuNoteContract = {
	getNote: feishu
		.input(s.FeishuGetNoteInputSchema)
		.output(s.FeishuNoteOutputSchema)
		.meta(read(both, 'Get meeting note metadata, display type and document tokens by note ID.')),
	getNoteTranscript: feishu
		.input(s.FeishuGetNoteTranscriptInputSchema)
		.output(s.FeishuNoteTranscriptOutputSchema)
		.meta(read(user, 'Fetch a page of the unified meeting note transcript (requires user identity).')),
};
