// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { previewable } from '../schema/common';
import * as s from '../schema/minutes.gen';
import { both, feishu, highRisk, read, write } from './meta';

const user = ['user'] as const;

export const FeishuMinutesContract = {
	getMinute: feishu
		.input(s.FeishuGetMinuteInputSchema)
		.output(s.FeishuMinuteOutputSchema)
		.meta(read(both, 'Get basic metadata of a Feishu minute by token.', { catalog: 'minutes.minutes.get' })),
	getMinuteArtifacts: feishu
		.input(s.FeishuGetMinuteArtifactsInputSchema)
		.output(s.FeishuMinuteArtifactsOutputSchema)
		.meta(read(both, 'Get generated artifacts (summary, todos, chapters, keywords, transcript) of a minute.')),
	getMinuteStatistics: feishu
		.input(s.FeishuGetMinuteStatisticsInputSchema)
		.output(s.FeishuMinuteStatisticsOutputSchema)
		.meta(read(both, 'Get view statistics for a Feishu minute.')),
	getMinuteMedia: feishu
		.input(s.FeishuGetMinuteMediaInputSchema)
		.output(s.FeishuMinuteMediaOutputSchema)
		.meta(read(both, 'Get the temporary download URL for a minute\'s audio/video media.')),
	searchMinutes: feishu
		.input(s.FeishuSearchMinutesInputSchema)
		.output(s.FeishuMinuteSearchPageOutputSchema)
		.meta(read(both, 'Search Feishu minutes by keyword, owner, participant or creation time range.')),
	uploadMinute: feishu
		.input(s.FeishuUploadMinuteInputSchema)
		.output(previewable(s.FeishuMinuteUploadOutputSchema))
		.meta(write(user, 'Generate a Feishu minute from a Drive file token (requires user identity).')),
	updateMinute: feishu
		.input(s.FeishuUpdateMinuteInputSchema)
		.output(previewable(s.FeishuMinuteEmptyOutputSchema))
		.meta(write(user, 'Update a Feishu minute topic (requires user identity).')),
	applyMinutePermission: feishu
		.input(s.FeishuApplyMinutePermissionInputSchema)
		.output(previewable(s.FeishuMinuteEmptyOutputSchema))
		.meta(write(both, 'Apply for view or edit permission on a Feishu minute.')),
	updateMinuteSummary: feishu
		.input(s.FeishuUpdateMinuteSummaryInputSchema)
		.output(previewable(s.FeishuMinuteEmptyOutputSchema))
		.meta(highRisk(user, 'Replace the entire AI summary of a Feishu minute in place (requires user identity).')),
	updateMinuteTodos: feishu
		.input(s.FeishuUpdateMinuteTodosInputSchema)
		.output(previewable(s.FeishuMinuteEmptyOutputSchema))
		.meta(highRisk(user, 'Add, update or delete todo items on a Feishu minute (supports destructive delete operations; requires user identity).')),
	replaceMinuteSpeaker: feishu
		.input(s.FeishuReplaceMinuteSpeakerInputSchema)
		.output(previewable(s.FeishuMinuteEmptyOutputSchema))
		.meta(write(user, 'Replace a speaker in a Feishu minute transcript (requires user identity).')),
	replaceMinuteWords: feishu
		.input(s.FeishuReplaceMinuteWordsInputSchema)
		.output(previewable(s.FeishuMinuteEmptyOutputSchema))
		.meta(write(user, 'Batch replace words in a Feishu minute transcript (requires user identity).')),
};
