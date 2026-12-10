import {
	LINEAR_MAX_UPLOAD_BYTES,
	type LinearAttachment,
	type LinearDryRunPreview,
	type LinearFetch,
	LinearServiceError,
	LinearServiceErrorCodes,
	type LinearUploadFile,
} from '@wener/client/linear';
import type { ILinearServiceContract, LinearServiceCallOptions } from '../LinearServiceContract';
import { parseLinearIssueRef } from './resolve';

/** Maximum attachment upload size (20 MiB). */
export const LINEAR_ATTACHMENT_MAX_BYTES = LINEAR_MAX_UPLOAD_BYTES;

/**
 * Strict SSRF allowlist for Linear presigned upload destinations.
 * Only official Linear upload storage hosts over HTTPS without userinfo or custom ports are accepted.
 */
const ALLOWED_GCS_SUBDOMAIN =
	/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.storage\.googleapis\.com$/u;

const FORBIDDEN_UPLOAD_HEADERS = new Set(['authorization', 'proxy-authorization', 'cookie', 'host']);

const EXTENSION_CONTENT_TYPES: Record<string, string> = {
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.gif': 'image/gif',
	'.webp': 'image/webp',
	'.svg': 'image/svg+xml',
	'.pdf': 'application/pdf',
	'.txt': 'text/plain; charset=utf-8',
	'.md': 'text/markdown; charset=utf-8',
	'.json': 'application/json',
	'.csv': 'text/csv; charset=utf-8',
	'.log': 'text/plain; charset=utf-8',
	'.zip': 'application/zip',
	'.gz': 'application/gzip',
	'.tar': 'application/x-tar',
	'.mp4': 'video/mp4',
	'.mov': 'video/quicktime',
};

/** Browser-safe MIME type inference from filename extension. */
export function inferLinearContentType(filename: string): string {
	const trimmed = filename.trim().toLowerCase();
	const dot = trimmed.lastIndexOf('.');
	if (dot <= 0) return 'application/octet-stream';
	const ext = trimmed.slice(dot);
	return Object.hasOwn(EXTENSION_CONTENT_TYPES, ext) ? EXTENSION_CONTENT_TYPES[ext]! : 'application/octet-stream';
}

/**
 * Validate a presigned Linear upload URL against SSRF rules:
 * - must use `https:`
 * - must not carry userinfo (`user:pass@`)
 * - must not specify a custom port
 * - host must be `uploads.linear.app`, `storage.googleapis.com`, or `*.storage.googleapis.com`
 */
export function validateLinearUploadUrl(rawUrl: string): URL {
	let parsed: URL;
	try {
		parsed = new URL(rawUrl);
	} catch {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			'Linear upload URL is invalid and was rejected',
		);
	}
	if (parsed.protocol !== 'https:') {
		throw new LinearServiceError(LinearServiceErrorCodes.ValidationFailed, 'Linear upload URL must use https:');
	}
	if (parsed.username !== '' || parsed.password !== '') {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			'Linear upload URL must not include credentials/userinfo',
		);
	}
	if (parsed.port !== '') {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			'Linear upload URL must use the default HTTPS port',
		);
	}
	const host = parsed.hostname.toLowerCase();
	const allowed =
		host === 'uploads.linear.app' || host === 'storage.googleapis.com' || ALLOWED_GCS_SUBDOMAIN.test(host);
	if (!allowed) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			`Linear upload URL host "${host}" is not an allowed Linear storage domain`,
		);
	}
	return parsed;
}

function validateLinearAssetUrl(rawUrl: string): string {
	let parsed: URL;
	try {
		parsed = new URL(rawUrl);
	} catch {
		throw new LinearServiceError(LinearServiceErrorCodes.OperationFailed, 'Linear returned an invalid asset URL');
	}
	if (parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '') {
		throw new LinearServiceError(LinearServiceErrorCodes.OperationFailed, 'Linear returned an unsafe asset URL');
	}
	return parsed.toString();
}

/**
 * Thrown when bytes were successfully uploaded to Linear storage (step 2)
 * but linking the resulting `assetUrl` to the issue (step 3) failed.
 * Exposes `assetUrl` so callers can retry `createAttachment` without re-uploading bytes.
 */
export class LinearAttachmentBindError extends LinearServiceError {
	readonly assetUrl: string;
	readonly issueId: string;

	constructor(assetUrl: string, issueId: string, cause?: unknown) {
		const detail = cause instanceof Error ? cause.message : 'attachment creation failed';
		super(
			cause instanceof LinearServiceError ? cause.code : LinearServiceErrorCodes.OperationFailed,
			`File uploaded to ${assetUrl} but failed to bind attachment to issue ${issueId}: ${detail}`,
		);
		this.name = 'LinearAttachmentBindError';
		this.assetUrl = assetUrl;
		this.issueId = issueId;
		this.cause = cause;
	}
}

/** Minimal browser-safe service surface needed by `uploadIssueAttachment`. */
export interface LinearAttachmentUploadService
	extends Pick<ILinearServiceContract, 'requestFileUpload' | 'createAttachment'> {
	readonly readOnly?: boolean;
}

export interface LinearUploadAttachmentBaseInput {
	/** Target issue UUID, identifier (`ENG-123`), or Linear issue URL. */
	issueId: string;
	/** File name reported to Linear (basename, no path separators). */
	filename: string;
	/** Optional MIME content type; inferred from `filename` when omitted. */
	contentType?: string;
	/** Optional attachment display title; defaults to `filename`. */
	title?: string;
	/** Optional attachment subtitle. */
	subtitle?: string;
	/** Whether the uploaded asset should be publicly accessible (Linear default: false). */
	makePublic?: boolean;
}

export interface LinearUploadAttachmentLiveInput extends LinearUploadAttachmentBaseInput {
	dryRun?: false;
	bytes: Uint8Array;
	size?: number;
}

export interface LinearUploadAttachmentDryRunInput extends LinearUploadAttachmentBaseInput {
	dryRun: true;
	size: number;
	bytes?: Uint8Array;
}

export type LinearUploadAttachmentInput = LinearUploadAttachmentLiveInput | LinearUploadAttachmentDryRunInput;

export interface LinearUploadAttachmentOptions extends LinearServiceCallOptions {
	/** Injectable fetch used solely for the presigned storage PUT (never receives Linear API Key). */
	uploadFetch?: LinearFetch;
}

export interface LinearUploadAttachmentResult {
	assetUrl: string;
	filename: string;
	contentType: string;
	size: number;
	attachment: LinearAttachment;
}

export interface LinearUploadAttachmentDryRunPreview {
	dryRun: true;
	operation: 'uploadIssueAttachment';
	risk: 'write';
	size: number;
	contentType: string;
	steps: readonly [LinearDryRunPreview, LinearDryRunPreview];
}

function isDryRunPreview(value: unknown): value is LinearDryRunPreview {
	return value !== null && typeof value === 'object' && (value as { dryRun?: unknown }).dryRun === true;
}

function normalizeFilename(raw: string): string {
	const trimmed = raw.trim();
	if (!trimmed || /[/\\\0]/u.test(trimmed) || trimmed === '.' || trimmed === '..') {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			'Linear attachment filename must be a non-empty file name without path separators',
		);
	}
	if (trimmed.length > 512) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			'Linear attachment filename exceeds 512 characters',
		);
	}
	return trimmed;
}

function validateSize(size: number): number {
	if (!Number.isSafeInteger(size) || size < 1) {
		throw new LinearServiceError(LinearServiceErrorCodes.ValidationFailed, 'Linear attachment file must not be empty');
	}
	if (size > LINEAR_ATTACHMENT_MAX_BYTES) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			`Linear attachment exceeds maximum size of ${LINEAR_ATTACHMENT_MAX_BYTES} bytes`,
		);
	}
	return size;
}

function buildPresignedPutHeaders(uploadFile: LinearUploadFile, contentType: string): Headers {
	const headers = new Headers();
	for (const entry of uploadFile.headers) {
		const key = entry.key.trim();
		if (!key || FORBIDDEN_UPLOAD_HEADERS.has(key.toLowerCase())) continue;
		headers.set(key, entry.value);
	}
	if (!headers.has('content-type')) {
		headers.set('content-type', contentType);
	}
	// Guarantee no auth or cookie header can ever leave toward third-party storage.
	headers.delete('authorization');
	headers.delete('proxy-authorization');
	headers.delete('cookie');
	return headers;
}

/**
 * Browser-safe 3-step Linear issue attachment upload flow:
 * 1. `service.requestFileUpload` to obtain a presigned upload URL, headers, and final `assetUrl`
 * 2. SSRF-validated `PUT` upload with `redirect: 'error'` and zero Linear credentials
 * 3. `service.createAttachment` to bind `assetUrl` to the issue (surfaces `LinearAttachmentBindError`
 *    carrying `assetUrl` if step 2 succeeded and step 3 failed so callers avoid re-uploading)
 */
export async function uploadIssueAttachment(
	service: LinearAttachmentUploadService,
	input: LinearUploadAttachmentDryRunInput,
	options?: LinearUploadAttachmentOptions,
): Promise<LinearUploadAttachmentDryRunPreview>;
export async function uploadIssueAttachment(
	service: LinearAttachmentUploadService,
	input: LinearUploadAttachmentLiveInput,
	options?: LinearUploadAttachmentOptions,
): Promise<LinearUploadAttachmentResult>;
export async function uploadIssueAttachment(
	service: LinearAttachmentUploadService,
	input: LinearUploadAttachmentInput,
	options?: LinearUploadAttachmentOptions,
): Promise<LinearUploadAttachmentResult | LinearUploadAttachmentDryRunPreview>;
export async function uploadIssueAttachment(
	service: LinearAttachmentUploadService,
	input: LinearUploadAttachmentInput,
	options: LinearUploadAttachmentOptions = {},
): Promise<LinearUploadAttachmentResult | LinearUploadAttachmentDryRunPreview> {
	if (input.dryRun !== true && 'readOnly' in service && service.readOnly === true) {
		throw new LinearServiceError(LinearServiceErrorCodes.ReadOnly, 'Linear service is read-only');
	}
	options.signal?.throwIfAborted();

	const issueId = parseLinearIssueRef(input.issueId).value;
	const filename = normalizeFilename(input.filename);
	const contentType = (input.contentType?.trim() || inferLinearContentType(filename)).trim();
	const title = input.title?.trim() || filename;
	const subtitle = input.subtitle?.trim() || undefined;
	const size = validateSize(input.dryRun === true ? input.size : input.bytes.byteLength);

	if (input.dryRun === true) {
		const uploadStep = await service.requestFileUpload(
			{
				dryRun: true,
				contentType,
				filename,
				size,
				...(input.makePublic !== undefined ? { makePublic: input.makePublic } : {}),
			},
			{ signal: options.signal },
		);
		const bindStep = await service.createAttachment(
			{
				dryRun: true,
				issueId,
				url: 'https://uploads.linear.app/pending-upload',
				title,
				...(subtitle !== undefined ? { subtitle } : {}),
			},
			{ signal: options.signal },
		);
		if (!isDryRunPreview(uploadStep) || !isDryRunPreview(bindStep)) {
			throw new LinearServiceError(
				LinearServiceErrorCodes.OperationFailed,
				'Linear upload dry-run preview did not return expected preview objects',
			);
		}
		return {
			dryRun: true,
			operation: 'uploadIssueAttachment',
			risk: 'write',
			size,
			contentType,
			steps: [uploadStep, bindStep],
		};
	}

	// Step 1: Request presigned upload URL and target assetUrl from Linear.
	const uploadResult = await service.requestFileUpload(
		{
			contentType,
			filename,
			size,
			...(input.makePublic !== undefined ? { makePublic: input.makePublic } : {}),
		},
		{ signal: options.signal },
	);
	if (isDryRunPreview(uploadResult)) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.OperationFailed,
			'Unexpected dry-run preview during live file upload',
		);
	}

	const uploadUrl = validateLinearUploadUrl(uploadResult.uploadUrl);
	const assetUrl = validateLinearAssetUrl(uploadResult.assetUrl);
	const headers = buildPresignedPutHeaders(uploadResult, contentType);

	// Step 2: Upload bytes directly to presigned storage with `redirect: 'error'` and no Linear API Key.
	options.signal?.throwIfAborted();
	const uploadFetch = options.uploadFetch ?? globalThis.fetch;
	if (!uploadFetch) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.InvalidConfig,
			'Linear attachment upload requires a fetch implementation',
		);
	}
	let response: Response;
	try {
		response = await uploadFetch(uploadUrl.toString(), {
			method: 'PUT',
			headers,
			body: new Uint8Array(input.bytes),
			redirect: 'error',
			signal: options.signal,
		});
	} catch (error) {
		options.signal?.throwIfAborted();
		if (error instanceof LinearServiceError) throw error;
		throw new LinearServiceError(LinearServiceErrorCodes.NetworkError, 'Linear attachment storage upload failed');
	}
	if (!response.ok) {
		await response.body?.cancel().catch(() => undefined);
		throw new LinearServiceError(
			LinearServiceErrorCodes.OperationFailed,
			`Linear attachment storage upload failed (HTTP ${response.status})`,
		);
	}
	await response.body?.cancel().catch(() => undefined);

	// Step 3: Bind uploaded assetUrl to the issue; preserve assetUrl on failure so caller can recover.
	options.signal?.throwIfAborted();
	try {
		const attachment = await service.createAttachment(
			{
				issueId,
				url: assetUrl,
				title,
				...(subtitle !== undefined ? { subtitle } : {}),
			},
			{ signal: options.signal },
		);
		if (isDryRunPreview(attachment)) {
			throw new LinearServiceError(
				LinearServiceErrorCodes.OperationFailed,
				'Unexpected dry-run preview during attachment binding',
			);
		}
		return {
			assetUrl,
			filename,
			contentType,
			size,
			attachment,
		};
	} catch (error) {
		throw new LinearAttachmentBindError(assetUrl, issueId, error);
	}
}
