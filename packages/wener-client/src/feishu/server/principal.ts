import { FeishuOpenApiError } from './errors';

export const PRINCIPAL_ID = /^[A-Za-z0-9_-]{1,256}$/u;

/** The canonical caller key: `appId:appId` for tenant tokens, `appId:open_id` for user tokens. */
export function feishuPrincipal(appId: string, subjectId: string): string {
	if (!PRINCIPAL_ID.test(appId) || !PRINCIPAL_ID.test(subjectId))
		throw new FeishuOpenApiError('Feishu principal is invalid');
	return `${appId}:${subjectId}`;
}

export const FEISHU_PRINCIPAL_MISMATCH = 'Feishu caller does not match the bound principal';
