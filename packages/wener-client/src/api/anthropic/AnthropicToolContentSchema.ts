import { z } from 'zod';
import { AnthropicCacheControlSchema } from './AnthropicToolsSchema';

// Stable Messages wire types from @anthropic-ai/sdk 1.20.0.
const cacheControl = AnthropicCacheControlSchema.nullish();
const serverCallerType = z.enum(['code_execution_20250825', 'code_execution_20260120']);
const knownCallerTypes = new Set<string>(['direct', ...serverCallerType.options]);
export const AnthropicToolCallerSchema = z.union([
	z.discriminatedUnion('type', [
		z.looseObject({ type: z.literal('direct') }),
		z.looseObject({ type: serverCallerType, tool_id: z.string() }),
	]),
	z.looseObject({
		type: z.string().refine((type) => !knownCallerTypes.has(type)),
		tool_id: z.string().optional(),
	}),
]);

export const AnthropicOutputToolUseContentBlockSchema = z.looseObject({
	type: z.literal('tool_use'),
	id: z.string(),
	name: z.string(),
	input: z.unknown(),
	caller: AnthropicToolCallerSchema,
	toolset_name: z.string().nullish(),
});
export const AnthropicToolUseContentBlockSchema = AnthropicOutputToolUseContentBlockSchema.extend({
	caller: AnthropicToolCallerSchema.optional(),
	cache_control: cacheControl,
});

export const AnthropicServerToolUseContentBlockSchema = z.looseObject({
	type: z.literal('server_tool_use'),
	id: z.string(),
	name: z.enum([
		'web_search',
		'web_fetch',
		'code_execution',
		'bash_code_execution',
		'text_editor_code_execution',
		'tool_search_tool_regex',
		'tool_search_tool_bm25',
	]),
	input: z.unknown(),
	caller: AnthropicToolCallerSchema,
});
export const AnthropicServerToolUseParamSchema = AnthropicServerToolUseContentBlockSchema.extend({
	caller: AnthropicToolCallerSchema.optional(),
	cache_control: cacheControl,
});

const textParam = z.looseObject({ type: z.literal('text'), text: z.string(), cache_control: cacheControl });
const toolReference = z.looseObject({ type: z.literal('tool_reference'), tool_name: z.string() });
const toolReferenceParam = toolReference.extend({ cache_control: cacheControl });
// Document source payloads, citations and browser state changes are preserved shallowly.
const documentBlock = z.looseObject({ type: z.literal('document'), source: z.looseObject({ type: z.string() }) });
const base64ImageSource = z.looseObject({ type: z.literal('base64'), media_type: z.string(), data: z.string() });
const knownImageSource = z.discriminatedUnion('type', [
	base64ImageSource,
	z.looseObject({ type: z.literal('url'), url: z.string() }),
	z.looseObject({ type: z.literal('file'), file_id: z.string() }),
]);
const knownImageSourceTypes = new Set<string>(knownImageSource.options.map(({ shape }) => shape.type.value));
const imageSource = z.union([
	knownImageSource,
	z.looseObject({ type: z.string().refine((type) => !knownImageSourceTypes.has(type)) }),
]);
const knownToolResultItem = z.discriminatedUnion('type', [
	textParam,
	z.looseObject({ type: z.literal('image'), source: imageSource, cache_control: cacheControl }),
	documentBlock.extend({ cache_control: cacheControl }),
	z.looseObject({
		type: z.literal('search_result'),
		source: z.string(),
		title: z.string(),
		content: z.array(textParam),
		cache_control: cacheControl,
	}),
	toolReferenceParam,
	z.looseObject({
		type: z.literal('browser_state'),
		tabs: z.array(
			z.looseObject({ tab_id: z.string(), title: z.string(), url: z.string(), active: z.boolean().optional() }),
		),
		cache_control: cacheControl,
	}),
]);
const knownToolResultItemTypes = new Set<string>(knownToolResultItem.options.map(({ shape }) => shape.type.value));
const toolResultItem = z.union([
	knownToolResultItem,
	z.looseObject({ type: z.string().refine((type) => !knownToolResultItemTypes.has(type)) }),
]);
export const AnthropicToolResultContentBlockSchema = z
	.looseObject({
		type: z.literal('tool_result'),
		tool_use_id: z.string(),
		content: z.union([z.string(), z.array(toolResultItem)]).optional(),
		is_error: z.boolean().optional(),
		status: z.enum(['running', 'completed', 'failed']).optional().describe('State of the tool call after this result'),
		toolset_name: z.string().nullish(),
		cache_control: cacheControl,
	})
	.refine((block) => block.status === undefined || block.is_error === undefined, 'status and is_error are exclusive');

function resultBlock<T extends string, C extends z.ZodType>(type: T, content: C) {
	return z.looseObject({ type: z.literal(type), tool_use_id: z.string(), content });
}

// Beta Messages MCP results from @anthropic-ai/sdk 1.23.0. These images use base64, not URL or file sources.
const mcpResultImage = z.looseObject({ type: z.literal('image'), source: base64ImageSource });
const textCitations = z.array(z.looseObject({ type: z.string() }));
const mcpResultText = z.looseObject({ type: z.literal('text'), text: z.string(), citations: textCitations.nullable() });
export const AnthropicBetaMcpToolResultBlockSchema = resultBlock(
	'mcp_tool_result',
	z.union([z.string(), z.array(z.discriminatedUnion('type', [mcpResultText, mcpResultImage]))]),
).extend({ is_error: z.boolean() });
export const AnthropicBetaMcpToolResultParamSchema = AnthropicBetaMcpToolResultBlockSchema.extend({
	content: z
		.union([
			z.string(),
			z.array(
				z.discriminatedUnion('type', [
					textParam.extend({ citations: textCitations.nullish() }),
					mcpResultImage.extend({
						transformations: z.looseObject({ oversized_image: z.string().optional() }).nullish(),
					}),
				]),
			),
		])
		.optional(),
	is_error: z.boolean().optional(),
	cache_control: cacheControl,
});

const commonErrors = ['invalid_tool_input', 'unavailable', 'too_many_requests'] as const;
const executionErrors = [...commonErrors, 'execution_time_exceeded'] as const;

const webSearchResult = z.looseObject({
	type: z.literal('web_search_result'),
	encrypted_content: z.string(),
	page_age: z.string().nullable(),
	title: z.string(),
	url: z.string(),
});
const webSearchError = z.looseObject({
	type: z.literal('web_search_tool_result_error'),
	error_code: z.enum([...commonErrors, 'max_uses_exceeded', 'query_too_long', 'request_too_large']),
});
export const AnthropicWebSearchToolResultBlockSchema = resultBlock(
	'web_search_tool_result',
	z.union([z.array(webSearchResult), webSearchError]),
).extend({ caller: AnthropicToolCallerSchema });

const webFetchResult = z.looseObject({
	type: z.literal('web_fetch_result'),
	content: documentBlock,
	retrieved_at: z.string().nullable(),
	url: z.string(),
});
const webFetchError = z.looseObject({
	type: z.literal('web_fetch_tool_result_error'),
	error_code: z.enum([
		...commonErrors,
		'url_too_long',
		'url_not_allowed',
		'url_not_in_prior_context',
		'url_not_accessible',
		'unsupported_content_type',
		'max_uses_exceeded',
		'content_too_large',
	]),
});
export const AnthropicWebFetchToolResultBlockSchema = resultBlock(
	'web_fetch_tool_result',
	z.discriminatedUnion('type', [webFetchResult, webFetchError]),
).extend({ caller: AnthropicToolCallerSchema });

const executionOutput = { file_id: z.string() };
const executionResult = {
	content: z.array(z.looseObject({ type: z.literal('code_execution_output'), ...executionOutput })),
	return_code: z.number(),
	stderr: z.string(),
};
export const AnthropicCodeExecutionToolResultBlockSchema = resultBlock(
	'code_execution_tool_result',
	z.discriminatedUnion('type', [
		z.looseObject({ type: z.literal('code_execution_result'), ...executionResult, stdout: z.string() }),
		z.looseObject({
			type: z.literal('encrypted_code_execution_result'),
			...executionResult,
			encrypted_stdout: z.string(),
		}),
		z.looseObject({ type: z.literal('code_execution_tool_result_error'), error_code: z.enum(executionErrors) }),
	]),
);
export const AnthropicBashCodeExecutionToolResultBlockSchema = resultBlock(
	'bash_code_execution_tool_result',
	z.discriminatedUnion('type', [
		z.looseObject({
			type: z.literal('bash_code_execution_result'),
			...executionResult,
			content: z.array(z.looseObject({ type: z.literal('bash_code_execution_output'), ...executionOutput })),
			stdout: z.string(),
		}),
		z.looseObject({
			type: z.literal('bash_code_execution_tool_result_error'),
			error_code: z.enum([...executionErrors, 'output_file_too_large']),
		}),
	]),
);
const textEditorCreate = z.looseObject({
	type: z.literal('text_editor_code_execution_create_result'),
	is_file_update: z.boolean(),
});
const textEditorView = z.looseObject({
	type: z.literal('text_editor_code_execution_view_result'),
	content: z.string(),
	file_type: z.enum(['text', 'image', 'pdf']),
	num_lines: z.number().nullable(),
	start_line: z.number().nullable(),
	total_lines: z.number().nullable(),
});
const textEditorReplace = z.looseObject({
	type: z.literal('text_editor_code_execution_str_replace_result'),
	lines: z.array(z.string()).nullable(),
	new_lines: z.number().nullable(),
	new_start: z.number().nullable(),
	old_lines: z.number().nullable(),
	old_start: z.number().nullable(),
});
const textEditorError = z.looseObject({
	type: z.literal('text_editor_code_execution_tool_result_error'),
	error_code: z.enum([...executionErrors, 'file_not_found']),
	error_message: z.string().nullable(),
});
export const AnthropicTextEditorCodeExecutionToolResultBlockSchema = resultBlock(
	'text_editor_code_execution_tool_result',
	z.discriminatedUnion('type', [textEditorCreate, textEditorView, textEditorReplace, textEditorError]),
);

const toolSearchResult = z.looseObject({
	type: z.literal('tool_search_tool_search_result'),
	tool_references: z.array(toolReference),
});
const toolSearchError = z.looseObject({
	type: z.literal('tool_search_tool_result_error'),
	error_code: z.enum(executionErrors),
	error_message: z.string().nullable(),
});
export const AnthropicToolSearchToolResultBlockSchema = resultBlock(
	'tool_search_tool_result',
	z.discriminatedUnion('type', [toolSearchResult, toolSearchError]),
);

export const AnthropicServerToolResultContentBlockSchema = z.discriminatedUnion('type', [
	AnthropicWebSearchToolResultBlockSchema,
	AnthropicWebFetchToolResultBlockSchema,
	AnthropicCodeExecutionToolResultBlockSchema,
	AnthropicBashCodeExecutionToolResultBlockSchema,
	AnthropicTextEditorCodeExecutionToolResultBlockSchema,
	AnthropicToolSearchToolResultBlockSchema,
]);

const webResultParam = { caller: AnthropicToolCallerSchema.optional(), cache_control: cacheControl };
export const AnthropicServerToolResultParamSchema = z.discriminatedUnion('type', [
	AnthropicWebSearchToolResultBlockSchema.extend({
		...webResultParam,
		content: z.union([z.array(webSearchResult.extend({ page_age: z.string().nullish() })), webSearchError]),
	}),
	AnthropicWebFetchToolResultBlockSchema.extend({
		...webResultParam,
		content: z.discriminatedUnion('type', [
			webFetchResult.extend({ retrieved_at: z.string().nullish() }),
			webFetchError,
		]),
	}),
	AnthropicCodeExecutionToolResultBlockSchema.extend({ cache_control: cacheControl }),
	AnthropicBashCodeExecutionToolResultBlockSchema.extend({ cache_control: cacheControl }),
	AnthropicTextEditorCodeExecutionToolResultBlockSchema.extend({
		cache_control: cacheControl,
		content: z.discriminatedUnion('type', [
			textEditorCreate,
			textEditorView.partial({ num_lines: true, start_line: true, total_lines: true }),
			textEditorReplace.partial({ lines: true, new_lines: true, new_start: true, old_lines: true, old_start: true }),
			textEditorError.partial({ error_message: true }),
		]),
	}),
	AnthropicToolSearchToolResultBlockSchema.extend({
		cache_control: cacheControl,
		content: z.discriminatedUnion('type', [
			toolSearchResult.extend({ tool_references: z.array(toolReferenceParam) }),
			toolSearchError.partial({ error_message: true }),
		]),
	}),
]);

export type AnthropicToolCaller = z.infer<typeof AnthropicToolCallerSchema>;
export type AnthropicOutputToolUseContentBlock = z.infer<typeof AnthropicOutputToolUseContentBlockSchema>;
export type AnthropicToolUseContentBlock = z.infer<typeof AnthropicToolUseContentBlockSchema>;
export type AnthropicServerToolUseContentBlock = z.infer<typeof AnthropicServerToolUseContentBlockSchema>;
export type AnthropicServerToolUseParam = z.infer<typeof AnthropicServerToolUseParamSchema>;
export type AnthropicToolResultContentBlock = z.infer<typeof AnthropicToolResultContentBlockSchema>;
export type AnthropicBetaMcpToolResultBlock = z.infer<typeof AnthropicBetaMcpToolResultBlockSchema>;
export type AnthropicBetaMcpToolResultParam = z.infer<typeof AnthropicBetaMcpToolResultParamSchema>;
export type AnthropicWebSearchToolResultBlock = z.infer<typeof AnthropicWebSearchToolResultBlockSchema>;
export type AnthropicWebFetchToolResultBlock = z.infer<typeof AnthropicWebFetchToolResultBlockSchema>;
export type AnthropicCodeExecutionToolResultBlock = z.infer<typeof AnthropicCodeExecutionToolResultBlockSchema>;
export type AnthropicBashCodeExecutionToolResultBlock = z.infer<typeof AnthropicBashCodeExecutionToolResultBlockSchema>;
export type AnthropicTextEditorCodeExecutionToolResultBlock = z.infer<
	typeof AnthropicTextEditorCodeExecutionToolResultBlockSchema
>;
export type AnthropicToolSearchToolResultBlock = z.infer<typeof AnthropicToolSearchToolResultBlockSchema>;
export type AnthropicServerToolResultContentBlock = z.infer<typeof AnthropicServerToolResultContentBlockSchema>;
export type AnthropicServerToolResultParam = z.infer<typeof AnthropicServerToolResultParamSchema>;
