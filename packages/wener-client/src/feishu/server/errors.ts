import { type FeishuCallRequest, isRecord } from './types';

/** Error messages never include the request URL, headers, token or app secret. */

/** Codes reporting an invalid or expired tenant access token; the cached token is dropped and the call retried once. */
export const FEISHU_TOKEN_INVALID_CODES: ReadonlySet<number> = new Set([99991661, 99991663, 99991668]);

export class FeishuOpenApiError extends Error {
	override name = 'FeishuOpenApiError';
	readonly status?: number;
	readonly code?: number;
	readonly logId?: string;
	/** Scopes the platform reported as missing (`error.permission_violations[].subject`), validated. */
	readonly scopes?: readonly string[];

	constructor(
		message: string,
		detail: { status?: number; code?: number; logId?: string; scopes?: readonly string[] } = {},
	) {
		super(message);
		this.status = detail.status;
		this.code = detail.code;
		this.logId = detail.logId;
		if (detail.scopes?.length) this.scopes = detail.scopes;
	}
}

/** The upstream returned `code: 0` but not the documented shape. */
export function invalidResponse(): FeishuOpenApiError {
	return new FeishuOpenApiError('Feishu OpenAPI response is invalid');
}

/** Platform codes for a missing scope: the app has not applied for it, or the user has not granted it. */
export const FEISHU_APP_SCOPE_MISSING = 99991672;
export const FEISHU_USER_SCOPE_MISSING = 99991679;

/** A scope name such as `im:message:send_as_bot`; anything else in an upstream field is dropped. */
export const FEISHU_SCOPE_PATTERN = /^[a-z][a-z0-9_]*(?::[a-z0-9_.-]+)+$/u;
const MAX_SCOPES = 10;

/** Valid, distinct scope names, at most ten, in the given order. */
export function feishuScopes(values: readonly unknown[]): string[] {
	const scopes: string[] = [];
	for (const value of values) {
		if (typeof value !== 'string' || value.length > 128 || !FEISHU_SCOPE_PATTERN.test(value)) continue;
		if (!scopes.includes(value)) scopes.push(value);
		if (scopes.length === MAX_SCOPES) break;
	}
	return scopes;
}

/**
 * The missing scopes of an error body, as lark-cli `extractMissingScopes` reads them:
 * `error.permission_violations[].subject`. Free-text fields (`msg`, `description`) are never read.
 */
function violatedScopes(error: Record<string, unknown>): string[] {
	const violations = error.permission_violations;
	if (!Array.isArray(violations)) return [];
	return feishuScopes(violations.map((violation) => (isRecord(violation) ? violation.subject : undefined)));
}

export function failure(prefix: string, status: number | undefined, body: unknown): FeishuOpenApiError {
	const record = isRecord(body) ? body : {};
	const code = typeof record.code === 'number' && Number.isSafeInteger(record.code) ? record.code : undefined;
	const error = isRecord(record.error) ? record.error : {};
	const logId =
		typeof error.log_id === 'string' && /^[A-Za-z0-9_-]{1,128}$/u.test(error.log_id) ? error.log_id : undefined;
	const scopes = violatedScopes(error);
	return new FeishuOpenApiError(`${prefix}${formatFeishuFailureDetail({ status, code, logId, scopes })}`, {
		status,
		code,
		logId,
		scopes,
	});
}

export interface FeishuFailureDetail {
	status?: number;
	code?: number;
	logId?: string;
	scopes?: readonly string[];
}

const PART = '(?:HTTP \\d{3}|code=-?\\d+|log_id=[A-Za-z0-9_-]+|scopes=[a-z0-9_:.|-]+)';
const DETAIL = new RegExp(`\\((${PART}(?:, ${PART})*)\\)`, 'u');

/**
 * The failure detail suffix, ` (HTTP 400, code=1770001, log_id=…, scopes=a|b)`. Cross-package contract: the service
 * layer keeps these as structured fields, and parses this suffix back with {@link parseFeishuFailureDetail} only
 * when a transport kept nothing but the message. Change both together.
 */
export function formatFeishuFailureDetail(detail: FeishuFailureDetail): string {
	const parts = [
		detail.status !== undefined ? `HTTP ${detail.status}` : undefined,
		detail.code !== undefined ? `code=${detail.code}` : undefined,
		detail.logId ? `log_id=${detail.logId}` : undefined,
		detail.scopes?.length ? `scopes=${detail.scopes.join('|')}` : undefined,
	].filter(Boolean);
	return parts.length ? ` (${parts.join(', ')})` : '';
}

/** The `status`, platform `code` and scopes of a message built with {@link formatFeishuFailureDetail}. */
export function parseFeishuFailureDetail(message: string): { status?: number; code?: number; scopes?: string[] } {
	const suffix = DETAIL.exec(message);
	if (!suffix) return {};
	const out: { status?: number; code?: number; scopes?: string[] } = {};
	for (const part of suffix[1]!.split(', ')) {
		if (part.startsWith('HTTP ')) out.status = Number(part.slice('HTTP '.length));
		else if (part.startsWith('code=')) out.code = Number(part.slice('code='.length));
		else if (part.startsWith('scopes=')) {
			const scopes = feishuScopes(part.slice('scopes='.length).split('|'));
			if (scopes.length) out.scopes = scopes;
		}
	}
	return out;
}

export async function safeTransport<T>(
	prefix: string,
	signal: AbortSignal | undefined,
	run: () => Promise<T>,
	preserveApiError = false,
): Promise<T> {
	try {
		return await run();
	} catch (error) {
		signal?.throwIfAborted();
		if (preserveApiError && error instanceof FeishuOpenApiError) throw error;
		throw new FeishuOpenApiError(prefix);
	}
}

/**
 * Raised by a preview client in place of sending. It carries the first planned request, so a preview
 * never depends on response data; see {@link describeFeishuPlannedRequest}.
 */
export class FeishuPlannedRequest extends Error {
	override name = 'FeishuPlannedRequest';

	constructor(readonly request: FeishuCallRequest) {
		super('Feishu request planned for preview');
	}
}
