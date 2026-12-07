// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { previewable } from '../schema/common';
import * as s from '../schema/base-write.gen';
import { both, feishu, highRisk, read, write } from './meta';

export const FeishuBaseWriteContract = {
	createBaseApp: feishu
		.input(s.FeishuCreateBaseAppInputSchema)
		.output(previewable(s.FeishuBaseWriteAppOutputSchema))
		.meta(write(both, 'Create a Base (bitable v1) app, optionally in a folder and with a name and time zone.')),
	copyBaseApp: feishu
		.input(s.FeishuCopyBaseAppInputSchema)
		.output(previewable(s.FeishuBaseWriteAppOutputSchema))
		.meta(write(both, 'Copy a Base (bitable v1) app into a folder, optionally without record content.')),
	updateBaseApp: feishu
		.input(s.FeishuUpdateBaseAppInputSchema)
		.output(previewable(s.FeishuBaseWriteAppOutputSchema))
		.meta(highRisk(both, 'Update a Base (bitable v1) app\'s name or advanced permission flag; a high-risk write because disabling advanced permissions relaxes access controls.')),
	createBaseTable: feishu
		.input(s.FeishuCreateBaseTableInputSchema)
		.output(previewable(s.FeishuBaseCreateTableOutputSchema))
		.meta(write(both, 'Create a table in a Base (bitable v1) app, optionally with a default view name and initial fields.')),
	renameBaseTable: feishu
		.input(s.FeishuRenameBaseTableInputSchema)
		.output(previewable(s.FeishuBaseRenameTableOutputSchema))
		.meta(write(both, 'Rename a Base (bitable v1) table.')),
	deleteBaseTable: feishu
		.input(s.FeishuDeleteBaseTableInputSchema)
		.output(previewable(s.FeishuBaseDeleteTableOutputSchema))
		.meta(highRisk(both, 'Delete a table and all its records from a Base (bitable v1) app; a high-risk write.')),
	createBaseField: feishu
		.input(s.FeishuCreateBaseFieldInputSchema)
		.output(previewable(s.FeishuBaseWriteFieldOutputSchema))
		.meta(write(both, 'Create a field in a Base (bitable v1) table.')),
	updateBaseField: feishu
		.input(s.FeishuUpdateBaseFieldInputSchema)
		.output(previewable(s.FeishuBaseWriteFieldOutputSchema))
		.meta(highRisk(both, 'Replace a field definition in a Base (bitable v1) table (full PUT semantics; high-risk write because type or property changes can alter existing cell values).')),
	deleteBaseField: feishu
		.input(s.FeishuDeleteBaseFieldInputSchema)
		.output(previewable(s.FeishuBaseDeleteFieldOutputSchema))
		.meta(highRisk(both, 'Delete a field and its column data from a Base (bitable v1) table; a high-risk write.')),
	listBaseViews: feishu
		.input(s.FeishuListBaseViewsInputSchema)
		.output(s.FeishuBaseViewPageOutputSchema)
		.meta(read(both, 'List the views of a Base (bitable v1) table, paginated with pageToken.')),
	createBaseView: feishu
		.input(s.FeishuCreateBaseViewInputSchema)
		.output(previewable(s.FeishuBaseViewOutputSchema))
		.meta(write(both, 'Create a view in a Base (bitable v1) table.')),
	deleteBaseView: feishu
		.input(s.FeishuDeleteBaseViewInputSchema)
		.output(previewable(s.FeishuBaseDeleteViewOutputSchema))
		.meta(highRisk(both, 'Delete a view from a Base (bitable v1) table; a high-risk write.')),
	batchGetBaseRecords: feishu
		.input(s.FeishuBatchGetBaseRecordsInputSchema)
		.output(s.FeishuBaseRecordsOutputSchema)
		.meta(read(both, 'Batch get Base (bitable v1) records by record ID (up to 100); a read despite the POST.')),
	createBaseRecord: feishu
		.input(s.FeishuCreateBaseRecordInputSchema)
		.output(previewable(s.FeishuBaseWriteRecordOutputSchema))
		.meta(write(both, 'Create one record in a Base (bitable v1) table.')),
	updateBaseRecord: feishu
		.input(s.FeishuUpdateBaseRecordInputSchema)
		.output(previewable(s.FeishuBaseWriteRecordOutputSchema))
		.meta(write(both, 'Update one record in a Base (bitable v1) table.')),
	deleteBaseRecord: feishu
		.input(s.FeishuDeleteBaseRecordInputSchema)
		.output(previewable(s.FeishuBaseDeleteRecordOutputSchema))
		.meta(highRisk(both, 'Delete one record from a Base (bitable v1) table; a high-risk write.')),
	batchCreateBaseRecords: feishu
		.input(s.FeishuBatchCreateBaseRecordsInputSchema)
		.output(previewable(s.FeishuBaseRecordsOutputSchema))
		.meta(write(both, 'Batch create up to 500 records in a Base (bitable v1) table.')),
	batchUpdateBaseRecords: feishu
		.input(s.FeishuBatchUpdateBaseRecordsInputSchema)
		.output(previewable(s.FeishuBaseRecordsOutputSchema))
		.meta(write(both, 'Batch update up to 500 records in a Base (bitable v1) table.')),
	batchDeleteBaseRecords: feishu
		.input(s.FeishuBatchDeleteBaseRecordsInputSchema)
		.output(previewable(s.FeishuBaseBatchDeleteRecordsOutputSchema))
		.meta(highRisk(both, 'Batch delete up to 500 records from a Base (bitable v1) table; a high-risk write.')),
};
