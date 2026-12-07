import type { FeishuHandlers } from './types';

export const feishuIdentityHandlers: FeishuHandlers<'whoami'> = {
	whoami: (client, _input, { call }) => client.whoami(call),
};
