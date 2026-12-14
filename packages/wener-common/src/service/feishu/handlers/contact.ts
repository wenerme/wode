import type { FeishuContactContract } from '../contract/contact';
import { FeishuServiceError, FeishuServiceErrorCodes } from '../errors';
import type { FeishuHandlers } from './types';

export const feishuContactHandlers: FeishuHandlers<keyof typeof FeishuContactContract> = {
	async getUser(client, value, { call, identity }) {
		const userIdType = value.userIdType ?? 'open_id';
		let userId = value.userId;
		if (value.email !== undefined) {
			// batch_get_id accepts only a tenant token; an explicit user request never falls back.
			if (identity !== 'tenant') {
				throw new FeishuServiceError(FeishuServiceErrorCodes.InvalidInput, 'Feishu email lookup requires bot identity');
			}
			const [match] = await client.contact.batchGetUserId({ emails: [value.email], userIdType }, call);
			userId = typeof match?.user_id === 'string' && match.user_id ? match.user_id : undefined;
			if (!userId) throw new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Feishu user not found');
		}
		return client.contact.getUser({ userId: userId!, userIdType }, call);
	},
	searchUsers: (client, input, { call }) => client.contact.searchUsers(input, call),
	getCurrentUser: (client, _input, { call }) => client.contact.getCurrentUser(call),
	batchGetUserBasics: (client, input, { call }) => client.contact.batchGetUserBasics(input, call),
	batchGetUserId: async (client, input, { call }) => ({ items: await client.contact.batchGetUserId(input, call) }),
	getDepartment: (client, input, { call }) => client.contact.getDepartment(input, call),
	listDepartments: (client, input, { call }) => client.contact.listDepartments(input, call),
	listDepartmentUsers: (client, input, { call }) => client.contact.listDepartmentUsers(input, call),
};
