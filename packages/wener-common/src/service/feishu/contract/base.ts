import * as s from '../schema';
import { FeishuBaseWriteContract } from './base-write.gen';
import { both, feishu, read } from './meta';

/**
 * Base (bitable v1) reads. The generated catalog lists no Base API, so no `catalog` id is declared; risks and
 * identities follow lark-cli `base +base-get`, `+table-list`, `+field-list` and `+record-list|+record-search` (read,
 * AuthTypes user and bot), registered in `catalog.test.ts`. No typed write is offered.
 */
export const FeishuBaseContract = {
	getBaseApp: feishu
		.input(s.FeishuGetBaseAppInputSchema)
		.output(s.FeishuGetBaseAppOutputSchema)
		.meta(read(both, 'Get a Base (bitable) app by its app token: name, revision, time zone.')),
	listBaseTables: feishu
		.input(s.FeishuListBaseTablesInputSchema)
		.output(s.FeishuListBaseTablesOutputSchema)
		.meta(read(both, 'List the tables of a Base app, paginated with pageToken.')),
	listBaseFields: feishu
		.input(s.FeishuListBaseFieldsInputSchema)
		.output(s.FeishuListBaseFieldsOutputSchema)
		.meta(read(both, 'List the fields of a Base table (optionally of one view), paginated with pageToken.')),
	searchBaseRecords: feishu
		.input(s.FeishuSearchBaseRecordsInputSchema)
		.output(s.FeishuSearchBaseRecordsOutputSchema)
		.meta(
			read(
				both,
				'Search the records of a Base table: a view, or a filter and sort, and the fields to return; paginated with pageToken (up to 500 a page).',
			),
		),
	...FeishuBaseWriteContract,
};
