import { z } from 'zod';
import { FeishuRequestedIdentitySchema } from '../auth';
import { dryRun, FeishuRequestPreviewSchema, optionalDynamicValue } from './common';

const identityDiagnostics = {
	requestedIdentity: FeishuRequestedIdentitySchema.optional(),
	resolvedIdentity: z.enum(['tenant', 'user']).optional(),
};

/**
 * Generic Feishu OpenAPI layer schemas (phase 1). The catalog itself lives in
 * `@wener/client/feishu/openapi` and is imported lazily by the service, never by these schemas.
 */
export const FeishuApiRiskSchema = z.enum(['read', 'write', 'high-risk-write']);
const apiId = z
	.string()
	.min(3)
	.max(200)
	.regex(/^[a-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/u);
const record = z.record(z.string(), z.unknown());

export const FeishuApiSummarySchema = z.looseObject({
	id: z.string(),
	service: z.string(),
	resource: z.string(),
	method: z.string(),
	httpMethod: z.string(),
	path: z.string(),
	risk: z.string(),
	accessTokens: z.array(z.string()),
	scopes: z.array(z.string()),
	scopeHint: z.array(z.string()).optional(),
	scopeStatus: z.literal('unverified').optional(),
	...identityDiagnostics,
	summary: z.string(),
	docUrl: z.string(),
	multipart: z.boolean().optional(),
	/** False when this service cannot call it (user-token only, or multipart upload). */
	available: z.boolean(),
	unavailableReason: z.string().optional(),
});

export const FeishuListApiInputSchema = z
	.strictObject({
		service: z.string().min(1).max(64).optional(),
		risk: FeishuApiRiskSchema.optional(),
		/** Case-insensitive text filter over id, path and summary. */
		query: z.string().min(1).max(200).optional(),
		includeUnavailable: z.boolean().optional(),
	})
	.default({});
export const FeishuListApiOutputSchema = z.strictObject({
	items: z.array(FeishuApiSummarySchema),
	total: z.number().int(),
});

export const FeishuDescribeApiInputSchema = z.strictObject({ id: apiId });
export const FeishuDescribeApiOutputSchema = FeishuApiSummarySchema.extend({
	/** JSON Schemas of the request parts and of the response `data` payload. */
	schemas: z.strictObject({
		pathParams: record.optional(),
		query: record.optional(),
		body: record.optional(),
		response: record.optional(),
	}),
});

const callInput = {
	id: apiId,
	path: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
	query: record.optional(),
	body: optionalDynamicValue,
	/** Validate and return the built request without credentials or HTTP. */
	dryRun: z.boolean().optional(),
};
export const FeishuCallReadApiInputSchema = z.strictObject(callInput);
export const FeishuCallWriteApiInputSchema = z.strictObject({
	...callInput,
	/** Required in addition to a writable service for `high-risk-write` APIs. */
	confirmHighRisk: z.boolean().optional(),
});

export const FeishuApiRequestSchema = FeishuRequestPreviewSchema;
export const FeishuCallApiOutputSchema = z.strictObject({
	id: z.string(),
	...identityDiagnostics,
	dryRun: z.boolean().optional(),
	/** Present for dry runs only. */
	request: FeishuApiRequestSchema.optional(),
	/** Dry runs only: top-level body fields the catalog does not declare, counted, never named. */
	undeclaredBodyFields: z.number().int().min(1).optional(),
	/** The response envelope `data` payload (or raw text/Blob for non-JSON responses). */
	data: optionalDynamicValue,
	/** Set when `data` does not match the catalog response schema; the data is still returned. */
	schemaWarning: z.string().optional(),
});

export const FeishuRequestInputSchema = z.strictObject({
	dryRun,
	path: z.string().min(1).max(2048),
	method: z.string().min(1).max(16).optional(),
	params: z.record(z.string(), z.string()).optional(),
	body: optionalDynamicValue,
});
/** Raw OpenAPI calls return the JSON envelope, text for text/*, or a bounded Blob otherwise. */
export const FeishuRequestOutputSchema = z.unknown();
