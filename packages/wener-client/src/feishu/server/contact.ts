import { FeishuApiBase } from './core';
import { FeishuOpenApiError, invalidResponse } from './errors';
import { feishuRoute } from './path';
import { recordPage, withRecord } from './response';
import { type FeishuCallOptions, type FeishuRecord, type FeishuUserIdType, isRecord } from './types';

type DepartmentQuery = {
	departmentId: string;
	userIdType?: FeishuUserIdType;
	departmentIdType?: 'open_department_id' | 'department_id';
};
type ContactPage = { pageSize?: number; pageToken?: string };

/** `contact/v3/users/basic_batch` answers at most this many IDs per request (live: 11 is refused with 99992402). */
export const FEISHU_USER_BASICS_MAX = 10;

/**
 * Filters of `contact/v3/users/search`; each is only sent when true (upstream treats an absent filter as off). The
 * names follow lark-cli `contact +search-user`: `hasChatted` is `has_contact`, `excludeExternalUsers` is
 * `exclude_outer_contact`, `leftOrganization` is `is_resigned`.
 */
export interface FeishuUserSearchFilter {
	userIds?: string[];
	hasChatted?: boolean;
	hasEnterpriseEmail?: boolean;
	excludeExternalUsers?: boolean;
	leftOrganization?: boolean;
}

/** Contact users and departments (`client.contact`). */
export class FeishuContactApi extends FeishuApiBase {
	async getUser(
		params: {
			userId: string;
			userIdType?: FeishuUserIdType;
			departmentIdType?: 'department_id' | 'open_department_id';
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('contact/v3/users/{user_id}', { user_id: params.userId }),
				query: { user_id_type: params.userIdType, department_id_type: params.departmentIdType },
			},
			options,
		);
		return isRecord(data.user) ? data.user : {};
	}

	/**
	 * `POST contact/v3/users/search` (user token only): one page of users matching a keyword and/or filters. Items keep
	 * the upstream shape (`id` is the open_id, `display_info`, `meta_data`); `hasMore` / `pageToken` are added.
	 */
	async searchUsers(
		params: { query?: string } & FeishuUserSearchFilter & ContactPage,
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { items: FeishuRecord[]; hasMore: boolean; pageToken?: string }> {
		const filter = {
			...(params.userIds?.length ? { user_ids: params.userIds } : {}),
			...(params.leftOrganization ? { is_resigned: true } : {}),
			...(params.hasChatted ? { has_contact: true } : {}),
			...(params.excludeExternalUsers ? { exclude_outer_contact: true } : {}),
			...(params.hasEnterpriseEmail ? { has_enterprise_email: true } : {}),
		};
		const query = params.query?.trim();
		if (!query && !Object.keys(filter).length)
			throw new FeishuOpenApiError('Feishu user search needs a query or a filter');
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('contact/v3/users/search'),
				query: { page_size: params.pageSize, page_token: params.pageToken },
				json: { ...(query ? { query } : {}), ...(Object.keys(filter).length ? { filter } : {}) },
			},
			options,
		);
		return recordPage(data, 'items');
	}

	/** `GET authen/v1/user_info` (user token only): the signed-in user's own profile, as returned. */
	async getCurrentUser(options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		return this.transport.json({ method: 'GET', ...feishuRoute('authen/v1/user_info') }, options);
	}

	/**
	 * `POST contact/v3/users/basic_batch`: basic profiles (`user_id`, `name`, `i18n_name`) of up to
	 * {@link FEISHU_USER_BASICS_MAX} users; accepts user and tenant tokens.
	 */
	async batchGetUserBasics(
		params: { userIds: string[]; userIdType?: FeishuUserIdType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { users: FeishuRecord[] }> {
		if (!params.userIds.length || params.userIds.length > FEISHU_USER_BASICS_MAX)
			throw new FeishuOpenApiError(`Feishu user IDs must be 1..${FEISHU_USER_BASICS_MAX}`);
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('contact/v3/users/basic_batch'),
				query: { user_id_type: params.userIdType },
				json: { user_ids: params.userIds },
			},
			options,
		);
		const users = data.users ?? [];
		if (!Array.isArray(users) || !users.every(isRecord)) throw invalidResponse();
		return { ...data, users };
	}

	async batchGetUserId(
		params: { emails?: string[]; mobiles?: string[]; userIdType?: FeishuUserIdType; includeResigned?: boolean },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord[]> {
		if (!params.emails?.length && !params.mobiles?.length)
			throw new FeishuOpenApiError('Feishu email or mobile is required');
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('contact/v3/users/batch_get_id'),
				query: { user_id_type: params.userIdType },
				json: { emails: params.emails, mobiles: params.mobiles, include_resigned: params.includeResigned },
			},
			options,
		);
		return Array.isArray(data.user_list) ? data.user_list.filter(isRecord) : [];
	}

	async listDepartmentUsers(p: DepartmentQuery & ContactPage, options: FeishuCallOptions = {}) {
		return this.transport.json(
			{
				method: 'GET',
				...feishuRoute('contact/v3/users/find_by_department'),
				query: {
					department_id: p.departmentId,
					department_id_type: p.departmentIdType,
					user_id_type: p.userIdType,
					page_size: p.pageSize,
					page_token: p.pageToken,
				},
			},
			options,
		);
	}

	async getDepartment(
		p: DepartmentQuery,
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { department: FeishuRecord }> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('contact/v3/departments/{department_id}', { department_id: p.departmentId }),
				query: { department_id_type: p.departmentIdType, user_id_type: p.userIdType },
			},
			options,
		);
		return withRecord(data, 'department');
	}

	async listDepartments(p: DepartmentQuery & ContactPage & { fetchChild?: boolean }, options: FeishuCallOptions = {}) {
		return this.transport.json(
			{
				method: 'GET',
				...feishuRoute('contact/v3/departments/{department_id}/children', { department_id: p.departmentId }),
				query: {
					department_id_type: p.departmentIdType,
					user_id_type: p.userIdType,
					page_size: p.pageSize,
					page_token: p.pageToken,
					fetch_child: p.fetchChild,
				},
			},
			options,
		);
	}
}
