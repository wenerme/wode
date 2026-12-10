import * as s from '../schema';
import { both, feishu, read } from './meta';

export const FeishuResolveContract = {
	resolveRef: feishu
		.input(s.FeishuResolveRefInputSchema)
		.output(s.FeishuResolveRefOutputSchema)
		.meta(
			read(both, 'Classify a Feishu link or ID offline; a wiki node is looked up to find the object behind it.', {
				catalog: 'wiki.spaces.get_node',
			}),
		),
};
