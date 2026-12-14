import * as s from '../schema';
import { previewable } from '../schema/common';
import { both, feishu, op, read } from './meta';

export const FeishuApiContract = {
	request: feishu
		.input(s.FeishuRequestInputSchema)
		.output(previewable(s.FeishuRequestOutputSchema))
		.meta(
			op({
				risk: 'high-risk-write',
				identities: both,
				supportsDryRun: true,
				description: 'Raw OpenAPI request; any method, so it is gated as high-risk.',
			}),
		),
	listApi: feishu
		.input(s.FeishuListApiInputSchema)
		.output(s.FeishuListApiOutputSchema)
		.meta(
			read(both, 'List generic Feishu OpenAPI catalog entries with availability; filter by service, risk or text.'),
		),
	describeApi: feishu
		.input(s.FeishuDescribeApiInputSchema)
		.output(s.FeishuDescribeApiOutputSchema)
		.meta(read(both, 'Describe a catalog API with JSON Schemas of path parameters, query, body and response data.')),
	callReadApi: feishu
		.input(s.FeishuCallReadApiInputSchema)
		.output(s.FeishuCallApiOutputSchema)
		.meta(
			op({
				risk: 'read',
				identities: both,
				supportsDryRun: true,
				description:
					'Call a read-risk catalog API by id with the selected identity; rejects write APIs. ' +
					'dryRun returns a safe request preview.',
			}),
		),
	callWriteApi: feishu
		.input(s.FeishuCallWriteApiInputSchema)
		.output(s.FeishuCallApiOutputSchema)
		.meta(
			op({
				risk: 'high-risk-write',
				identities: both,
				supportsDryRun: true,
				description:
					'Call a write or high-risk-write catalog API by id; requires a writable service, and confirmHighRisk ' +
					'for high-risk-write. dryRun returns a safe preview without credentials or HTTP.',
			}),
		),
};
