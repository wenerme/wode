import { z } from 'zod';
import { webCallError, webCounts, webPage, webSource, webToolKind, webToolType } from './web-tools';

/** DeepSeek's Chat tools[] item, not an OpenAI web_search_options object. */
export const DeepSeekChatWebToolSchema = z.looseObject({ type: webToolType });

const action = z.discriminatedUnion('type', [
	z.looseObject({ type: z.literal('search'), queries: z.array(z.string()) }),
	z.looseObject({ type: z.enum(['open_page', 'read_link']), url: z.string() }),
	z.looseObject({ type: z.literal('find_in_page'), url: z.string(), pattern: z.string() }),
]);

const index = z.number().multipleOf(1);
export const DeepSeekChatWebCallSchema = z.looseObject({
	index,
	id: z.string(),
	type: webToolType,
	kind: webToolKind,
	action,
	status: z.enum(['completed', 'failed']),
	sources: z.array(webSource).optional(),
	page: webPage.optional(),
	signature: z.string().optional().describe('Opaque page replay value; forward unchanged'),
	error: webCallError.optional(),
});

const annotation = z.looseObject({
	type: z.literal('url_citation'),
	url_citation: z.looseObject({ url: z.string(), title: z.string(), start_index: index, end_index: index }),
});

/** Fragment of choices[].message or the final choices[].delta. */
export const DeepSeekChatWebMessageFieldsSchema = z.looseObject({
	server_tool_calls: z
		.array(
			z.looseObject({ index, reasoning_content: z.string().optional(), calls: z.array(DeepSeekChatWebCallSchema) }),
		)
		.optional(),
	annotations: z.array(annotation).optional(),
});

/** choices[].server_tool_event. Progress payloads do not have the documented final-call shape. */
export const DeepSeekChatServerToolEventSchema = z.discriminatedUnion('type', [
	z.looseObject({ type: z.literal('step_reasoning_done'), step: z.json() }),
	z.looseObject({ type: z.enum(['call_started', 'call_completed']), step: z.json(), call: z.json() }),
]);

/** Chat only reports the counters it has, including explicit zeroes. */
export const DeepSeekChatWebUsageFieldsSchema = z.looseObject({ server_tool_use: webCounts.partial().optional() });

export type DeepSeekChatWebTool = z.infer<typeof DeepSeekChatWebToolSchema>;
export type DeepSeekChatWebCall = z.infer<typeof DeepSeekChatWebCallSchema>;
export type DeepSeekChatWebMessageFields = z.infer<typeof DeepSeekChatWebMessageFieldsSchema>;
export type DeepSeekChatServerToolEvent = z.infer<typeof DeepSeekChatServerToolEventSchema>;
export type DeepSeekChatWebUsageFields = z.infer<typeof DeepSeekChatWebUsageFieldsSchema>;
