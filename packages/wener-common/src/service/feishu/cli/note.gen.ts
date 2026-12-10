// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { serviceCliString } from '../../cli/ServiceCliDefinition';
import { feishuCommand } from './command';
import { feishuArg, feishuEnum, feishuInteger } from './input';

export const feishuNoteGeneratedCommands = {
	getNote: feishuCommand('getNote', {
		group: 'note',
		name: 'get',
		argument: 'note-id',
		description: 'Get meeting note metadata and document tokens',
		examples: [
			{ command: 'woctl feishu note get note_123' },
		],
		input(context) {
			const noteId = feishuArg(context.args, 0, 'Note ID');
			return { noteId };
		},
	}),
	getNoteTranscript: feishuCommand('getNoteTranscript', {
		group: 'note',
		name: 'transcript',
		argument: 'note-id',
		description: 'Fetch a page of the unified meeting note transcript (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user note transcript note_123 --transcript-format markdown' },
		],
		options: [
			{ name: 'transcript-format', description: 'Transcript format: markdown (default) or plain_text' },
			{ name: 'locale', description: 'Transcript locale, e.g. zh_cn, en_us, ja_jp' },
			{ name: 'page-size', description: 'Page size, 1..200' },
			{ name: 'cursor-id', description: 'Cursor ID from a previous page' },
		],
		input(context) {
			const noteId = feishuArg(context.args, 0, 'Note ID');
			const transcriptFormat = feishuEnum(context.options, 'transcript-format', ['markdown', 'plain_text'] as const);
			const locale = serviceCliString(context.options, 'locale');
			const pageSize = feishuInteger(context.options, 'page-size', 1, 200);
			const cursorId = serviceCliString(context.options, 'cursor-id');
			return { noteId, transcriptFormat, locale, pageSize, cursorId };
		},
	}),
};

export const feishuNoteCommands = [
	feishuNoteGeneratedCommands.getNote,
	feishuNoteGeneratedCommands.getNoteTranscript,
];
