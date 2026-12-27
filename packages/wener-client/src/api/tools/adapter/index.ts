import { z } from 'zod';
import {
	BigModelReaderRequestSchema,
	BigModelReaderResponseSchema,
	BigModelWebSearchRequestSchema,
	BigModelWebSearchResponseSchema,
} from '../../bigmodel';
import {
	DeepSeekWebFetchRequestSchema,
	DeepSeekWebFetchResponseSchema,
	DeepSeekWebSearchRequestSchema,
	DeepSeekWebSearchResponseSchema,
} from '../../deepseek';
import {
	type WebContentOptions,
	type WebFetchRequest,
	WebFetchRequestSchema,
	type WebFetchResponse,
	type WebFieldDiagnostic,
	WebHttpUrlSchema,
	type WebSearchRequest,
	WebSearchRequestSchema,
	type WebSearchResponse,
	type WebSearchResultItem,
} from '../schema';

/** A local representation error; diagnostics contain field names, never the input values. */
export class WebRequestError extends TypeError {
	constructor(readonly diagnostic: WebFieldDiagnostic) {
		super(`${diagnostic.field}: ${diagnostic.reason}`);
		this.name = 'WebRequestError';
	}
}

function unsupported(field: string, reason: string): never {
	throw new WebRequestError({ field, code: 'unsupported-constraint', reason });
}

function input<T>(schema: z.ZodType<T>, value: unknown): T {
	const parsed = schema.safeParse(value);
	if (parsed.success) return parsed.data;
	throw new WebRequestError({
		field: parsed.error.issues[0]?.path.join('.') || 'request',
		code: 'invalid-request',
		reason: 'Invalid web request field',
	});
}

export function snapshotWebSearchRequest(value: unknown): WebSearchRequest {
	return input(WebSearchRequestSchema, value);
}

export function snapshotWebFetchRequest(value: unknown): WebFetchRequest {
	return input(WebFetchRequestSchema, value);
}

// Do not repair malformed raw vendor URLs. The general legacy fetch schema has
// deliberately not adopted this stricter policy.
const rawHttpUrl = /^https?:\/\/([^/?#\\\s]+)(?:[/?#]|$)/i;
function isWireHttpUrl(value: string): boolean {
	const authority = rawHttpUrl.exec(value)?.[1];
	return Boolean(
		authority && !authority.includes('@') && !/[\\\s]/u.test(value) && WebHttpUrlSchema.safeParse(value).success,
	);
}

function omitUndefined<T extends object>(value: T): Partial<T> {
	return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Partial<T>;
}

const docsContent = [
	'text',
	'summary',
	'highlights',
	'live',
	'maxCharacters',
	'format',
	'includeImages',
	'includeLinks',
] as const;

function preferences(
	options: WebContentOptions | undefined,
	supported: readonly (keyof WebContentOptions)[],
	prefix = '',
): WebFieldDiagnostic[] {
	if (!options) return [];
	return docsContent
		.filter((field) => options[field] !== undefined && !supported.includes(field))
		.map((field) => ({
			field: `${prefix}${field}`,
			code: 'unsupported-preference',
			reason: 'The web API cannot control this preference',
		}));
}

function constraints(request: WebSearchRequest, supported: readonly (keyof WebSearchRequest)[]): void {
	if (request.offset !== undefined && request.offset !== 0)
		unsupported('offset', 'The web API does not support skipping results');
	const fields = [
		'urls',
		'cursor',
		'includeDomains',
		'excludeDomains',
		'range',
		'from',
		'to',
		'searchType',
		'category',
		'language',
		'region',
		'locationHint',
		'searchIntent',
		'safeSearch',
	] as const;
	for (const field of fields) {
		const value = request[field];
		if (value !== undefined && !(Array.isArray(value) && value.length === 0) && !supported.includes(field)) {
			unsupported(field, 'The web API cannot enforce this constraint');
		}
	}
}

function validateCount(request: WebSearchRequest, engine?: string): void {
	if (request.limit === undefined) return;
	if (request.limit > 50 || (engine === 'search_pro_sogou' && request.limit % 10 !== 0)) {
		unsupported('limit', 'The result limit is not supported by the selected web API or engine');
	}
}

function resultDiagnostics(items: WebSearchResultItem[], expected: number, diagnostics: readonly WebFieldDiagnostic[]) {
	if (items.length === expected) return diagnostics;
	const omitted: WebFieldDiagnostic = {
		field: 'items',
		code: 'invalid-result',
		reason: 'Some results did not contain a usable HTTP(S) URL',
	};
	return [...diagnostics, omitted];
}

function withDiagnostics(diagnostics: readonly WebFieldDiagnostic[]) {
	return diagnostics.length ? { diagnostics: [...diagnostics] } : {};
}

const ip = z.union([z.ipv4(), z.ipv6()]);

export function encodeDeepSeekWebSearch(value: WebSearchRequest) {
	const request = snapshotWebSearchRequest(value);
	constraints(request, ['locationHint']);
	validateCount(request);
	if (request.providerOptions?.['bigmodel-web-search']) {
		unsupported('providerOptions', 'These options are only valid for BigModel Web Search');
	}
	if (request.locationHint !== undefined && !ip.safeParse(request.locationHint).success) {
		unsupported('locationHint', 'DeepSeek accepts an explicit IP address, not a geographic name');
	}
	if ([...request.query].length > 10_000) unsupported('query', 'DeepSeek accepts at most 10000 characters');
	if (request.originalQuery !== undefined && [...request.originalQuery].length > 10_000) {
		unsupported('originalQuery', 'DeepSeek accepts at most 10000 characters');
	}
	return {
		body: input(
			DeepSeekWebSearchRequestSchema,
			omitUndefined({
				query: request.query,
				count: request.limit,
				ori_question: request.originalQuery,
				localization: request.locationHint,
				need_content: request.content?.text,
			}),
		),
		diagnostics: preferences(request.content, ['text'], 'content.'),
	};
}

export function decodeDeepSeekWebSearch(
	request: WebSearchRequest,
	wire: unknown,
	diagnostics: readonly WebFieldDiagnostic[] = [],
): WebSearchResponse {
	const result = DeepSeekWebSearchResponseSchema.parse(wire);
	const items = result.results
		.filter(({ url }) => isWireHttpUrl(url))
		.map((item) => ({
			url: item.url,
			...omitUndefined({
				title: item.title,
				text: item.content,
				snippet: item.snippet,
				summary: item.summary,
				publishedAt: item.date ?? undefined,
				siteName: item.site_name ?? undefined,
				siteIcon: item.site_icon ?? undefined,
				score: item.rerank_score,
				scoreKind: 'rerank',
				metadata: { authority: item.authority },
			}),
		}));
	return {
		items,
		...withDiagnostics(resultDiagnostics(items, result.results.length, diagnostics)),
		...(request.raw ? { raw: wire } : {}),
	};
}

const ranges = { d: 'oneDay', w: 'oneWeek', m: 'oneMonth', y: 'oneYear' } as const;

export function encodeBigModelWebSearch(value: WebSearchRequest) {
	const request = snapshotWebSearchRequest(value);
	constraints(request, ['range', 'includeDomains', 'searchIntent']);
	const engine = request.providerOptions?.['bigmodel-web-search']?.searchEngine ?? 'search_std';
	validateCount(request, engine);
	if (request.query.length > 70) unsupported('query', 'BigModel accepts at most 70 characters');
	const domains = request.includeDomains ?? [];
	if (domains.length > 1 || (domains.length && !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(domains[0]))) {
		unsupported('includeDomains', 'BigModel accepts one literal whitelist domain');
	}
	if (domains.length && engine === 'search_pro_quark')
		unsupported('includeDomains', 'The selected engine does not support a domain filter');
	const range = request.range === undefined ? undefined : ranges[request.range as keyof typeof ranges];
	if (request.range !== undefined && !Object.hasOwn(ranges, request.range))
		unsupported('range', 'BigModel accepts d, w, m or y');
	if (
		request.limit !== undefined &&
		(engine === 'search_pro_quark' || (engine === 'search_pro_sogou' && domains.length && range))
	) {
		unsupported('limit', 'The selected engine and filters do not honor an explicit result limit');
	}
	const diagnostics = preferences(request.content, [], 'content.');
	if (request.originalQuery !== undefined)
		diagnostics.push({
			field: 'originalQuery',
			code: 'unsupported-preference',
			reason: 'BigModel accepts only the search query',
		});
	return {
		body: input(
			BigModelWebSearchRequestSchema,
			omitUndefined({
				search_query: request.query,
				search_engine: engine,
				search_intent: request.searchIntent ?? false,
				count: request.limit,
				search_domain_filter: domains[0],
				search_recency_filter: range,
			}),
		),
		diagnostics,
	};
}

export function decodeBigModelWebSearch(
	request: WebSearchRequest,
	wire: unknown,
	diagnostics: readonly WebFieldDiagnostic[] = [],
): WebSearchResponse {
	const result = BigModelWebSearchResponseSchema.parse(wire);
	if (!result.search_result && !result.search_intent) throw new Error('Missing BigModel search result');
	const items: WebSearchResultItem[] = [];
	for (const item of result.search_result ?? []) {
		if (!item.link || !isWireHttpUrl(item.link)) continue;
		items.push({
			url: item.link,
			...omitUndefined({
				title: item.title,
				summary: item.content,
				siteName: item.media,
				siteIcon: item.icon,
				publishedAt: item.publish_date,
				metadata: item.refer !== undefined ? { refer: item.refer } : undefined,
			}),
		});
	}
	return {
		items,
		...omitUndefined({
			requestId: result.request_id,
			metadata: result.search_intent ? { searchIntent: result.search_intent } : undefined,
		}),
		...withDiagnostics(resultDiagnostics(items, result.search_result?.length ?? 0, diagnostics)),
		...(request.raw ? { raw: wire } : {}),
	};
}

function checkMain(request: WebFetchRequest): void {
	if (!isWireHttpUrl(request.url)) unsupported('url', 'The web API requires a literal HTTP(S) URL without credentials');
	if (request.main !== undefined)
		unsupported('main', 'The web API cannot select main content or guarantee the whole page');
}

export function encodeDeepSeekWebFetch(value: WebFetchRequest) {
	const request = snapshotWebFetchRequest(value);
	checkMain(request);
	if (request.maxAgeSeconds !== undefined) unsupported('maxAgeSeconds', 'DeepSeek Fetch cannot enforce cache age');
	if (request.format !== undefined && request.format !== 'markdown')
		unsupported('format', 'DeepSeek Fetch returns Markdown');
	if (request.retainImages !== undefined) unsupported('retainImages', 'DeepSeek Fetch cannot control image retention');
	const diagnostics = preferences(request, ['format']);
	if (request.metadata === true)
		diagnostics.push({
			field: 'metadata',
			code: 'unsupported-preference',
			reason: 'DeepSeek Fetch supplies title and content, not page metadata',
		});
	return {
		body: input(DeepSeekWebFetchRequestSchema, { url: request.url }),
		diagnostics,
	};
}

export function decodeDeepSeekWebFetch(
	request: WebFetchRequest,
	wire: unknown,
	diagnostics: readonly WebFieldDiagnostic[] = [],
): WebFetchResponse {
	const { title, content } = DeepSeekWebFetchResponseSchema.parse(wire);
	return {
		url: request.url,
		title,
		content,
		format: 'markdown',
		...withDiagnostics(diagnostics),
		...(request.raw ? { raw: wire } : {}),
	};
}

export function encodeBigModelWebFetch(value: WebFetchRequest) {
	const request = snapshotWebFetchRequest(value);
	checkMain(request);
	if (request.format === 'html') unsupported('format', 'BigModel Reader documents Markdown and text');
	if (request.maxAgeSeconds !== undefined && (request.maxAgeSeconds > 0 || request.live === false)) {
		unsupported('maxAgeSeconds', 'BigModel Reader can bypass caching but cannot enforce this cache policy');
	}
	return {
		body: input(
			BigModelReaderRequestSchema,
			omitUndefined({
				url: request.url,
				return_format: request.format,
				retain_images: request.retainImages,
				no_cache: request.maxAgeSeconds === 0 ? true : request.live,
			}),
		),
		diagnostics: preferences(request, ['live', 'format']),
	};
}

export function decodeBigModelWebFetch(
	request: WebFetchRequest,
	wire: unknown,
	diagnostics: readonly WebFieldDiagnostic[] = [],
): WebFetchResponse {
	const result = BigModelReaderResponseSchema.parse(wire);
	const page = result.reader_result;
	if (!page || page.content === undefined) throw new Error('Missing BigModel Reader page content');
	return {
		url: request.url,
		content: page.content,
		...omitUndefined({
			title: page.title,
			description: page.description,
			requestId: result.request_id,
			format: request.format,
		}),
		...(request.metadata && page.metadata ? { metadata: page.metadata } : {}),
		...withDiagnostics(diagnostics),
		...(request.raw ? { raw: wire } : {}),
	};
}
