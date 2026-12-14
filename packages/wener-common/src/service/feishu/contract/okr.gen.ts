// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { previewable } from '../schema/common';
import * as s from '../schema/okr.gen';
import { both, feishu, highRisk, read, write } from './meta';

const user = ['user'] as const;

export const FeishuOkrContract = {
	listOkrCategories: feishu
		.input(s.FeishuListOkrCategoriesInputSchema)
		.output(s.FeishuOkrCategoryPageOutputSchema)
		.meta(read(both, 'List OKR categories.', { catalog: 'okr.categories.list' })),
	listOkrCycles: feishu
		.input(s.FeishuListOkrCyclesInputSchema)
		.output(s.FeishuOkrCyclePageOutputSchema)
		.meta(read(both, 'List OKR cycles for a user.', { catalog: 'okr.cycles.list' })),
	listOkrObjectives: feishu
		.input(s.FeishuListOkrObjectivesInputSchema)
		.output(s.FeishuOkrObjectivePageOutputSchema)
		.meta(read(both, 'List objectives in an OKR cycle.', { catalog: 'okr.cycle.objectives.list' })),
	getOkrObjective: feishu
		.input(s.FeishuGetOkrObjectiveInputSchema)
		.output(s.FeishuOkrObjectiveOutputSchema)
		.meta(read(both, 'Get an OKR objective by ID.', { catalog: 'okr.objectives.get' })),
	createOkrObjective: feishu
		.input(s.FeishuCreateOkrObjectiveInputSchema)
		.output(previewable(s.FeishuOkrObjectiveIdOutputSchema))
		.meta(write(both, 'Create an OKR objective in a cycle.', { catalog: 'okr.cycle.objectives.create' })),
	updateOkrObjective: feishu
		.input(s.FeishuUpdateOkrObjectiveInputSchema)
		.output(previewable(s.FeishuOkrObjectiveOutputSchema))
		.meta(write(both, 'Update an OKR objective.', { catalog: 'okr.objectives.patch' })),
	deleteOkrObjective: feishu
		.input(s.FeishuDeleteOkrObjectiveInputSchema)
		.output(previewable(s.FeishuOkrObjectiveIdOutputSchema))
		.meta(highRisk(both, 'Delete an OKR objective permanently.', { catalog: 'okr.objectives.delete' })),
	reorderOkrObjectives: feishu
		.input(s.FeishuReorderOkrObjectivesInputSchema)
		.output(previewable(s.FeishuOkrObjectiveItemsOutputSchema))
		.meta(write(both, 'Update the display order of objectives in an OKR cycle.', { catalog: 'okr.cycles.objectives_position' })),
	updateOkrObjectiveWeights: feishu
		.input(s.FeishuUpdateOkrObjectiveWeightsInputSchema)
		.output(previewable(s.FeishuOkrObjectiveItemsOutputSchema))
		.meta(write(both, 'Update weights of objectives in an OKR cycle.', { catalog: 'okr.cycles.objectives_weight' })),
	listOkrKeyResults: feishu
		.input(s.FeishuListOkrKeyResultsInputSchema)
		.output(s.FeishuOkrKeyResultPageOutputSchema)
		.meta(read(both, 'List key results under an OKR objective.', { catalog: 'okr.objective.key_results.list' })),
	getOkrKeyResult: feishu
		.input(s.FeishuGetOkrKeyResultInputSchema)
		.output(s.FeishuOkrKeyResultOutputSchema)
		.meta(read(both, 'Get an OKR key result by ID.', { catalog: 'okr.key_results.get' })),
	createOkrKeyResult: feishu
		.input(s.FeishuCreateOkrKeyResultInputSchema)
		.output(previewable(s.FeishuOkrKeyResultIdOutputSchema))
		.meta(write(both, 'Create a key result under an OKR objective.', { catalog: 'okr.objective.key_results.create' })),
	updateOkrKeyResult: feishu
		.input(s.FeishuUpdateOkrKeyResultInputSchema)
		.output(previewable(s.FeishuOkrKeyResultOutputSchema))
		.meta(write(both, 'Update an OKR key result.', { catalog: 'okr.key_results.patch' })),
	deleteOkrKeyResult: feishu
		.input(s.FeishuDeleteOkrKeyResultInputSchema)
		.output(previewable(s.FeishuOkrKeyResultIdOutputSchema))
		.meta(highRisk(both, 'Delete an OKR key result permanently.', { catalog: 'okr.key_results.delete' })),
	reorderOkrKeyResults: feishu
		.input(s.FeishuReorderOkrKeyResultsInputSchema)
		.output(previewable(s.FeishuOkrKeyResultItemsOutputSchema))
		.meta(write(both, 'Update the display order of key results under an OKR objective.', { catalog: 'okr.objectives.key_results_position' })),
	updateOkrKeyResultWeights: feishu
		.input(s.FeishuUpdateOkrKeyResultWeightsInputSchema)
		.output(previewable(s.FeishuOkrKeyResultItemsOutputSchema))
		.meta(write(both, 'Update weights of key results under an OKR objective.', { catalog: 'okr.objectives.key_results_weight' })),
	listOkrObjectiveAlignments: feishu
		.input(s.FeishuListOkrObjectiveAlignmentsInputSchema)
		.output(s.FeishuOkrAlignmentPageOutputSchema)
		.meta(read(both, 'List alignments of an OKR objective.', { catalog: 'okr.objective.alignments.list' })),
	getOkrAlignment: feishu
		.input(s.FeishuGetOkrAlignmentInputSchema)
		.output(s.FeishuOkrAlignmentOutputSchema)
		.meta(read(both, 'Get an OKR alignment by ID.', { catalog: 'okr.alignments.get' })),
	createOkrAlignment: feishu
		.input(s.FeishuCreateOkrAlignmentInputSchema)
		.output(previewable(s.FeishuOkrAlignmentIdOutputSchema))
		.meta(write(both, 'Align an OKR objective to a target objective.', { catalog: 'okr.objective.alignments.create' })),
	deleteOkrAlignment: feishu
		.input(s.FeishuDeleteOkrAlignmentInputSchema)
		.output(previewable(s.FeishuOkrAlignmentIdOutputSchema))
		.meta(highRisk(both, 'Delete an OKR alignment permanently.', { catalog: 'okr.alignments.delete' })),
	listOkrObjectiveIndicators: feishu
		.input(s.FeishuListOkrObjectiveIndicatorsInputSchema)
		.output(s.FeishuOkrIndicatorListOutputSchema)
		.meta(read(both, 'List indicators attached to an OKR objective.', { catalog: 'okr.objective.indicators.list' })),
	listOkrKeyResultIndicators: feishu
		.input(s.FeishuListOkrKeyResultIndicatorsInputSchema)
		.output(s.FeishuOkrIndicatorListOutputSchema)
		.meta(read(both, 'List indicators attached to an OKR key result.', { catalog: 'okr.key_result.indicators.list' })),
	updateOkrIndicator: feishu
		.input(s.FeishuUpdateOkrIndicatorInputSchema)
		.output(previewable(s.FeishuOkrIndicatorOutputSchema))
		.meta(write(both, 'Update an OKR indicator.', { catalog: 'okr.indicators.patch' })),
	listOkrObjectiveProgresses: feishu
		.input(s.FeishuListOkrObjectiveProgressesInputSchema)
		.output(s.FeishuOkrProgressPageOutputSchema)
		.meta(read(both, 'List progress records for an OKR objective.')),
	listOkrKeyResultProgresses: feishu
		.input(s.FeishuListOkrKeyResultProgressesInputSchema)
		.output(s.FeishuOkrProgressPageOutputSchema)
		.meta(read(both, 'List progress records for an OKR key result.')),
	getOkrProgress: feishu
		.input(s.FeishuGetOkrProgressInputSchema)
		.output(s.FeishuOkrProgressRecordOutputSchema)
		.meta(read(both, 'Get an OKR progress record by ID.')),
	createOkrProgress: feishu
		.input(s.FeishuCreateOkrProgressInputSchema)
		.output(previewable(s.FeishuOkrProgressRecordOutputSchema))
		.meta(write(both, 'Create an OKR progress record.')),
	updateOkrProgress: feishu
		.input(s.FeishuUpdateOkrProgressInputSchema)
		.output(previewable(s.FeishuOkrProgressRecordOutputSchema))
		.meta(write(both, 'Update an OKR progress record.')),
	deleteOkrProgress: feishu
		.input(s.FeishuDeleteOkrProgressInputSchema)
		.output(previewable(s.FeishuOkrEmptyOutputSchema))
		.meta(highRisk(both, 'Delete an OKR progress record permanently.')),
	listOkrComments: feishu
		.input(s.FeishuListOkrCommentsInputSchema)
		.output(s.FeishuOkrCommentPageOutputSchema)
		.meta(read(both, 'List comments attached to an OKR entity.')),
	getOkrComment: feishu
		.input(s.FeishuGetOkrCommentInputSchema)
		.output(s.FeishuOkrCommentOutputSchema)
		.meta(read(both, 'Get an OKR comment by ID.')),
	createOkrComment: feishu
		.input(s.FeishuCreateOkrCommentInputSchema)
		.output(previewable(s.FeishuOkrCreateCommentOutputSchema))
		.meta(write(user, 'Create or reply to an OKR comment as the user.')),
	updateOkrComment: feishu
		.input(s.FeishuUpdateOkrCommentInputSchema)
		.output(previewable(s.FeishuOkrCommentOutputSchema))
		.meta(write(user, 'Update an OKR comment as the user.')),
	solveOkrComment: feishu
		.input(s.FeishuSolveOkrCommentInputSchema)
		.output(previewable(s.FeishuOkrAffectedCommentsOutputSchema))
		.meta(write(user, 'Solve an OKR comment thread as the user.')),
	reopenOkrComment: feishu
		.input(s.FeishuReopenOkrCommentInputSchema)
		.output(previewable(s.FeishuOkrAffectedCommentsOutputSchema))
		.meta(write(user, 'Reopen a solved OKR comment thread as the user.')),
	deleteOkrComment: feishu
		.input(s.FeishuDeleteOkrCommentInputSchema)
		.output(previewable(s.FeishuOkrEmptyOutputSchema))
		.meta(highRisk(user, 'Delete an OKR comment permanently as the user.')),
};
