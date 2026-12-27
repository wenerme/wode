import { z } from 'zod';
import { webCallError, webCounts, webPage, webSource, webToolKind, webToolType } from './web-tools';

export const DeepSeekResponsesWebToolSchema = z.looseObject({ type: z.enum([...webToolType.options, 'web_search']) });

const action = z.discriminatedUnion('type', [
	z.looseObject({
		type: z.literal('search'),
		queries: z.array(z.string()).optional(),
		sources: z.array(webSource).optional(),
	}),
	z.looseObject({ type: z.literal('open_page'), url: z.string().nullish() }),
	z.looseObject({ type: z.literal('find_in_page'), url: z.string(), pattern: z.string() }),
]);

/** DeepSeek Responses output item, also accepted as input history. The guide documents failed calls too. */
export const DeepSeekResponsesWebSearchCallItemSchema = z.looseObject({
	type: z.literal('web_search_call'),
	id: z.string().optional(),
	status: z.enum(['in_progress', 'completed', 'incomplete', 'failed']).optional(),
	kind: webToolKind.optional(),
	action: action.optional(),
	page: webPage.optional(),
	signature: z.string().optional().describe('Opaque page replay value; forward unchanged'),
	error: webCallError.optional(),
});

const index = z.number().multipleOf(1);

export const DeepSeekResponsesWebCitationSchema = z.looseObject({
	type: z.literal('url_citation'),
	url: z.string(),
	title: z.string(),
	start_index: index,
	end_index: index,
});

/** Search item, progress and URL citation fragments, not the entire Responses stream. */
export const DeepSeekResponsesWebStreamEventSchema = z.discriminatedUnion('type', [
	z.looseObject({
		type: z.enum(['response.output_item.added', 'response.output_item.done']),
		sequence_number: index,
		output_index: index,
		item: DeepSeekResponsesWebSearchCallItemSchema,
	}),
	z.looseObject({
		type: z.enum([
			'response.web_search_call.in_progress',
			'response.web_search_call.searching',
			'response.web_search_call.completed',
		]),
		sequence_number: index,
		output_index: index,
		item_id: z.string(),
	}),
	// DeepSeek documents the annotation event but does not specify every envelope field.
	z.looseObject({
		type: z.literal('response.output_text.annotation.added'),
		sequence_number: index,
		output_index: index.optional(),
		content_index: index.optional(),
		annotation_index: index.optional(),
		item_id: z.string().optional(),
		annotation: DeepSeekResponsesWebCitationSchema.optional(),
	}),
]);

/** Final response.usage counters, not deltas and not inferred from action.sources. */
export const DeepSeekResponsesWebUsageFieldsSchema = z.looseObject({ server_tool_use: webCounts.optional() });

export type DeepSeekResponsesWebTool = z.infer<typeof DeepSeekResponsesWebToolSchema>;
export type DeepSeekResponsesWebCitation = z.infer<typeof DeepSeekResponsesWebCitationSchema>;
export type DeepSeekResponsesWebSearchCallItem = z.infer<typeof DeepSeekResponsesWebSearchCallItemSchema>;
export type DeepSeekResponsesWebStreamEvent = z.infer<typeof DeepSeekResponsesWebStreamEventSchema>;
export type DeepSeekResponsesWebUsageFields = z.infer<typeof DeepSeekResponsesWebUsageFieldsSchema>;
