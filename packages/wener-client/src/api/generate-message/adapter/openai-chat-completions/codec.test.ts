import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
	OpenAIChatCompletionsChunkSchema,
	type OpenAIChatCompletionsRequest,
	OpenAIChatCompletionsRequestSchema,
	type OpenAIChatCompletionsResponse,
	OpenAIChatCompletionsResponseSchema,
	OpenAIChatCompletionsStreamEventSchema,
} from '../../../openai/OpenAIChatCompletionsSchema';
import { ApiType } from '../../../schema/ApiType';
import { createGenerateMessageAdapter } from '../adapter';
import { createGenerateMessageAdapterContext } from '../context';
import type { GenerateMessageDiagnostic, GenerateMessageRequest } from '../types';
import { OpenAIChatCompletionsCodec as codec } from './codec';

const API = ApiType.OpenAIChatCompletions;
function makeCtx(source: ApiType = API, target: ApiType = API) {
	let n = 0;
	return createGenerateMessageAdapterContext({
		source,
		target,
		generateId: (prefix) => `${prefix}_${++n}`,
		now: () => 1700000000,
	});
}
function codes(diagnostics: GenerateMessageDiagnostic[]) {
	return diagnostics.map((item) => `${item.code}:${item.path}`);
}
function roundTripRequest(wire: OpenAIChatCompletionsRequest) {
	const input = structuredClone(wire);
	const ctx = makeCtx();
	const decoded = codec.decodeRequest(input, ctx);
	const encoded = codec.encodeRequest(decoded, ctx);
	expect(encoded).toStrictEqual(wire);
	OpenAIChatCompletionsRequestSchema.parse(encoded);
	expect(ctx.diagnostics).toEqual([]);
	return decoded;
}
function roundTripResponse(wire: OpenAIChatCompletionsResponse) {
	const input = structuredClone(wire);
	const ctx = makeCtx();
	const decoded = codec.decodeResponse(input, ctx);
	const encoded = codec.encodeResponse(decoded, ctx);
	expect(encoded).toStrictEqual(wire);
	OpenAIChatCompletionsResponseSchema.parse(encoded);
	expect(ctx.diagnostics).toEqual([]);
	return decoded;
}

const requestSamples: Record<string, OpenAIChatCompletionsRequest> = {
	plain: { model: 'gpt-chat', messages: [{ role: 'user', content: 'hello' }] },
	config: {
		model: 'gpt-chat',
		messages: [
			{ role: 'system', content: 'be brief' },
			{ role: 'developer', content: [{ type: 'text', text: 'json' }] },
			{ role: 'user', content: 'list' },
		],
		stream: false,
		temperature: 0.2,
		top_p: 0.8,
		stop: 'END',
		seed: 7,
		n: 2,
		presence_penalty: 0.1,
		frequency_penalty: 0.3,
		max_tokens: 100,
		reasoning_effort: 'low',
		user: 'u1',
		metadata: { team: 'a' },
		stream_options: { include_usage: true },
	},
	tools: {
		model: 'gpt-chat',
		messages: [{ role: 'user', content: 'call tools' }],
		tools: [
			{
				type: 'function',
				function: { name: 'weather', description: 'weather', parameters: { type: 'object' }, strict: true },
			},
			{ type: 'custom', custom: { name: 'regex', description: 'pattern', format: { type: 'grammar' } } },
		],
		tool_choice: { type: 'function', function: { name: 'weather' } },
		parallel_tool_calls: true,
	},
	media: {
		model: 'gpt-chat',
		messages: [
			{
				role: 'user',
				content: [
					{ type: 'text', text: 'inspect' },
					{ type: 'image_url', image_url: 'data:image/png;base64,abc' },
					{ type: 'image_url', image_url: { url: 'https://example.test/a.png', detail: 'high' } },
					{ type: 'input_audio', input_audio: { data: 'AAAA', format: 'wav' } },
					{ type: 'file', file: { file_id: 'file_1', filename: 'a.txt' } },
				],
			},
		],
	},
	assistant: {
		model: 'gpt-chat',
		messages: [
			{
				role: 'assistant',
				content: null,
				refusal: null,
				tool_calls: [
					{
						id: 'call_1',
						type: 'function',
						function: { name: 'weather', arguments: '{"city":"Paris"}' },
						extra_content: { google: { thought_signature: 'sig' }, future: true },
					},
					{ id: 'call_2', type: 'custom', custom: { name: 'regex', input: 'a+' } },
				],
			},
		],
	},
	toolResult: {
		model: 'gpt-chat',
		messages: [
			{
				role: 'assistant',
				content: [{ type: 'text', text: 'call' }],
				tool_calls: [{ id: 'c', type: 'function', function: { name: 'f', arguments: '{}' } }],
			},
			{ role: 'tool', tool_call_id: 'c', content: [{ type: 'text', text: '{"ok":true}' }] },
		],
	},
	unknown: {
		model: 'gpt-chat',
		messages: [{ role: 'user', content: [{ type: 'future_block', value: 1 }] }],
		functions: [{ name: 'old', parameters: { type: 'object' } }],
		function_call: { name: 'old' },
		logprobs: true,
		top_logprobs: 2,
		verbosity: 'high',
		future_top: { x: 1 },
		response_format: { type: 'text', future: true },
	},
	'unknown role': {
		model: 'gpt-chat',
		messages: [{ role: 'future-role', content: 'future content', future_message_field: { value: 1 } }],
	},
	jsonSchema: {
		model: 'gpt-chat',
		messages: [{ role: 'user', content: 'json' }],
		max_completion_tokens: 300,
		response_format: {
			type: 'json_schema',
			json_schema: { name: 'answer', description: 'd', schema: { type: 'object' }, strict: true, extra: 1 },
		},
	},
};

const responseSamples: Record<string, OpenAIChatCompletionsResponse> = {
	text: {
		id: 'chatcmpl_1',
		object: 'chat.completion',
		created: 1700000000,
		model: 'gpt-chat',
		choices: [{ index: 0, message: { role: 'assistant', content: 'hello' }, finish_reason: 'stop', logprobs: null }],
		usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
	},
	tools: {
		id: 'chatcmpl_2',
		object: 'chat.completion',
		created: 1700000001,
		model: 'gpt-chat',
		choices: [
			{
				index: 0,
				message: {
					role: 'assistant',
					content: [{ type: 'text', text: 'done' }],
					tool_calls: [{ id: 'c', type: 'function', function: { name: 'f', arguments: '{}' } }],
					reasoning_content: 'think',
					reasoning_details: [
						{ type: 'reasoning.text', text: 'think', signature: 's', format: 'openai-responses-v1', future: 1 },
					],
				},
				finish_reason: 'tool_calls',
				logprobs: { x: 1 },
			},
		],
		usage: {
			prompt_tokens: 10,
			completion_tokens: 8,
			total_tokens: 18,
			prompt_tokens_details: { cached_tokens: 2, audio_tokens: 1 },
			completion_tokens_details: { reasoning_tokens: 3, accepted_prediction_tokens: 1 },
		},
	},
	unknown: {
		id: 'chatcmpl_3',
		object: 'chat.completion',
		created: 1700000002,
		model: 'gpt-chat',
		choices: [
			{
				index: 0,
				message: { role: 'assistant', content: [{ type: 'future', x: 1 }] },
				finish_reason: 'future_reason',
				logprobs: { content: null },
			},
		],
		system_fingerprint: 'fp',
		service_tier: 'flex',
	},
	'unknown envelope': {
		id: 'chatcmpl_future',
		object: 'provider.chat.completion',
		created: 1700000003,
		model: 'gpt-chat',
		choices: [{ index: 0, message: { role: 'assistant', content: 'future' }, finish_reason: 'stop' }],
	},
};

describe('OpenAIChatCompletionsCodec request round trips', () => {
	for (const [name, wire] of Object.entries(requestSamples)) it(name, () => roundTripRequest(wire));
	it('keeps native Chat extensions to instruction content and stop lists', () => {
		roundTripRequest({
			model: 'm',
			messages: [{ role: 'system', content: [{ type: 'image_url', image_url: { url: 'https://example.test/a' } }] }],
			stop: [],
		});
	});
	it('drops non-text Anthropic system parts and empty stops without moving user content', async () => {
		const adapter = createGenerateMessageAdapter({ source: ApiType.AnthropicMessages, target: API });
		const policy = { type: 'text', text: 'policy' };
		const user = { type: 'text', text: 'question' };
		const image = { type: 'image', source: { type: 'url', url: 'https://example.test/a' } };
		const { body } = await adapter.request({
			model: 'm',
			max_tokens: 64,
			system: [policy, image],
			messages: [{ role: 'user', content: [user, image] }],
			stop_sequences: [],
		});
		expect(body).not.toHaveProperty('stop');
		expect(OpenAIChatCompletionsRequestSchema.parse(body).messages).toEqual([
			{ role: 'system', content: [policy] },
			{ role: 'user', content: [user, { type: 'image_url', image_url: { url: image.source.url } }] },
		]);
		expect(codes(adapter.context.diagnostics)).toEqual(expect.arrayContaining(['drop:system[1]', 'drop:stop']));
	});
	it('keeps system and developer roles separate and limits cross-protocol stops to four', () => {
		const ctx = makeCtx(ApiType.AnthropicMessages);
		const image = { type: 'image' as const, url: 'https://example.test/a' };
		const text = { type: 'text' as const, text: 'developer only' };
		const wire = codec.encodeRequest(
			{
				model: 'm',
				messages: [
					{ role: 'system', content: [image] },
					{ role: 'developer', content: [image, text] },
				],
				stop: ['a', 'b', 'c', 'd', 'e'],
			},
			ctx,
		);
		expect(wire.messages).toEqual([
			{ role: 'system', content: '' },
			{ role: 'developer', content: [text] },
		]);
		expect(wire.stop).toEqual(['a', 'b', 'c', 'd']);
		expect(codes(ctx.diagnostics)).toEqual([
			'drop:messages[0].content[0]',
			'lossy:messages[0].content',
			'drop:messages[1].content[0]',
			'lossy:stop',
		]);
	});
	it('preserves legacy function result names and nullable content without adding tool_call_id', () => {
		const request = roundTripRequest({
			model: 'gpt-chat',
			messages: [
				{ role: 'function', name: 'weather', content: null, vendor_flag: true },
				{ role: 'function', name: 'lookup', content: '{"found":true}' },
				{ role: 'function', name: 'empty', content: '' },
			],
		});
		expect(request.messages[0]).toMatchObject({ role: 'tool', content: [{ type: 'tool-result', name: 'weather' }] });
	});
	it('does not invent a name or content for an incomplete legacy function result', () => {
		roundTripRequest({ model: 'gpt-chat', messages: [{ role: 'function', vendor_flag: true }] });
	});
	it('keeps cross-protocol empty text for null or omitted legacy content', async () => {
		const wire = {
			model: 'gpt-chat',
			max_tokens: 64,
			messages: [
				{ role: 'function', name: 'lookup', content: null },
				{ role: 'function', name: 'optional' },
			],
		};
		const anthropic = createGenerateMessageAdapter({ source: API, target: ApiType.AnthropicMessages });
		expect((await anthropic.request(wire)).body).toMatchObject({
			messages: [
				{
					role: 'user',
					content: [
						{ type: 'tool_result', tool_use_id: 'function_lookup', content: '' },
						{ type: 'tool_result', tool_use_id: 'function_optional', content: '' },
					],
				},
			],
		});
		const responses = createGenerateMessageAdapter({ source: API, target: ApiType.OpenAIResponses });
		expect((await responses.request(wire)).body).toMatchObject({
			input: [
				{ type: 'function_call_output', call_id: 'function_lookup', output: '' },
				{ type: 'function_call_output', call_id: 'function_optional', output: '' },
			],
		});
	});
	it.each([
		{ shape: 'null', fields: { content: null } },
		{ shape: 'omitted', fields: {} },
	])('honors an explicit empty string replacing $shape legacy content', async ({ fields }) => {
		const adapter = createGenerateMessageAdapter({
			source: API,
			target: API,
			processors: [
				{
					name: 'empty-result',
					onPart: (part) => (part.type === 'tool-result' ? { ...part, content: '' } : undefined),
				},
			],
		});
		const message = { role: 'function', name: 'lookup' };
		const { body } = await adapter.request({ model: 'gpt-chat', messages: [{ ...message, ...fields }] });
		expect(body).toStrictEqual({ model: 'gpt-chat', messages: [{ ...message, content: '' }] });
		expect(adapter.context.diagnostics).toEqual([]);
	});
	it('does not emit an unpaired tool message when a legacy function result is removed', async () => {
		const adapter = createGenerateMessageAdapter({
			source: API,
			target: API,
			processors: [{ name: 'remove-result', onPart: (part) => (part.type === 'tool-result' ? null : undefined) }],
		});
		await expect(
			adapter.request({ model: 'gpt-chat', messages: [{ role: 'function', name: 'lookup', content: null }] }),
		).rejects.toThrow(/legacy Chat function result/i);
		expect(codes(adapter.context.diagnostics)).toEqual(['invalid:messages[0].content']);
	});
	it('keeps processor-edited text results paired with a legacy function_call', async () => {
		const adapter = createGenerateMessageAdapter({
			source: API,
			target: API,
			processors: [
				{
					name: 'edit-result',
					onPart: (part) =>
						part.type === 'tool-result'
							? { type: 'tool-result', toolCallId: part.toolCallId, content: [{ type: 'text', text: 'new' }] }
							: undefined,
				},
			],
		});
		const call = { role: 'assistant', function_call: { name: 'lookup', arguments: '{}' } };
		const wire = { model: 'gpt-chat', messages: [call, { role: 'function', name: 'lookup', content: 'old' }] };
		const { body } = await adapter.request(wire);
		expect(body).toStrictEqual({ ...wire, messages: [call, { role: 'function', name: 'lookup', content: 'new' }] });
		expect(adapter.context.diagnostics).toEqual([]);
	});
	it('rejects a processor edit that cannot be encoded in a legacy function result', async () => {
		const adapter = createGenerateMessageAdapter({
			source: API,
			target: API,
			processors: [
				{
					name: 'add-media',
					onPart: (part) =>
						part.type === 'tool-result' ? { ...part, content: [{ type: 'image', url: 'data:,' }] } : undefined,
				},
			],
		});
		const wire = { model: 'gpt-chat', messages: [{ role: 'function', name: 'lookup', content: 'old' }] };
		await expect(adapter.request(wire)).rejects.toThrow(/legacy Chat function result/i);
		expect(codes(adapter.context.diagnostics)).toEqual(['invalid:messages[0].content[0].content']);
	});
	it('maps common fields and preserves the two content shapes', () => {
		const request = roundTripRequest(requestSamples.config!);
		expect(request.stop).toEqual(['END']);
		expect(request.maxOutputTokens).toBe(100);
		expect(request.messages[0]?.content[0]).toMatchObject({ type: 'text', text: 'be brief' });
		const tools = roundTripRequest(requestSamples.tools!);
		expect(tools.tools?.map((tool) => tool.type)).toEqual(['function', 'custom']);
	});
});

describe('OpenAIChatCompletionsCodec response round trips', () => {
	for (const [name, wire] of Object.entries(responseSamples)) it(name, () => roundTripResponse(wire));
	it.each([
		['string content with a separate refusal', { content: 'Partial answer', refusal: 'I cannot continue.' }],
		['an empty separate refusal', { content: 'Partial answer', refusal: '' }],
		['null content with a separate refusal', { content: null, refusal: 'I cannot continue.' }],
		['omitted content with a separate refusal', { refusal: 'I cannot continue.' }],
		[
			'an inline refusal and a separate refusal',
			{ content: [{ type: 'refusal', refusal: 'Inline' }], refusal: 'Separate' },
		],
		[
			'an inline refusal and a null separate refusal',
			{ content: [{ type: 'refusal', refusal: 'Inline' }], refusal: null },
		],
		['an inline refusal without a separate refusal', { content: [{ type: 'refusal', refusal: 'Inline' }] }],
		['null tool calls', { content: null, refusal: null, tool_calls: null }],
		['empty tool calls', { content: null, refusal: null, tool_calls: [] }],
	] as const)('preserves %s', (_name, fields) => {
		roundTripResponse({
			...responseSamples.text!,
			choices: [{ index: 0, message: { role: 'assistant', ...structuredClone(fields) }, finish_reason: 'stop' }],
		});
	});
	it.each([false, true])('keeps refusal locations after replacement or removal (remove=%s)', async (remove) => {
		const adapter = createGenerateMessageAdapter({
			source: API,
			target: API,
			processors: [
				{
					name: 'edit-refusal',
					onPart: (part) => {
						if (part.type !== 'refusal') return undefined;
						if (part.text === 'outer' && remove) return null;
						return { type: 'refusal', text: `${part.text} edited` };
					},
				},
			],
		});
		const choice = { index: 0, finish_reason: 'stop' };
		const wire = {
			...responseSamples.text!,
			choices: [
				{
					...choice,
					message: { role: 'assistant', content: [{ type: 'refusal', refusal: 'inner' }], refusal: 'outer' },
				},
				{ ...choice, index: 1, message: { role: 'assistant', content: null, refusal: 'outer' } },
			],
		};
		const refusal = remove ? null : 'outer edited';
		expect(await adapter.response(wire)).toStrictEqual({
			...wire,
			choices: [
				{ ...choice, message: { role: 'assistant', content: [{ type: 'refusal', refusal: 'inner edited' }], refusal } },
				{ ...choice, index: 1, message: { role: 'assistant', content: null, refusal } },
			],
		});
		expect(adapter.context.diagnostics).toEqual([]);
	});
	it('keeps outer refusals across in-place and immutable onResponse replacements', async () => {
		const replacement = Object.freeze({ type: 'refusal' as const, text: 'replaced' });
		const adapter = createGenerateMessageAdapter({
			source: API,
			target: API,
			processors: [
				{
					name: 'in-place',
					onResponse(response) {
						for (const { message } of response.choices) message.content.fill(replacement);
					},
				},
				{
					name: 'immutable',
					onResponse(response) {
						return {
							...response,
							choices: response.choices.map((choice) => ({
								...choice,
								message: {
									...choice.message,
									content: choice.message.content.map((part, i) =>
										part.type === 'refusal' ? { type: part.type, text: `${part.text}-${i}` } : part,
									),
								},
							})),
						};
					},
				},
			],
		});
		const choice = { index: 0, finish_reason: 'stop' };
		const wire = {
			...responseSamples.text!,
			choices: [
				{ ...choice, message: { role: 'assistant', content: null, refusal: 'outer' } },
				{
					...choice,
					index: 1,
					message: { role: 'assistant', content: [{ type: 'refusal', refusal: 'inner' }], refusal: 'outer' },
				},
			],
		};
		expect(await adapter.response(wire)).toStrictEqual({
			...wire,
			choices: [
				{ ...choice, message: { role: 'assistant', content: null, refusal: 'replaced-0' } },
				{
					...choice,
					index: 1,
					message: { role: 'assistant', content: [{ type: 'refusal', refusal: 'replaced-0' }], refusal: 'replaced-1' },
				},
			],
		});
		expect(replacement).not.toHaveProperty('hints');
	});
	it('encodes an outer refusal when onResponse replaces the entire message without hints', async () => {
		const adapter = createGenerateMessageAdapter({
			source: API,
			target: API,
			processors: [
				{
					name: 'replace-message',
					onResponse({ choices }) {
						choices[0]!.message = { role: 'assistant', content: [{ type: 'refusal', text: 'new' }] };
					},
				},
			],
		});
		const choice = { index: 0, finish_reason: 'stop' };
		const message = { role: 'assistant', content: null, refusal: 'outer' };
		const wire = { ...responseSamples.text!, choices: [{ ...choice, message }] };
		expect(await adapter.response(wire)).toStrictEqual({
			...wire,
			choices: [{ ...choice, message: { ...message, refusal: 'new' } }],
		});
	});
	it('does not hide newly inline refusals behind the original null content', async () => {
		const adapter = createGenerateMessageAdapter({
			source: API,
			target: API,
			processors: [
				{
					name: 'opt-out',
					onResponse({ choices }) {
						choices[0]!.message.content[0] = {
							type: 'refusal',
							text: 'inline',
							hints: { [API]: { messageRefusal: false } },
						};
					},
				},
			],
		});
		const choice = { index: 0, finish_reason: 'stop' };
		const message = { role: 'assistant', content: null, refusal: 'outer' };
		const wire = { ...responseSamples.text!, choices: [{ ...choice, message }] };
		expect(await adapter.response(wire)).toStrictEqual({
			...wire,
			choices: [
				{ ...choice, message: { ...message, content: [{ type: 'refusal', refusal: 'inline' }], refusal: null } },
			],
		});
	});
	it.each(['delete', 'reverse'])('matches outer refusals by choice index after %s', async (operation) => {
		const adapter = createGenerateMessageAdapter({
			source: API,
			target: API,
			processors: [
				{
					name: 'edit-choices',
					onResponse({ choices }) {
						choices[0]!.message.content = [
							{ type: 'text', text: 'edited' },
							{ type: 'refusal', text: 'new' },
							{ type: 'text', text: ' too' },
						];
						if (operation === 'delete') choices.pop();
						else choices.reverse();
					},
				},
			],
		});
		const choice = { index: 7, finish_reason: 'stop' };
		const other = { index: 2, finish_reason: 'stop', message: { role: 'assistant', content: 'other' } };
		const message = { role: 'assistant', content: 'original', refusal: 'outer' };
		const wire = { ...responseSamples.text!, choices: [{ ...choice, message }, other] };
		const edited = { ...choice, message: { ...message, content: 'edited too', refusal: 'new' } };
		expect(await adapter.response(wire)).toStrictEqual({
			...wire,
			choices: operation === 'delete' ? [edited] : [other, edited],
		});
	});
	it.each(['before', 'after'])('does not infer placement for duplicate choice indices %s onResponse', async (when) => {
		const adapter = createGenerateMessageAdapter({
			source: API,
			target: API,
			processors: [
				{
					name: 'ambiguous-index',
					onResponse({ choices }) {
						choices[0]!.message.content = [{ type: 'refusal', text: 'new' }];
						choices[1]!.index = when === 'before' ? 1 : 0;
					},
				},
			],
		});
		const first = { index: 0, finish_reason: 'stop', message: { role: 'assistant', content: [], refusal: 'outer' } };
		const other = {
			index: when === 'before' ? 0 : 1,
			finish_reason: 'stop',
			message: { role: 'assistant', content: '' },
		};
		const wire = { ...responseSamples.text!, choices: [first, other] };
		expect(await adapter.response(wire)).toStrictEqual({
			...wire,
			choices: [
				{ ...first, message: { role: 'assistant', content: [{ type: 'refusal', refusal: 'new' }], refusal: null } },
				{ ...other, index: when === 'before' ? 1 : 0 },
			],
		});
	});
	it('does not infer an outer refusal after removal, split, movement or explicit opt-out', async () => {
		const adapter = createGenerateMessageAdapter({
			source: API,
			target: API,
			processors: [
				{
					name: 'edit',
					onResponse({ choices }) {
						const part = { type: 'refusal' as const, text: 'new' };
						choices[0]!.message.content.pop();
						choices[1]!.message.content.splice(1, 1, part, part);
						const moved = choices[2]!.message.content;
						choices[2]!.message.content = [part, moved[0]!];
						choices[3]!.message.content[1] = { ...part, hints: { [API]: { messageRefusal: false } } };
						delete choices[4]!.message.content[1]!.hints;
					},
				},
				{
					name: 'replace-after-opt-out',
					onResponse({ choices }) {
						choices[4]!.message.content[1] = { type: 'refusal', text: 'new' };
					},
				},
			],
		});
		const makeChoice = (index: number, refusal: string | null, ...texts: string[]) => ({
			index,
			finish_reason: 'stop',
			message: { role: 'assistant', content: texts.map((text) => ({ type: 'refusal', refusal: text })), refusal },
		});
		const wire = { ...responseSamples.text!, choices: [0, 1, 2, 3, 4].map((i) => makeChoice(i, 'outer', 'inner')) };
		expect(await adapter.response(wire)).toStrictEqual({
			...wire,
			choices: [
				makeChoice(0, null, 'inner'),
				makeChoice(1, null, 'inner', 'new', 'new'),
				makeChoice(2, null, 'new', 'inner'),
				makeChoice(3, null, 'inner', 'new'),
				makeChoice(4, null, 'inner', 'new'),
			],
		});
	});
	it('maps finish reasons and usage details', () => {
		const response = roundTripResponse(responseSamples.tools!);
		expect(response.choices[0]?.finishReason).toBe('tool-calls');
		expect(response.usage).toMatchObject({
			inputTokens: 10,
			outputTokens: 8,
			totalTokens: 18,
			cachedInputTokens: 2,
			reasoningTokens: 3,
		});
	});
	it('generates required response metadata', () => {
		const ctx = makeCtx();
		const wire = codec.encodeResponse({ choices: [{ index: 0, message: { role: 'assistant', content: [] } }] }, ctx);
		expect(wire.id).toBe('chatcmpl_1');
		expect(wire.created).toBe(1700000000);
		OpenAIChatCompletionsResponseSchema.parse(wire);
	});
});

const streamInput = [
	{
		id: 'stream_1',
		object: 'chat.completion.chunk',
		created: 1700000000,
		model: 'gpt-chat',
		choices: [{ index: 0, delta: { role: 'assistant', reasoning_content: 'think' }, finish_reason: null }],
	},
	{
		id: 'stream_1',
		object: 'chat.completion.chunk',
		created: 1700000000,
		model: 'gpt-chat',
		choices: [{ index: 0, delta: { reasoning_content: ' more' }, finish_reason: null }],
	},
	{
		id: 'stream_1',
		object: 'chat.completion.chunk',
		created: 1700000000,
		model: 'gpt-chat',
		choices: [{ index: 0, delta: { content: 'Hello' }, finish_reason: null }],
	},
	{
		id: 'stream_1',
		object: 'chat.completion.chunk',
		created: 1700000000,
		model: 'gpt-chat',
		choices: [{ index: 0, delta: { content: ' world' }, finish_reason: null }],
	},
	{
		id: 'stream_1',
		object: 'chat.completion.chunk',
		created: 1700000000,
		model: 'gpt-chat',
		choices: [
			{
				index: 0,
				delta: {
					tool_calls: [
						{ index: 0, id: 'call_1', type: 'function', function: { name: 'weather', arguments: '{"city":' } },
					],
				},
				finish_reason: null,
			},
		],
	},
	{
		id: 'stream_1',
		object: 'chat.completion.chunk',
		created: 1700000000,
		model: 'gpt-chat',
		choices: [
			{
				index: 0,
				delta: { tool_calls: [{ index: 0, function: { arguments: '"Paris"}' } }] },
				finish_reason: 'tool_calls',
			},
		],
	},
	{
		id: 'stream_1',
		object: 'chat.completion.chunk',
		created: 1700000000,
		model: 'gpt-chat',
		choices: [],
		usage: { prompt_tokens: 5, completion_tokens: 7, total_tokens: 12 },
	},
] as unknown as Array<z.infer<typeof OpenAIChatCompletionsChunkSchema>>;

describe('OpenAIChatCompletionsCodec stream', () => {
	it('decodes a 200 SSE error without creating a start event', () => {
		const ctx = makeCtx();
		const decoder = codec.createStreamDecoder(ctx);
		const events = decoder.push({ error: { message: 'quota', type: 'rate_limit_exceeded' } } as never);
		expect(events.map((event) => event.type)).toEqual(['error']);
		const encoder = codec.createStreamEncoder(ctx);
		const output = events.flatMap((event) => encoder.push(event));
		expect(output).toHaveLength(1);
		expect(output[0]).toMatchObject({ error: { message: 'quota', type: 'rate_limit_exceeded' } });
		expect(output[0]).not.toHaveProperty('choices');
		OpenAIChatCompletionsStreamEventSchema.parse(output[0]);
	});

	it('reports and ignores a repeated upstream finish', () => {
		const ctx = makeCtx();
		const decoder = codec.createStreamDecoder(ctx);
		const finish = {
			id: 'c',
			object: 'chat.completion.chunk',
			created: 1,
			model: 'm',
			choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
		};
		expect(decoder.push(finish as never).filter((event) => event.type === 'finish')).toHaveLength(1);
		expect(decoder.push(finish as never)).toEqual([]);
		expect(codes(ctx.diagnostics)).toContain('lossy:stream.0.finish');
	});

	it('replays a stream future field as a native event on the same protocol', () => {
		const ctx = makeCtx();
		const input = {
			id: 'stream_future',
			object: 'provider.chat.chunk',
			created: 1700000000,
			model: 'gpt-chat',
			choices: [{ index: 0, delta: { content: 'hello' }, finish_reason: null }],
			future_chunk_field: { enabled: true },
		};
		const decoder = codec.createStreamDecoder(ctx);
		const events = decoder.push(input as never);
		expect(events).toEqual([{ type: 'native', api: API, value: input }]);
		const encoder = codec.createStreamEncoder(ctx);
		expect(encoder.push(events[0]!)).toStrictEqual([input]);
	});

	it('accepts only the first finish event for each choice', () => {
		const ctx = makeCtx();
		const encoder = codec.createStreamEncoder(ctx);
		const finish = { type: 'finish' as const, choice: 0, finishReason: 'stop' as const };
		expect(encoder.push(finish)).toHaveLength(1);
		expect(encoder.push(finish)).toEqual([]);
		expect(codes(ctx.diagnostics)).toContain('lossy:stream.0.finish');
	});

	it('encodes custom tool stream deltas as official function deltas with a drop diagnostic', () => {
		const ctx = makeCtx(ApiType.AnthropicMessages, API);
		const encoder = codec.createStreamEncoder(ctx);
		const events = [
			{
				type: 'part-start' as const,
				choice: 0,
				index: 0,
				role: 'assistant' as const,
				part: { type: 'tool-call' as const, id: 'c', name: 'regex', arguments: '', toolType: 'custom' as const },
			},
			{ type: 'part-delta' as const, choice: 0, index: 0, delta: { arguments: 'a+' } },
		];
		const output = events
			.flatMap((event) => encoder.push(event))
			.map((chunk) => OpenAIChatCompletionsChunkSchema.parse(chunk));
		for (const chunk of output) {
			for (const call of chunk.choices.flatMap((choice) => choice.delta.tool_calls ?? []))
				expect(call.type).toBe('function');
		}
		expect(output.flatMap((chunk) => chunk.choices).flatMap((choice) => choice.delta.tool_calls ?? [])).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ type: 'function', function: expect.objectContaining({ name: 'regex' }) }),
			]),
		);
		expect(codes(ctx.diagnostics)).toContain('drop:stream.0:0.toolType');
	});

	it('decodes and re-encodes realistic text, reasoning, tool and usage events', () => {
		const ctx = makeCtx();
		const decoder = codec.createStreamDecoder(ctx);
		const events = [...streamInput.flatMap((chunk) => decoder.push(structuredClone(chunk))), ...decoder.end()];
		expect(events.map((event) => event.type)).toContain('usage');
		expect(events.filter((event) => event.type === 'part-end').map((event) => event.part?.type)).toEqual([
			'reasoning',
			'text',
			'tool-call',
		]);
		const encoder = codec.createStreamEncoder(ctx);
		const output = [...events.flatMap((event) => encoder.push(event)), ...encoder.end()].map((chunk) =>
			OpenAIChatCompletionsChunkSchema.parse(chunk),
		);
		const text = output
			.flatMap((chunk) => chunk.choices)
			.map((choice) => choice.delta.content ?? '')
			.join('');
		expect(text).toBe('Hello world');
		const args = output
			.flatMap((chunk) => chunk.choices)
			.flatMap((choice) => choice.delta.tool_calls ?? [])
			.map((call) => call.function?.arguments ?? '')
			.join('');
		expect(args).toBe('{"city":"Paris"}');
		expect(
			output.every((chunk) => chunk.id === 'stream_1' && chunk.created === 1700000000 && chunk.model === 'gpt-chat'),
		).toBe(true);
	});
});

describe('OpenAIChatCompletionsCodec cross protocol and errors', () => {
	it('normalizes cross-protocol response content to the official string shape', () => {
		const ctx = makeCtx(ApiType.OpenAIResponses, API);
		const wire = codec.encodeResponse(
			{
				model: 'gpt-chat',
				choices: [
					{
						index: 0,
						message: {
							role: 'assistant',
							content: [
								{ type: 'text', text: 'hello' },
								{ type: 'image', url: 'https://example.test/image' },
							],
						},
					},
				],
			},
			ctx,
		);
		OpenAIChatCompletionsResponseSchema.parse(wire);
		expect(wire.choices[0]?.message.content).toBe('hello');
		expect(codes(ctx.diagnostics)).toContain('drop:choices[0].message.content[1]');
	});

	it('encodes other common parts and reports losses', () => {
		const ctx = makeCtx(ApiType.AnthropicMessages, API);
		const request: GenerateMessageRequest = {
			messages: [
				{ role: 'system', content: [{ type: 'text', text: 'system' }] },
				{
					role: 'assistant',
					content: [
						{ type: 'reasoning', text: 'think', signature: { api: ApiType.AnthropicMessages, value: 'sig' } },
						{ type: 'text', text: 'answer' },
					],
				},
				{
					role: 'tool',
					content: [
						{
							type: 'tool-result',
							toolCallId: 'c',
							content: [
								{ type: 'text', text: 'ok' },
								{ type: 'image', url: 'x' },
							],
						},
					],
				},
			],
			maxOutputTokens: 10,
		};
		const wire = codec.encodeRequest(request, ctx);
		OpenAIChatCompletionsRequestSchema.parse(wire);
		expect(wire.messages[0]).toMatchObject({ role: 'system' });
		expect(wire.messages[1]).toMatchObject({
			role: 'assistant',
			reasoning_details: [{ type: 'reasoning.text', text: 'think', format: 'anthropic-claude-v1', signature: 'sig' }],
		});
		expect(codes(ctx.diagnostics)).toContain('drop:messages[2].content[0].content[1]');
	});
	it('splits user tool results and preserves following user content order', () => {
		const ctx = makeCtx(ApiType.AnthropicMessages, API);
		const wire = codec.encodeRequest(
			{
				messages: [
					{
						role: 'user',
						content: [
							{ type: 'tool-result', toolCallId: 'a', content: 'A' },
							{ type: 'text', text: 'between' },
							{ type: 'tool-result', toolCallId: 'b', content: [{ type: 'text', text: 'B' }] },
							{ type: 'text', text: 'after' },
						],
					},
				],
			},
			ctx,
		);
		expect(wire.messages).toEqual([
			{ role: 'tool', tool_call_id: 'a', content: 'A' },
			{ role: 'user', content: [{ type: 'text', text: 'between' }] },
			{ role: 'tool', tool_call_id: 'b', content: [{ type: 'text', text: 'B' }] },
			{ role: 'user', content: [{ type: 'text', text: 'after' }] },
		]);
		OpenAIChatCompletionsRequestSchema.parse(wire);
	});
	it('maps error kinds and keeps native fields', () => {
		const ctx = makeCtx();
		const body = { error: { message: 'quota', type: 'insufficient_quota', param: 'x', code: 'billing', future: true } };
		const decoded = codec.decodeError({ status: 429, body: structuredClone(body) }, ctx);
		expect(decoded).toMatchObject({ kind: 'rate-limit', status: 429, code: 'billing', param: 'x' });
		expect(codec.encodeError(decoded, ctx)).toStrictEqual({ status: 429, body });
	});
});
