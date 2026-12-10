import * as s from '../schema';
import { both, feishu, read } from './meta';

export const FeishuIdentityContract = {
	whoami: feishu
		.input(s.FeishuWhoamiInputSchema)
		.output(s.FeishuWhoamiOutputSchema)
		.meta(read(both, 'Report the effective identity: the app for tenant, or the signed-in user open_id.')),
};
