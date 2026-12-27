import { z } from 'zod';

const jsonTypes = ['object', 'array', 'string', 'number', 'boolean', 'null'];
const raw = z.unknown().optional().meta({ type: jsonTypes });
const record = z.record(z.string(), z.unknown());
const count = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const nonnegative = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const format = z.enum(['markdown', 'text', 'html']);
const options = {
	text: z.boolean().optional(),
	summary: z.boolean().optional(),
	highlights: z.boolean().optional(),
	live: z.boolean().optional(),
	maxCharacters: count.optional(),
	format: format.optional(),
	includeImages: z.boolean().optional(),
	includeLinks: z.boolean().optional(),
};

export const WebContentOptionsSchema = z.strictObject(options);
export const WebFieldDiagnosticSchema = z.object({
	field: z.string(),
	code: z.enum(['unsupported-preference', 'invalid-result', 'unsupported-constraint', 'invalid-request']),
	reason: z.string(),
});
export type WebFieldDiagnostic = z.infer<typeof WebFieldDiagnosticSchema>;

export const WebHttpUrlSchema = z
	.string()
	.refine((value) => {
		try {
			const url = new URL(value);
			return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
		} catch {
			return false;
		}
	})
	.meta({ format: 'uri' });

// Preserve readonly array inputs and Date for direct SDK callers.
const urls: z.ZodType<string[], readonly string[]> = z.array(z.string().url());
const domains: z.ZodType<string[], readonly string[]> = z.array(z.string().min(1));
const date = z.union([z.string(), z.date()]).meta({ type: 'string' });
export const WebSearchRequestSchema = z.strictObject({
	query: z.string().regex(/\S/),
	urls: urls.optional(),
	limit: count.optional(),
	offset: nonnegative.optional(),
	includeDomains: domains.optional(),
	excludeDomains: domains.optional(),
	range: z.string().optional(),
	from: date.optional(),
	to: date.optional(),
	searchType: z.string().min(1).optional(),
	category: z.string().min(1).optional(),
	cursor: z.string().optional(),
	content: WebContentOptionsSchema.optional(),
	raw: z.boolean().optional(),
	originalQuery: z.string().min(1).optional(),
	language: z.string().min(1).optional(),
	region: z.string().min(1).optional(),
	locationHint: z.string().min(1).optional(),
	searchIntent: z.boolean().optional(),
	safeSearch: z.enum(['off', 'moderate', 'strict']).optional(),
	providerOptions: z
		.strictObject({
			'bigmodel-web-search': z
				.strictObject({ searchEngine: z.enum(['search_std', 'search_pro', 'search_pro_sogou', 'search_pro_quark']) })
				.optional(),
		})
		.optional(),
});

export const WebSearchResultItemSchema = z.looseObject({
	url: z.string(),
	title: z.string().optional(),
	text: z.string().optional(),
	summary: z.string().optional(),
	snippet: z.string().optional(),
	highlights: z.array(z.string()).optional(),
	publishedAt: z.string().optional(),
	siteName: z.string().optional(),
	siteIcon: z.string().optional(),
	author: z.string().optional(),
	score: z.number().optional(),
	scoreKind: z.string().optional(),
	metadata: record.optional(),
});

export const WebSearchResponseSchema = z.looseObject({
	items: z.array(WebSearchResultItemSchema),
	nextCursor: z.string().optional(),
	metadata: record.optional(),
	requestId: z.string().optional(),
	usage: record.optional(),
	total: nonnegative.optional(),
	diagnostics: z.array(WebFieldDiagnosticSchema).optional(),
	raw,
});

export const WebFetchRequestSchema = z.strictObject({
	url: WebHttpUrlSchema,
	...options,
	main: z.boolean().optional(),
	metadata: z.boolean().optional(),
	raw: z.boolean().optional(),
	retainImages: z.boolean().optional(),
	maxAgeSeconds: nonnegative.optional(),
});

const resource = z.object({ url: z.string(), title: z.string().optional() });
const FetchResponseObject = z.object({
	url: z.string(),
	content: z.string(),
	contentType: z.string().optional(),
	title: z.string().optional(),
	summary: z.string().optional(),
	highlights: z.array(z.string()).optional(),
	description: z.string().optional(),
	publishedDate: z.string().optional(),
	author: z.string().optional(),
	metadata: record.optional(),
	finalUrl: z.string().optional(),
	canonicalUrl: z.string().optional(),
	format: format.optional(),
	language: z.string().optional(),
	links: z.array(resource).optional(),
	images: z.array(resource).optional(),
	requestId: z.string().optional(),
	usage: record.optional(),
	diagnostics: z.array(WebFieldDiagnosticSchema).optional(),
	raw,
});

// The runtime preserves supplier extensions. Keep the old structural output shape:
// a named interface with the required fields need not declare an index signature.
export const WebFetchResponseSchema = FetchResponseObject.loose() as unknown as typeof FetchResponseObject;

export type WebContentOptions = z.input<typeof WebContentOptionsSchema>;
export type WebSearchRequest = z.input<typeof WebSearchRequestSchema>;
export type WebSearchResultItem = z.infer<typeof WebSearchResultItemSchema>;
export type WebSearchResponse = z.infer<typeof WebSearchResponseSchema>;
export type WebFetchRequest = z.input<typeof WebFetchRequestSchema>;
export type WebFetchResponse = z.infer<typeof WebFetchResponseSchema>;
