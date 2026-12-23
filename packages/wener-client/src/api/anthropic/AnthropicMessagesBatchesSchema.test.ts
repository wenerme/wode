import { describe, expect, test } from 'vitest';
import { AnthropicMessagesBatchesDeleteResponseSchema } from './AnthropicMessagesBatchesSchema';

describe('Anthropic Message Batches schemas', () => {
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
