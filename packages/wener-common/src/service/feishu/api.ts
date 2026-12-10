import type { FeishuCallOptions, FeishuDomain, FeishuOpenApiClient } from '@wener/client/feishu/server';
import { z } from 'zod';
import { toJsonSchema } from '../../schema';
import type { FeishuDescribeApiOutputSchema, FeishuListApiOutputSchema } from './schema/api';
import { FeishuServiceError, FeishuServiceErrorCodes } from './errors';
import { assertFeishuBusinessPath } from './request-boundary';
import { type FeishuIdentity, type FeishuRequestedIdentity, selectFeishuIdentity } from './auth';

type OpenApiModule = typeof import('@wener/client/feishu/openapi');
type FeishuApiSummary = import('@wener/client/feishu/openapi').FeishuApiSummary;
type FeishuApiDefinition = import('@wener/client/feishu/openapi').FeishuApiDefinition;

let catalog: Promise<OpenApiModule> | undefined;
/**
 * The generated catalog (index + per-service zod chunks) is loaded only when a generic API
 * operation runs, so registering the provider or using curated operations never evaluates it.
 */
export function loadFeishuApiCatalog(): Promise<OpenApiModule> {
	catalog ||= import('@wener/client/feishu/openapi').catch((error: unknown) => {
		catalog = undefined;
		throw error;
	});
	return catalog;
}

const invalid = (message: string) => new FeishuServiceError(FeishuServiceErrorCodes.InvalidInput, message);

interface CatalogIdentity {
	requested?: FeishuRequestedIdentity;
	userAuth?: boolean;
	tenantAuth?: boolean;
	domain?: FeishuDomain;
}

export function feishuApiUnavailableReason(
	summary: Pick<FeishuApiSummary, 'accessTokens' | 'multipart'>,
	auth: CatalogIdentity = {},
	discovery = false,
): string | undefined {
	const identity = selectFeishuIdentity(auth.requested ?? 'auto', summary.accessTokens);
	if (!identity) return 'This API does not support the requested Feishu identity';
	if (identity === 'user' && !auth.userAuth) return 'Requires a user access token from an authorized Feishu host';
	if (identity === 'tenant' && auth.tenantAuth === false) return 'Requires Feishu tenant app credentials';
	if (summary.multipart) return 'Multipart upload; use the curated upload operations';
	if (identity === 'user' && discovery) return 'Feishu user grant is unverified; check local auth status';
	return undefined;
}

function describeSummary(summary: FeishuApiSummary, auth: CatalogIdentity) {
	const reason = feishuApiUnavailableReason(summary, auth, true);
	const requestedIdentity = auth.requested ?? 'auto';
	return {
		...summary,
		accessTokens: [...summary.accessTokens],
		scopes: [...summary.scopes],
		scopeHint: [...summary.scopes],
		scopeStatus: 'unverified' as const,
		requestedIdentity,
		resolvedIdentity: selectFeishuIdentity(requestedIdentity, summary.accessTokens),
		available: reason === undefined,
		...(reason ? { unavailableReason: reason } : {}),
	};
}

export async function listFeishuApi(
	input: {
		service?: string;
		risk?: string;
		query?: string;
		includeUnavailable?: boolean;
	},
	auth: CatalogIdentity = {},
): Promise<z.output<typeof FeishuListApiOutputSchema>> {
	const { FeishuApiIndex } = await loadFeishuApiCatalog();
	const text = input.query?.toLowerCase();
	const items = FeishuApiIndex.filter((api) => input.service === undefined || api.service === input.service)
		.filter((api) => input.risk === undefined || api.risk === input.risk)
		.filter(
			(api) =>
				text === undefined || [api.id, api.path, api.summary].some((value) => value.toLowerCase().includes(text)),
		)
		.map((api) => describeSummary(api, auth))
		.filter((api) => input.includeUnavailable === true || api.available);
	return { items, total: items.length };
}

async function loadDefinition(id: string): Promise<FeishuApiDefinition> {
	const openapi = await loadFeishuApiCatalog();
	if (!openapi.getFeishuApiSummary(id)) throw invalid(`Unknown Feishu API: ${id}`);
	return openapi.loadFeishuApi(id);
}

export async function describeFeishuApi(
	id: string,
	auth: CatalogIdentity = {},
): Promise<z.output<typeof FeishuDescribeApiOutputSchema>> {
	const definition = await loadDefinition(id);
	const { pathParams, query, body, response, ...summary } = definition;
	const json = (schema: z.ZodType | undefined) =>
		schema ? (toJsonSchema(schema) as Record<string, unknown>) : undefined;
	// Request parts describe what callers may send (coerced strings included), so they use zod's input view.
	const input = (schema: z.ZodType | undefined) =>
		schema ? (z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>) : undefined;
	const schemas = Object.fromEntries(
		Object.entries({
			pathParams: input(pathParams),
			query: input(query),
			body: input(body),
			response: json(response),
		}).filter(([, value]) => value !== undefined),
	);
	return { ...describeSummary(summary, auth), schemas };
}

/** The object shape of a schema, through optional, nullable and default wrappers. */
function shapeOf(schema: z.ZodType | undefined): Record<string, z.ZodType> | undefined {
	let current: unknown = schema;
	for (let depth = 0; depth < 8 && current; depth++) {
		if (current instanceof z.ZodObject) return current.shape as Record<string, z.ZodType>;
		const inner = (current as { def?: { innerType?: unknown } }).def?.innerType;
		if (!inner) return undefined;
		current = inner;
	}
	return undefined;
}

/**
 * The path of an issue up to the last segment the catalog declares (array indices included); a caller-chosen
 * key (a record key, for example) ends it, so it is never echoed.
 */
function declaredPath(schema: z.ZodType | undefined, path: readonly PropertyKey[]): string {
	const kept: string[] = [];
	let current: z.ZodType | undefined = schema;
	for (const segment of path) {
		if (typeof segment === 'number') {
			kept.push(String(segment));
			current =
				(shapeOf(current) ? undefined : (current as { def?: { element?: z.ZodType } })?.def?.element) ?? current;
			continue;
		}
		const shape = shapeOf(current);
		if (typeof segment !== 'string' || !shape || !Object.hasOwn(shape, segment)) {
			kept.push('<field>');
			break;
		}
		kept.push(segment);
		current = shape[segment];
	}
	return kept.join('.') || '(root)';
}

/**
 * Issues described with catalog-declared names only: unknown keys are counted, never named, and no value is
 * echoed (zod's messages for the other issues name types, bounds and declared options, not the input).
 */
function issues(schema: z.ZodType, error: z.ZodError): string {
	return error.issues
		.slice(0, 5)
		.map((issue) => {
			const at = declaredPath(schema, issue.path);
			if (issue.code === 'unrecognized_keys') {
				const count = `${issue.keys.length} unknown field${issue.keys.length === 1 ? '' : 's'}`;
				return at === '(root)' ? count : `${at}: ${count}`;
			}
			return `${at}: ${issue.message}`;
		})
		.join('; ');
}

function validate(schema: z.ZodType | undefined, value: unknown, label: string, id: string): unknown {
	const empty = value === undefined || (typeof value === 'object' && value !== null && Object.keys(value).length === 0);
	if (!schema) {
		if (!empty) throw invalid(`Feishu API ${id} does not accept ${label}`);
		return undefined;
	}
	const parsed = schema.safeParse(value ?? {});
	if (!parsed.success) throw invalid(`Invalid ${label} for Feishu API ${id}: ${issues(schema, parsed.error)}`);
	return parsed.data;
}

export type FeishuApiCallMode = 'read' | 'write';

export interface PreparedFeishuApiCall {
	definition: FeishuApiDefinition;
	identity: FeishuIdentity;
	request: { method: string; path: string; query: Record<string, string | string[]>; body?: unknown };
	/** Top-level body fields the catalog schema does not declare; they are sent as given (the schemas are loose). */
	undeclaredBodyFields: number;
}

/**
 * How many top-level fields of `body` the catalog body schema does not declare. Generated body schemas are loose
 * objects, so such fields pass validation and reach Feishu; the count lets a preview or a warning say so without
 * naming them.
 */
export function feishuUndeclaredBodyFields(definition: Pick<FeishuApiDefinition, 'body'>, body: unknown): number {
	if (!(definition.body instanceof z.ZodObject) || body === null || typeof body !== 'object' || Array.isArray(body))
		return 0;
	const shape = definition.body.shape as Record<string, unknown>;
	return Object.keys(body).filter((key) => !Object.hasOwn(shape, key)).length;
}

/**
 * Gate and validate a generic call without credentials or HTTP. The read tool accepts only
 * `read` APIs; the write tool only non-read APIs, with `high-risk-write` also requiring
 * `confirmHighRisk`. Path, query and body are validated with the catalog schemas.
 */
export async function prepareFeishuApiCall(
	mode: FeishuApiCallMode,
	input: {
		id: string;
		path?: Record<string, unknown>;
		query?: Record<string, unknown>;
		body?: unknown;
		confirmHighRisk?: boolean;
	},
	auth: CatalogIdentity = {},
): Promise<PreparedFeishuApiCall> {
	const openapi = await loadFeishuApiCatalog();
	const summary = openapi.getFeishuApiSummary(input.id);
	if (!summary) throw invalid(`Unknown Feishu API: ${input.id}`);
	if (mode === 'read' && summary.risk !== 'read') {
		throw invalid(`Feishu API ${input.id} is ${summary.risk}; use callWriteApi`);
	}
	if (mode === 'write') {
		if (summary.risk === 'read') throw invalid(`Feishu API ${input.id} is read; use callReadApi`);
		if (summary.risk === 'high-risk-write' && input.confirmHighRisk !== true) {
			throw invalid(`Feishu API ${input.id} is high-risk-write and requires confirmHighRisk`);
		}
	}
	const identity = selectFeishuIdentity(auth.requested ?? 'auto', summary.accessTokens);
	const reason = feishuApiUnavailableReason(summary, auth);
	if (reason) throw invalid(`Feishu API ${input.id} is unavailable: ${reason}`);
	if (!identity) throw invalid('Feishu API does not support the requested identity');
	const definition = await openapi.loadFeishuApi(input.id);
	const path = validate(definition.pathParams, input.path, 'path parameters', input.id) as
		| Record<string, unknown>
		| undefined;
	const query = validate(definition.query, input.query, 'query', input.id) as Record<string, unknown> | undefined;
	const body = definition.body
		? validate(definition.body, input.body, 'body', input.id)
		: validate(undefined, input.body, 'body', input.id);
	let request: PreparedFeishuApiCall['request'];
	try {
		request = openapi.buildFeishuApiRequest(definition, { path, query, body });
	} catch (error) {
		throw invalid(error instanceof Error ? error.message : 'Invalid Feishu API request');
	}
	assertFeishuBusinessPath(request.path, auth.domain);
	return { definition, request, identity, undeclaredBodyFields: feishuUndeclaredBodyFields(definition, input.body) };
}

/** Preview only catalog-defined metadata; even values under ordinary field names may be secrets. */
export function previewFeishuApiRequest({
	definition,
	request,
}: PreparedFeishuApiCall): PreparedFeishuApiCall['request'] {
	const shape = definition.query instanceof z.ZodObject ? definition.query.shape : {};
	const query = Object.fromEntries(
		Object.keys(request.query)
			.filter((key) => Object.hasOwn(shape, key))
			.map((key) => [key, '<redacted>']),
	);
	return {
		method: request.method,
		path: definition.path,
		query,
		...(request.body === undefined ? {} : { body: '<redacted>' }),
	};
}

/** Execute a prepared call and return the payload `data`; a response schema mismatch only warns. */
export async function executeFeishuApiCall(
	client: FeishuOpenApiClient,
	prepared: PreparedFeishuApiCall,
	call: FeishuCallOptions,
): Promise<{ id: string; data?: unknown; schemaWarning?: string }> {
	const { definition, request } = prepared;
	const result = await client.request(
		{ method: request.method, path: request.path, query: request.query, body: request.body },
		{
			...call,
			retryOnInvalidToken: definition.risk === 'read',
		},
	);
	const isEnvelope = result !== null && typeof result === 'object' && !Array.isArray(result) && 'code' in result;
	const data = isEnvelope ? (result as { data?: unknown }).data : result;
	if (!isEnvelope || !definition.response || data === undefined) return { id: definition.id, data };
	const parsed = definition.response.safeParse(data);
	return parsed.success
		? { id: definition.id, data }
		: {
				id: definition.id,
				data,
				schemaWarning: `Response does not match the catalog schema: ${issues(definition.response, parsed.error)}`,
			};
}
