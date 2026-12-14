export const FeishuServiceErrorCodes = {
	MissingUserGrant: 'MISSING_USER_GRANT',
	InvalidConfig: 'INVALID_CONFIG',
	InvalidInput: 'INVALID_INPUT',
	MissingAppCredential: 'MISSING_APP_CREDENTIAL',
	MissingWebhookConfig: 'MISSING_WEBHOOK_CONFIG',
	ReadOnly: 'READ_ONLY',
	PrincipalMismatch: 'PRINCIPAL_MISMATCH',
	UnboundUserGrant: 'UNBOUND_USER_GRANT',
	Closed: 'CLOSED',
	OperationFailed: 'OPERATION_FAILED',
} as const;
export type FeishuServiceErrorCode = (typeof FeishuServiceErrorCodes)[keyof typeof FeishuServiceErrorCodes];

/**
 * Non-sensitive facts about a failure, next to the message: the validated `log_id`, the upstream HTTP `status`
 * and platform `code` when Feishu answered, and `dispatched: false` when the operation was refused before any
 * request could leave (for example a closed service). Nothing else is carried.
 */
export interface FeishuServiceErrorDetail {
	logId?: string;
	status?: number;
	platformCode?: number;
	dispatched?: false;
	/**
	 * For a missing-scope failure: validated scope names, any one of which would do, and where they came from —
	 * the upstream `permission_violations`, or the catalog entry of the operation when the upstream gave none.
	 */
	scopes?: readonly string[];
	scopeSource?: 'upstream' | 'catalog';
	/** The developer-console link that applies for the scopes (an app scope missing), built locally. */
	consoleUrl?: string;
}

export class FeishuServiceError extends Error {
	/** Validated Feishu `log_id` for support tickets; never contains secrets. */
	declare readonly logId?: string;
	/** Upstream HTTP status, when Feishu answered. */
	declare readonly status?: number;
	/** Upstream platform `code`, when Feishu answered with one. */
	declare readonly platformCode?: number;
	/** `false` when the operation was refused before dispatch. */
	declare readonly dispatched?: false;
	declare readonly scopes?: readonly string[];
	declare readonly scopeSource?: 'upstream' | 'catalog';
	declare readonly consoleUrl?: string;

	constructor(
		readonly code: FeishuServiceErrorCode,
		message: string,
		detail: FeishuServiceErrorDetail = {},
	) {
		super(message);
		this.name = 'FeishuServiceError';
		if (detail.logId !== undefined) this.logId = detail.logId;
		if (detail.status !== undefined) this.status = detail.status;
		if (detail.platformCode !== undefined) this.platformCode = detail.platformCode;
		if (detail.dispatched === false) this.dispatched = false;
		if (detail.scopes?.length) {
			this.scopes = Object.freeze([...detail.scopes]);
			if (detail.scopeSource) this.scopeSource = detail.scopeSource;
		}
		if (detail.consoleUrl) this.consoleUrl = detail.consoleUrl;
	}

	/** The non-sensitive facts of this error, to carry them onto a wrapping error. */
	get detail(): FeishuServiceErrorDetail {
		return {
			...(this.logId !== undefined ? { logId: this.logId } : {}),
			...(this.status !== undefined ? { status: this.status } : {}),
			...(this.platformCode !== undefined ? { platformCode: this.platformCode } : {}),
			...(this.dispatched === false ? { dispatched: false as const } : {}),
			...(this.scopes ? { scopes: this.scopes } : {}),
			...(this.scopeSource ? { scopeSource: this.scopeSource } : {}),
			...(this.consoleUrl ? { consoleUrl: this.consoleUrl } : {}),
		};
	}
}

/**
 * The fixed invalid-input message, naming the top-level contract fields that failed. Only top-level names are
 * shown: nested paths may hold caller-chosen keys, and values are never echoed.
 */
export function feishuInvalidInputMessage(issues: readonly { path: readonly PropertyKey[] }[] = []): string {
	const fields = [...new Set(issues.map((issue) => issue.path[0]).filter((key) => typeof key === 'string'))];
	return fields.length
		? `Invalid Feishu service input: check ${fields.slice(0, 5).join(', ')}`
		: 'Invalid Feishu service input';
}
