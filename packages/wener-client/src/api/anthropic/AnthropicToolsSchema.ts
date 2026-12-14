import { z } from 'zod';

// Stable Messages tool declarations from @anthropic-ai/sdk 1.20.0.
const Integer = z.number().multipleOf(1);

export const AnthropicCacheControlSchema = z.looseObject({
	type: z.literal('ephemeral'),
	ttl: z.enum(['5m', '1h']).optional(),
});

export const AnthropicToolInputSchema = z.looseObject({
	type: z.literal('object'),
	properties: z.unknown().optional(),
	required: z.array(z.string()).nullish(),
});

const ToolOptions = {
	allowed_callers: z.array(z.string()).optional().describe('Callers permitted to use the tool'),
	cache_control: AnthropicCacheControlSchema.nullish(),
	defer_loading: z.boolean().optional(),
	strict: z.boolean().optional(),
};
// Input examples are opaque JSON maps, so no map key is copied or dropped.
const ToolInputExample = z
	.unknown()
	.refine((value): value is Record<string, unknown> => {
		if (typeof value !== 'object' || value === null) return false;
		const prototype = Object.getPrototypeOf(value);
		return prototype === Object.prototype || prototype === null;
	}, 'Expected a tool input example object')
	.meta({ type: 'object', additionalProperties: true });
const ClientToolOptions = {
	...ToolOptions,
	input_examples: z.array(ToolInputExample).optional(),
};

/** A custom tool whose calls are returned to the client. */
export const AnthropicCustomToolSchema = z.looseObject({
	...ClientToolOptions,
	type: z.literal('custom').nullish(),
	name: z.string().describe('Tool name'),
	description: z.string().optional(),
	input_schema: AnthropicToolInputSchema.describe('Tool input JSON Schema'),
	eager_input_streaming: z.boolean().nullish(),
});

export const AnthropicBashToolSchema = z.looseObject({
	...ClientToolOptions,
	type: z.literal('bash_20250124'),
	name: z.literal('bash'),
});

export const AnthropicTextEditorToolSchema = z.discriminatedUnion('type', [
	z.looseObject({
		...ClientToolOptions,
		type: z.literal('text_editor_20250124'),
		name: z.literal('str_replace_editor'),
	}),
	z.looseObject({
		...ClientToolOptions,
		type: z.literal('text_editor_20250429'),
		name: z.literal('str_replace_based_edit_tool'),
	}),
	z.looseObject({
		...ClientToolOptions,
		type: z.literal('text_editor_20250728'),
		name: z.literal('str_replace_based_edit_tool'),
		max_characters: Integer.nullish(),
	}),
]);

export const AnthropicMemoryToolSchema = z.looseObject({
	...ClientToolOptions,
	type: z.literal('memory_20250818'),
	name: z.literal('memory'),
});

export const AnthropicClientToolsetSchema = z.looseObject({
	type: z.enum(['browser_toolset_20260801', 'computer_toolset_20260801']),
	cache_control: AnthropicCacheControlSchema.nullish(),
	configs: z.looseObject({}).nullish(),
});

export const AnthropicWaitToolSchema = z.looseObject({
	type: z.literal('wait_20261101'),
	name: z.literal('wait'),
	cache_control: AnthropicCacheControlSchema.nullish(),
	max_wait_seconds: z.number().optional().describe('Maximum wait in seconds'),
});

export const AnthropicClientToolSchema = z.union([
	AnthropicCustomToolSchema,
	AnthropicBashToolSchema,
	AnthropicTextEditorToolSchema,
	AnthropicMemoryToolSchema,
	AnthropicClientToolsetSchema,
	AnthropicWaitToolSchema,
]);

const WebToolOptions = {
	...ToolOptions,
	allowed_domains: z.array(z.string()).nullish(),
	blocked_domains: z.array(z.string()).nullish(),
	max_uses: Integer.nullish(),
};
const WebSearchOptions = {
	...WebToolOptions,
	name: z.literal('web_search'),
	user_location: z
		.looseObject({
			type: z.literal('approximate'),
			city: z.string().nullish(),
			country: z.string().nullish(),
			region: z.string().nullish(),
			timezone: z.string().nullish(),
		})
		.nullish(),
};
const ResponseInclusion = z.enum(['full', 'excluded']).optional();

export const AnthropicWebSearchToolSchema = z.discriminatedUnion('type', [
	z.looseObject({ ...WebSearchOptions, type: z.enum(['web_search_20250305', 'web_search_20260209']) }),
	z.looseObject({ ...WebSearchOptions, type: z.literal('web_search_20260318'), response_inclusion: ResponseInclusion }),
]);

const webFetchAnySource = z.looseObject({ type: z.enum(['all', 'none']) });
const webFetchResultSource = z.discriminatedUnion('type', [
	webFetchAnySource,
	z.looseObject({
		type: z.enum(['only', 'except']),
		tools: z.array(z.looseObject({ type: z.literal('tool_reference'), name: z.string() })),
	}),
]);
const webFetchURLSources = z.looseObject({
	client_tool_results: webFetchResultSource.optional(),
	server_tool_results: webFetchResultSource.optional(),
	user_input: webFetchAnySource.optional(),
});
const WebFetchOptions = {
	...WebToolOptions,
	name: z.literal('web_fetch'),
	max_content_tokens: Integer.nullish(),
	citations: z.looseObject({ enabled: z.boolean().optional() }).nullish(),
	url_sources: webFetchURLSources.nullish(),
};

export const AnthropicWebFetchToolSchema = z.discriminatedUnion('type', [
	z.looseObject({ ...WebFetchOptions, type: z.enum(['web_fetch_20250910', 'web_fetch_20260209']) }),
	z.looseObject({ ...WebFetchOptions, type: z.literal('web_fetch_20260309'), use_cache: z.boolean().optional() }),
	z.looseObject({
		...WebFetchOptions,
		type: z.literal('web_fetch_20260318'),
		use_cache: z.boolean().optional(),
		response_inclusion: ResponseInclusion,
	}),
]);

export const AnthropicCodeExecutionToolSchema = z.looseObject({
	...ToolOptions,
	type: z.enum([
		'code_execution_20250522',
		'code_execution_20250825',
		'code_execution_20260120',
		'code_execution_20260521',
	]),
	name: z.literal('code_execution'),
});

export const AnthropicToolSearchSchema = z.discriminatedUnion('type', [
	z.looseObject({
		...ToolOptions,
		type: z.enum(['tool_search_tool_bm25_20251119', 'tool_search_tool_bm25']),
		name: z.literal('tool_search_tool_bm25'),
	}),
	z.looseObject({
		...ToolOptions,
		type: z.enum(['tool_search_tool_regex_20251119', 'tool_search_tool_regex']),
		name: z.literal('tool_search_tool_regex'),
	}),
]);

const AnthropicKnownServerToolSchema = z.union([
	AnthropicWebSearchToolSchema,
	AnthropicWebFetchToolSchema,
	AnthropicCodeExecutionToolSchema,
	AnthropicToolSearchSchema,
]);
const knownServerToolTypes = new Set<string>(
	AnthropicKnownServerToolSchema.options.flatMap((tool) => {
		const variants = 'options' in tool ? tool.options : [tool];
		return variants.flatMap(({ shape: { type } }) =>
			type instanceof z.ZodEnum ? [...type.options] : [...type.values],
		);
	}),
);

export const AnthropicServerToolSchema = z.union([
	AnthropicKnownServerToolSchema,
	// Keep names typed for new versions of known server tool families.
	z.looseObject({
		type: z
			.string()
			.regex(/^(?:web_search|web_fetch|code_execution|tool_search_tool_(?:bm25|regex))_\d{8}$/)
			.refine((type) => !knownServerToolTypes.has(type)),
		name: z.string(),
	}),
]);

export const AnthropicKnownToolSchema = z.union([AnthropicClientToolSchema, AnthropicKnownServerToolSchema]);

/** Wire entry point also forwards tool types newer than the typed catalog. */
export const AnthropicToolSchema = z.union([
	AnthropicClientToolSchema,
	AnthropicServerToolSchema,
	z.looseObject({ type: z.string() }),
]);

const ParallelToolChoice = { disable_parallel_tool_use: z.boolean().optional() };
export const AnthropicKnownToolChoiceSchema = z.discriminatedUnion('type', [
	z.looseObject({ type: z.enum(['auto', 'any']), ...ParallelToolChoice }),
	z.looseObject({ type: z.literal('none') }),
	z.looseObject({ type: z.literal('tool'), name: z.string(), ...ParallelToolChoice }),
]);

export const AnthropicToolChoiceSchema = z.union([AnthropicKnownToolChoiceSchema, z.looseObject({ type: z.string() })]);

export const AnthropicServerToolUsageSchema = z.looseObject({
	web_search_requests: Integer.describe('Web search request count'),
	web_fetch_requests: Integer.describe('Web fetch request count'),
});

export type AnthropicCacheControl = z.infer<typeof AnthropicCacheControlSchema>;
export type AnthropicToolInput = z.infer<typeof AnthropicToolInputSchema>;
export type AnthropicCustomTool = z.infer<typeof AnthropicCustomToolSchema>;
export type AnthropicBashTool = z.infer<typeof AnthropicBashToolSchema>;
export type AnthropicTextEditorTool = z.infer<typeof AnthropicTextEditorToolSchema>;
export type AnthropicMemoryTool = z.infer<typeof AnthropicMemoryToolSchema>;
export type AnthropicClientToolset = z.infer<typeof AnthropicClientToolsetSchema>;
export type AnthropicWaitTool = z.infer<typeof AnthropicWaitToolSchema>;
export type AnthropicClientTool = z.infer<typeof AnthropicClientToolSchema>;
export type AnthropicWebSearchTool = z.infer<typeof AnthropicWebSearchToolSchema>;
export type AnthropicWebFetchTool = z.infer<typeof AnthropicWebFetchToolSchema>;
export type AnthropicCodeExecutionTool = z.infer<typeof AnthropicCodeExecutionToolSchema>;
export type AnthropicToolSearch = z.infer<typeof AnthropicToolSearchSchema>;
export type AnthropicServerTool = z.infer<typeof AnthropicServerToolSchema>;
export type AnthropicKnownTool = z.infer<typeof AnthropicKnownToolSchema>;
export type AnthropicTool = z.infer<typeof AnthropicToolSchema>;
export type AnthropicKnownToolChoice = z.infer<typeof AnthropicKnownToolChoiceSchema>;
export type AnthropicToolChoice = z.infer<typeof AnthropicToolChoiceSchema>;
export type AnthropicServerToolUsage = z.infer<typeof AnthropicServerToolUsageSchema>;
