import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import {
	OpenAIImageGenerationStreamEventSchema,
	OpenAIImageGenerationsRequestSchema,
	OpenAIImageSchema,
	OpenAIImagesResponseSchema,
} from './OpenAIImageGenerationsSchema';

describe('OpenAI Image Generations schemas', () => {
	test('保留官方 nullable 参数、开放尺寸和扩展 quality', () => {
		const request = {
			model: '',
			prompt: '',
			background: null,
			moderation: null,
			n: null,
			output_compression: null,
			output_format: null,
			partial_images: null,
			quality: null,
			response_format: null,
			size: null,
			stream: null,
			style: null,
			extra: { unchanged: [null, 'value'] },
		};
		expect(OpenAIImageGenerationsRequestSchema.parse(request)).toEqual(request);
		for (const quality of ['xhigh', 'max']) {
			const value = { model: 'gpt-image-2', prompt: 'image', quality, size: 'custom', output_compression: -1 };
			expect(OpenAIImageGenerationsRequestSchema.parse(value)).toEqual(value);
			const response = { created: 1, quality, extra: [1, null] };
			expect(OpenAIImagesResponseSchema.parse(response)).toEqual(response);
		}
		expect(OpenAIImagesResponseSchema.safeParse({ created: 1, quality: null }).success).toBe(false);
		expect(OpenAIImageGenerationsRequestSchema.safeParse({ model: 'm', prompt: 'p', n: '1' }).success).toBe(false);
	});

	test('解析gpt-image-2任意尺寸生成请求', () => {
		expect(
			OpenAIImageGenerationsRequestSchema.parse({
				model: 'gpt-image-2',
				prompt: 'A precise product photo',
				size: '1536x864',
				quality: 'high',
				output_format: 'webp',
				stream: true,
			}),
		).toMatchObject({ model: 'gpt-image-2', size: '1536x864', stream: true });
		expect(OpenAIImageGenerationsRequestSchema.safeParse({ prompt: 'Model is required' }).success).toBe(false);
	});

	test('解析非流响应和completed stream usage', () => {
		const usage = {
			input_tokens: 50,
			output_tokens: 50,
			total_tokens: 100,
			input_tokens_details: { text_tokens: 10, image_tokens: 40 },
		};
		expect(OpenAIImagesResponseSchema.parse({ created: 1, data: [{ b64_json: 'AA==' }], usage })).toMatchObject({
			usage,
		});
		expect(
			OpenAIImageGenerationStreamEventSchema.parse({
				type: 'image_generation.completed',
				b64_json: 'AA==',
				background: 'opaque',
				created_at: 1,
				output_format: 'png',
				quality: 'high',
				size: '1024x1024',
				usage,
			}),
		).toMatchObject({ type: 'image_generation.completed', usage });
	});

	test('preserves encrypted edit state only when present in a generated image', () => {
		const response = { created: 1, data: [{ b64_json: 'AA==' }, { b64_json: 'Ag==', encrypted_edit_state: 'opaque' }] };
		expect(OpenAIImagesResponseSchema.parse(response)).toStrictEqual(response);
		expect(z.toJSONSchema(OpenAIImageSchema.shape.encrypted_edit_state)).not.toHaveProperty('maxLength');
		expect(OpenAIImagesResponseSchema.safeParse({ created: 1, data: [{ encrypted_edit_state: 1 }] }).success).toBe(
			false,
		);
	});

	test('preserves the image model, SVG usage and published stream qualities', () => {
		const model = 'gpt-image-2-2026-04-21';
		const svg_usage = { model: 'm', input_tokens: 5, output_tokens: 4, reasoning_tokens: 2, total_tokens: 9 };
		const image = { created: 1, model, output_format: 'svg', svg_usage, providerField: [null] };
		expect(OpenAIImagesResponseSchema.parse(image)).toStrictEqual(image);
		expect(OpenAIImagesResponseSchema.parse({ created: 1, output_format: 'gif' })).toStrictEqual({
			created: 1,
			output_format: 'gif',
		});
		const usage = {
			input_tokens: 5,
			output_tokens: 4,
			total_tokens: 9,
			input_tokens_details: { text_tokens: 5, image_tokens: 0 },
		};
		const base = { b64_json: 'AA==', background: 'opaque', created_at: 1, output_format: 'png', size: '1024x1024' };
		for (const quality of ['xhigh', 'max']) {
			const part = { ...base, type: 'image_generation.partial_image', partial_image_index: 0, quality };
			const completed = { ...base, type: 'image_generation.completed', quality, usage, model, providerField: true };
			expect(OpenAIImageGenerationStreamEventSchema.parse(part)).toStrictEqual(part);
			expect(OpenAIImageGenerationStreamEventSchema.parse(completed)).toStrictEqual(completed);
		}
	});
});
