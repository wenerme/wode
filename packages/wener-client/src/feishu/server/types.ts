import type { FetchLike } from '@wener/utils';
import { type FeishuDomain, getFeishuEndpoints } from './endpoints';
import type { FeishuReceiveIdType } from './values';

/** Shared Feishu OpenAPI constants and types. */

export const FEISHU_OPEN_API_BASE_URL = getFeishuEndpoints().apiBaseUrl;
/** Feishu documented limits for IM uploads. */
export const FEISHU_MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const FEISHU_MAX_FILE_BYTES = 30 * 1024 * 1024;
/** Default and maximum size accepted for a downloaded message resource. */
export const FEISHU_MAX_RESOURCE_BYTES = 30 * 1024 * 1024;
export const FEISHU_DRIVE_UPLOAD_LIMIT = 20 * 1024 * 1024;
/**
 * Multipart Drive uploads: Feishu splits files into fixed 4 MiB blocks (`upload_prepare` documentation, as the
 * official Node SDK quotes it), so one part never carries more than this.
 */
export const FEISHU_DRIVE_UPLOAD_BLOCK = 4 * 1024 * 1024;
/**
 * The largest multipart upload started here. Neither lark-cli nor the official SDK states a file size limit for
 * `upload_prepare`; 2 GiB (512 blocks of 4 MiB) is a local bound on one run, not a Feishu limit, to raise once a
 * real tenant confirms larger uploads.
 */
export const FEISHU_DRIVE_MULTIPART_LIMIT = 2 * 1024 * 1024 * 1024;

export type FeishuUserIdType = 'open_id' | 'union_id' | 'user_id';
export type FeishuFileType = 'opus' | 'mp4' | 'pdf' | 'doc' | 'xls' | 'ppt' | 'stream';
export type FeishuRecord = Record<string, unknown>;

/**
 * A list page: every upstream field is kept under its original name and value (`has_more`,
 * `page_token`, `next_page_token`, totals, …). `items` is always an array, and `hasMore` /
 * `pageToken` are added for convenience; they never replace the raw fields.
 */
export type FeishuPage<T = FeishuRecord> = FeishuRecord & {
	items: T[];
	hasMore: boolean;
	pageToken?: string;
};

/** The effective caller: the configured app for tenant tokens, or the signed-in user. */
export interface FeishuWhoami {
	identity: 'tenant' | 'user';
	appId: string;
	/** `app_id` for tenant tokens; the user's `open_id` for user tokens. */
	principalId: string;
	/** The binding key accepted by {@link FeishuCallOptions.principal}. */
	principal: string;
}

export interface FeishuCallOptions {
	signal?: AbortSignal;
	/** Set false for a GET/HEAD request that must not be replayed. Other methods never replay. */
	retryOnInvalidToken?: boolean;
	/**
	 * Required caller ({@link feishuPrincipal}). The bearer chosen for each attempt must belong to it;
	 * otherwise the call fails before the request is sent.
	 */
	principal?: string;
}

/** A user bearer and the signed-in user's `open_id` recorded with the grant. */
export interface FeishuUserToken {
	accessToken: string;
	openId?: string;
}

/**
 * Resolve the user bearer for one attempt. When `principal` is set, the provider must refuse a grant
 * that does not belong to it before any network use, including a refresh.
 */
export type FeishuUserTokenProvider = (options: {
	signal?: AbortSignal;
	rejectedToken?: string;
	principal?: string;
}) => Promise<string | FeishuUserToken>;

export type FeishuOpenApiClientOptions = {
	fetch?: FetchLike;
	domain?: FeishuDomain;
	/** Clock used for token expiry; injectable for tests. */
	now?: () => number;
} & (
	| { authKind?: 'tenant'; appId: string; appSecret: string; baseUrl?: string }
	| { authKind: 'user'; appId?: string; getUserAccessToken: FeishuUserTokenProvider }
	/** Never sends: the first request is reported as {@link FeishuPlannedRequest}; no credential is used. */
	| { authKind: 'preview' }
);

export interface FeishuResource {
	data: Uint8Array;
	contentType?: string;
	filename?: string;
}

type QueryValue = string | number | boolean;
export type FeishuQuery = Record<string, QueryValue | readonly QueryValue[] | undefined>;

/** One OpenAPI request: a path relative to the API root plus query and an optional body. */
export interface FeishuCallRequest {
	method: string;
	path: string;
	/** The path with `{name}` placeholders instead of identifiers; used for safe previews. Defaults to `path`. */
	route?: string;
	/**
	 * Parts whose keys the caller chose (a pass-through settings object, a raw request). A preview lists
	 * only declared field names there and counts the rest.
	 */
	callerKeys?: { json?: boolean; query?: boolean };
	/**
	 * A write the server applies once per its own key (an upload part, by `seq`): after a token-invalid answer it is
	 * sent again once with a fresh token, as a GET is. Other writes never replay.
	 */
	idempotent?: boolean;
	query?: FeishuQuery;
	json?: unknown;
	/** Raw string body sent without a content type (generic request passthrough). */
	text?: string;
	form?: FormData;
	/**
	 * A multipart body described by its parts only: binary parts carry their size, never content. Only a
	 * preview client accepts it; any other client refuses to send it.
	 */
	formPreview?: readonly (readonly [string, string | FeishuContentSize])[];
}

/** Upload content a preview describes by size without carrying the bytes. */
export interface FeishuContentSize {
	readonly size: number;
}

/** Upload content: the bytes to send, or for a dry run only their size. */
export type FeishuUploadContent = Uint8Array | FeishuContentSize;

export interface FeishuRequestParams {
	/**
	 * Relative OpenAPI path (`im/v1/messages`) or an absolute path under the API root
	 * (`/open-apis/im/v1/messages`, as produced by `buildFeishuApiRequest`); never another origin.
	 */
	path: string;
	/** Defaults to POST when a body is present, otherwise GET. */
	method?: string;
	/** Array values are sent as repeated parameters. */
	query?: FeishuQuery;
	/** Plain values are sent as JSON; strings are sent verbatim. Ignored for GET/HEAD. */
	body?: unknown;
}

export interface FeishuSendMessageParams {
	receiveId: string;
	receiveIdType: FeishuReceiveIdType;
	msgType: string;
	/** JSON-encoded message content as required by `im/v1/messages`. */
	content: string;
	uuid?: string;
}

export function isRecord(value: unknown): value is FeishuRecord {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}
