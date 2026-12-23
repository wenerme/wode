import { describe, expect, test } from 'vitest';
import {
	AnthropicMessageBatchResultSchema,
	AnthropicMessagesBatchesCreateRequestSchema,
	AnthropicMessagesBatchesDeleteResponseSchema,
} from './AnthropicMessagesBatchesSchema';

describe('Anthropic Message Batches schemas', () => {
	test('retains beta Messages wire fields in the shared batch payload schemas', () => {
		// The batch envelopes reuse Messages types; this does not enable a beta on any actual endpoint.
		const request = {
			requests: [
				{
					custom_id: 'fixture',
					params: { model: 'claude', max_tokens: 32, messages: [], resumption: { type: 'enabled', token: null } },
				},
			],
		};
		expect(AnthropicMessagesBatchesCreateRequestSchema.parse(request)).toStrictEqual(request);
		const line = {
			custom_id: 'fixture',
			result: {
				type: 'succeeded',
				message: {
					id: 'msg',
					type: 'message',
					role: 'assistant',
					model: 'claude',
					content: [],
					incomplete_content: [{ type: 'incomplete_thinking', thinking: 'partial' }],
					stop_reason: 'max_tokens',
					stop_details: { type: 'max_tokens', resumption: { type: 'available', token: 'opaque' } },
					stop_sequence: null,
					usage: { input_tokens: 2, output_tokens: 1 },
				},
			},
		};
		expect(AnthropicMessageBatchResultSchema.parse(line)).toStrictEqual(line);
	});
	test('preserves the named batch ID and accepts older deletion responses', () => {
		const legacy = { id: 'msgbatch_1', type: 'message_batch_deleted' };
		const current = { ...legacy, message_batch_id: legacy.id, providerField: null };
		expect(AnthropicMessagesBatchesDeleteResponseSchema.parse(current)).toStrictEqual(current);
		expect(AnthropicMessagesBatchesDeleteResponseSchema.parse(legacy)).toStrictEqual(legacy);
		expect(AnthropicMessagesBatchesDeleteResponseSchema.safeParse({ ...legacy, message_batch_id: 1 }).success).toBe(
			false,
		);
	});
});
