import { FEISHU_USER_BASICS_MAX } from '@wener/client/feishu/server';
import { z } from 'zod';
import {
	cloudToken,
	email,
	FeishuUserIdTypeSchema,
	id,
	optionalDynamicValue,
	pageOf,
	pageSize,
	pageToken,
} from './common';

export { FEISHU_USER_BASICS_MAX };

/** Contact fields depend on granted scopes; anything not listed is preserved as-is. */
export const FeishuUserSchema = z.looseObject({
	open_id: z.string().optional(),
	union_id: z.string().optional(),
	user_id: z.string().optional(),
	name: z.string().optional(),
	en_name: z.string().optional(),
	email: z.string().optional(),
	department_ids: z.array(z.string()).optional(),
	avatar: optionalDynamicValue,
	status: optionalDynamicValue,
});

/** Exactly one of `userId` (with `userIdType`) or `email` (resolved through batch_get_id). */
export const FeishuGetUserInputSchema = z
	.strictObject({
		userId: id.optional(),
		email: email.optional(),
		userIdType: FeishuUserIdTypeSchema.optional(),
	})
	.refine((value) => (value.userId === undefined) !== (value.email === undefined), {
		message: 'Provide exactly one of userId or email',
	});
export const FeishuGetUserOutputSchema = FeishuUserSchema;

const batchUserOptions = { userIdType: FeishuUserIdTypeSchema.optional(), includeResigned: z.boolean().optional() };
export const FeishuBatchGetUserIdInputSchema = z.union([
	z.strictObject({ ...batchUserOptions, emails: z.array(email).min(1).max(50) }),
	z.strictObject({
		...batchUserOptions,
		mobiles: z
			.array(
				z
					.string()
					.trim()
					.regex(/^\+?[0-9]{1,20}$/u),
			)
			.min(1)
			.max(50),
	}),
]);
export const FeishuBatchGetUserIdOutputSchema = z.strictObject({
	items: z.array(FeishuUserSchema.extend({ mobile: z.string().optional() })),
});

export const FeishuGetDepartmentInputSchema = z.strictObject({
	departmentId: cloudToken,
	userIdType: FeishuUserIdTypeSchema.optional(),
	departmentIdType: z.enum(['open_department_id', 'department_id']).optional(),
});
export const FeishuListDepartmentUsersInputSchema = FeishuGetDepartmentInputSchema.extend({
	pageSize: pageSize(50),
	pageToken,
});
export const FeishuListDepartmentsInputSchema = FeishuListDepartmentUsersInputSchema.extend({
	fetchChild: z.boolean().optional(),
});
const department = z.looseObject({ name: z.string().optional(), open_department_id: z.string().optional() });
export const FeishuGetDepartmentOutputSchema = z.looseObject({ department });
const contactPage = { has_more: z.boolean().optional(), page_token: z.string().max(2048).optional() };
export const FeishuListDepartmentsOutputSchema = z.looseObject({
	items: z.array(department).optional(),
	...contactPage,
});
export const FeishuListDepartmentUsersOutputSchema = z.looseObject({
	items: z.array(FeishuUserSchema).optional(),
	...contactPage,
});

/** A search keyword, as lark-cli `contact +search-user` bounds it (at most 50 characters). */
const searchQuery = z.string().trim().min(1).max(50);
/**
 * `contact/v3/users/search` (user only): a keyword and/or filters, at least one. A filter is only sent when true;
 * upstream has no "false" filter. Page size 1..30, as lark-cli allows.
 */
export const FeishuSearchUsersInputSchema = z
	.strictObject({
		query: searchQuery.optional(),
		/** open_ids to look up or to restrict the keyword to, at most 100. */
		userIds: z.array(id).min(1).max(100).optional(),
		hasChatted: z.literal(true).optional(),
		hasEnterpriseEmail: z.literal(true).optional(),
		excludeExternalUsers: z.literal(true).optional(),
		leftOrganization: z.literal(true).optional(),
		pageSize: pageSize(30),
		pageToken,
	})
	.refine(
		(value) =>
			Object.entries(value).some(([key, entry]) => key !== 'pageSize' && key !== 'pageToken' && entry !== undefined),
		{
			message: 'Provide a query or at least one filter',
		},
	);
/** One search hit as returned: `id` is the open_id; `display_info` and `meta_data` (names, mail, chat) vary. */
export const FeishuUserSearchHitSchema = z.looseObject({
	id: z.string().optional(),
	display_info: z.string().optional(),
	meta_data: z.looseObject({}).optional(),
});
export const FeishuSearchUsersOutputSchema = pageOf(FeishuUserSearchHitSchema);

/** The signed-in user (`authen/v1/user_info`); fields depend on the granted scopes and are kept as returned. */
export const FeishuGetCurrentUserInputSchema = z.strictObject({}).default({});
export const FeishuGetCurrentUserOutputSchema = FeishuUserSchema;

export const FeishuBatchGetUserBasicsInputSchema = z.strictObject({
	userIds: z.array(id).min(1).max(FEISHU_USER_BASICS_MAX),
	userIdType: FeishuUserIdTypeSchema.optional(),
});
/** Basic profiles (`user_id` in the requested ID type, `name`, `i18n_name`); unknown IDs are left out upstream. */
export const FeishuBatchGetUserBasicsOutputSchema = z.looseObject({
	users: z.array(z.looseObject({ user_id: z.string().optional(), name: z.string().optional() })),
});
