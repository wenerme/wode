import { FeishuOpenApiError } from './errors';

/** The receiver kinds `im/v1/messages` accepts as `receive_id_type`. */
export type FeishuReceiveIdType = 'open_id' | 'union_id' | 'user_id' | 'email' | 'chat_id';

const RECEIVE_ID: Readonly<Record<FeishuReceiveIdType, RegExp>> = {
	open_id: /^ou_[A-Za-z0-9_-]{1,252}$/u,
	union_id: /^on_[A-Za-z0-9_-]{1,252}$/u,
	chat_id: /^oc_[A-Za-z0-9_-]{1,252}$/u,
	// Tenant user IDs are admin-defined; only whitespace and control characters are excluded.
	user_id: /^[^\s\u0000-\u001f\u007f]{1,256}$/u,
	email: /^[^\s@\u0000-\u001f\u007f]{1,64}@[^\s@\u0000-\u001f\u007f]{1,255}$/u,
};

/** Whether `value` has the shape of a receiver of `type`; body values are never path-checked. */
export function isFeishuReceiveId(type: FeishuReceiveIdType, value: string): boolean {
	return typeof value === 'string' && Object.hasOwn(RECEIVE_ID, type) && RECEIVE_ID[type].test(value);
}

/** A required query or body value: non-empty. Path placeholders use `segment()` instead. */
export function requireFeishuValue(name: string, value: string): string {
	if (typeof value !== 'string' || !value.trim()) throw new FeishuOpenApiError(`Feishu ${name} is required`);
	return value;
}
