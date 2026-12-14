import * as s from '../schema';
import { bot, both, feishu, read } from './meta';

const user = ['user'] as const;

export const FeishuContactContract = {
	getUser: feishu
		.input(s.FeishuGetUserInputSchema)
		.output(s.FeishuGetUserOutputSchema)
		.meta(read(both, 'Get a contact user by id; email lookup through batch_get_id needs bot identity.')),
	// Not in the catalog. lark-cli `contact +search-user` is a read with AuthTypes user only; `+get-user` without an ID
	// reads `authen/v1/user_info` (refused for the bot), and with an ID as user calls `basic_batch`, which also takes a
	// tenant token (live 2026-11-28).
	searchUsers: feishu
		.input(s.FeishuSearchUsersInputSchema)
		.output(s.FeishuSearchUsersOutputSchema)
		.meta(read(user, 'Search users by keyword and/or filters as the signed-in user, paginated with pageToken.')),
	getCurrentUser: feishu
		.input(s.FeishuGetCurrentUserInputSchema)
		.output(s.FeishuGetCurrentUserOutputSchema)
		.meta(read(user, "Get the signed-in user's own profile (authen/v1/user_info).")),
	batchGetUserBasics: feishu
		.input(s.FeishuBatchGetUserBasicsInputSchema)
		.output(s.FeishuBatchGetUserBasicsOutputSchema)
		.meta(read(both, 'Get the basic profiles (name, user_id) of up to 10 users.')),
	batchGetUserId: feishu
		.input(s.FeishuBatchGetUserIdInputSchema)
		.output(s.FeishuBatchGetUserIdOutputSchema)
		.meta(read(bot, 'Look up contact user IDs by emails or mobiles as bot.')),
	getDepartment: feishu
		.input(s.FeishuGetDepartmentInputSchema)
		.output(s.FeishuGetDepartmentOutputSchema)
		.meta(read(both, 'Get a contact department.')),
	listDepartments: feishu
		.input(s.FeishuListDepartmentsInputSchema)
		.output(s.FeishuListDepartmentsOutputSchema)
		.meta(read(both, 'List child departments.')),
	listDepartmentUsers: feishu
		.input(s.FeishuListDepartmentUsersInputSchema)
		.output(s.FeishuListDepartmentUsersOutputSchema)
		.meta(read(both, 'List users directly under a department.')),
};
