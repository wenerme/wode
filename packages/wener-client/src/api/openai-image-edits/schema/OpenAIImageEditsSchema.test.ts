import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import official from '../../../../tests/api-schema-inclusion/oracles/openai.json';
import {
	OpenAIImageEditStreamEventSchema,
	OpenAIImageEditsMultipartRequestSchema,
	OpenAIImageEditsRequestSchema,
	OpenAIImageEditsResponseSchema,
} from './OpenAIImageEditsSchema';

describe('OpenAI Image Edits schemas', () => {
	test('解析JSON图片引用编辑请求', () => {
		expect(
			OpenAIImageEditsRequestSchema.parse({
				model: 'gpt-image-2',
				prompt: 'Add a watercolor effect',
				images: [{ image_url: 'https://example.test/image.png' }],
				mask: { file_id: 'file-mask' },
			}),
		).toMatchObject({ model: 'gpt-image-2', images: [{ image_url: 'https://example.test/image.png' }] });
		expect(
			OpenAIImageEditsRequestSchema.safeParse({
				prompt: 'Model is optional',
				images: [{ file_id: 'file-image' }],
			}).success,
		).toBe(true);
	});

	test('JSON编辑请求保留可空参数，不转换数值或布尔字段', () => {
		const validate = new Ajv2020({ strict: false, validateFormats: false }).compile({
			$defs: official.$defs,
			$ref: '#/$defs/EditImageBodyJsonParam',
		});
		const value = {
			prompt: 'Edit',
			images: [{ file_id: 'file-1' }],
			model: null,
			background: null,
			input_fidelity: null,
			moderation: null,
			n: null,
			output_compression: null,
			output_format: null,
			partial_images: null,
			quality: null,
			size: null,
			stream: null,
			extra: { keep: true },
		};
		expect(validate(value)).toBe(true);
		expect(OpenAIImageEditsRequestSchema.parse(value)).toEqual(value);
		for (const quality of ['xhigh', 'max']) {
			expect(validate({ ...value, quality })).toBe(true);
			expect(OpenAIImageEditsRequestSchema.parse({ ...value, quality })).toEqual({ ...value, quality });
		}
		const emptyId = { ...value, images: [{ file_id: '' }] };
		expect(validate(emptyId)).toBe(true);
		expect(OpenAIImageEditsRequestSchema.parse(emptyId)).toEqual(emptyId);
		for (const images of [[{}], [{ file_id: 'file-1', image_url: 'https://example.test/image.png' }]]) {
			expect(validate({ ...value, images })).toBe(false);
			expect(OpenAIImageEditsRequestSchema.safeParse({ ...value, images }).success).toBe(false);
		}
		expect(OpenAIImageEditsRequestSchema.safeParse({ ...value, n: '2' }).success).toBe(false);
		expect(OpenAIImageEditsRequestSchema.safeParse({ ...value, stream: 'false' }).success).toBe(false);
	});

	test('continues a stored JSON edit and preserves opaque edit state without injecting defaults', () => {
		// Official v7.80.0...v7.82.1 OpenAPI diff: EditImageBodyJsonParam, previous_request_id,
		// ImageEditStore and encrypted_edit_state. Project the changed wire constraints onto
		// the existing official oracle, not from the local Zod schema.
		const previous = official.$defs.EditImageBodyJsonParam;
		const validate = new Ajv2020({ strict: false, validateFormats: false }).compile({
			...previous,
			$defs: official.$defs,
			properties: {
				...previous.properties,
				previous_request_id: { type: 'string', minLength: 1, maxLength: 128 },
				store: { type: 'boolean' },
				encrypted_edit_state: { type: 'string', maxLength: 33_555_456 },
			},
			required: ['prompt'],
			if: { required: ['previous_request_id'] },
			else: { required: ['images'] },
		});
		const stored = { prompt: 'Continue', previous_request_id: 'req_123', store: false, providerField: null };
		const reference = {
			prompt: 'Edit',
			images: [{ image_url: 'data:image/png;base64,AA==' }],
			encrypted_edit_state: 'opaque-state',
			store: true,
		};
		for (const input of [
			stored,
			reference,
			{ ...stored, previous_request_id: 'r'.repeat(128), images: reference.images },
		]) {
			expect(validate(input)).toBe(true);
			expect(OpenAIImageEditsRequestSchema.parse(input)).toStrictEqual(input);
		}
		for (const input of [
			{ prompt: 'Missing input' },
			{ ...stored, previous_request_id: '' },
			{ ...stored, previous_request_id: 'r'.repeat(129) },
			{ ...reference, previous_request_id: null },
			{ ...stored, images: [] },
			{ ...stored, store: 'false' },
			{ ...stored, store: null },
			{ ...reference, encrypted_edit_state: null },
		]) {
			expect(validate(input)).toBe(false);
			expect(OpenAIImageEditsRequestSchema.safeParse(input).success).toBe(false);
		}
		const generatedSchema = z.toJSONSchema(OpenAIImageEditsRequestSchema);
		expect(generatedSchema.properties?.encrypted_edit_state).toMatchObject({ type: 'string', maxLength: 33_555_456 });
		expect(z.toJSONSchema(OpenAIImageEditsMultipartRequestSchema.shape.encrypted_edit_state)).toMatchObject({
			type: 'string',
			maxLength: 33_555_456,
		});
		const generated = new Ajv2020({ strict: false, validateFormats: false }).compile(generatedSchema);
		expect(generated(stored)).toBe(true);
		expect(generated(reference)).toBe(true);
		expect(generated({ prompt: 'Missing input' })).toBe(false);
	});

	test('解析multipart文件和字符串参数', () => {
		const image = new File([new Uint8Array([1, 2, 3])], 'source.png', { type: 'image/png' });
		const parsed = OpenAIImageEditsMultipartRequestSchema.parse({
			model: 'gpt-image-2',
			prompt: 'Edit image',
			image,
			n: '2',
			stream: 'false',
		});
		expect(parsed).toMatchObject({ model: 'gpt-image-2', n: 2, stream: false });
		expect(parsed.image).toBe(image);
	});

	test('retains optional multipart image sources and raw form continuation options', () => {
		const references = { prompt: 'Edit image', images: [{ file_id: 'file-image' }], encrypted_edit_state: 'opaque' };
		expect(OpenAIImageEditsMultipartRequestSchema.parse(references)).toStrictEqual(references);
		const form = { prompt: 'Continue', previous_request_id: 'req_123', store: 'false' };
		expect(OpenAIImageEditsMultipartRequestSchema.parse(form)).toStrictEqual(form);
		expect(OpenAIImageEditsMultipartRequestSchema.parse({ ...form, store: true })).toStrictEqual({
			...form,
			store: true,
		});
		expect(OpenAIImageEditsMultipartRequestSchema.safeParse({ ...references, images: [{}] }).success).toBe(false);
		expect(OpenAIImageEditsMultipartRequestSchema.safeParse({ ...form, store: 'invalid' }).success).toBe(false);
	});

	test('retains encrypted state on non-streaming edit images', () => {
		const response = {
			created: 1,
			data: [{ b64_json: 'AA==', encrypted_edit_state: 'opaque-state', providerField: null }],
		};
		expect(OpenAIImageEditsResponseSchema.parse(response)).toStrictEqual(response);
		expect(
			OpenAIImageEditsResponseSchema.safeParse({ created: 1, data: [{ encrypted_edit_state: null }] }).success,
		).toBe(false);
	});

	test('preserves quality and model metadata on image edit stream events', () => {
		const base = { b64_json: 'AA==', background: 'opaque', created_at: 1, output_format: 'png', size: '1024x1024' };
		const partial = { ...base, type: 'image_edit.partial_image', partial_image_index: 0, quality: 'xhigh' };
		const completed = {
			...base,
			type: 'image_edit.completed',
			quality: 'max',
			model: 'gpt-image-2-2026-04-21',
			usage: {
				input_tokens: 20,
				output_tokens: 10,
				total_tokens: 30,
				input_tokens_details: { image_tokens: 15, text_tokens: 5 },
			},
		};
		expect(OpenAIImageEditStreamEventSchema.parse(partial)).toStrictEqual(partial);
		expect(OpenAIImageEditStreamEventSchema.parse(completed)).toStrictEqual(completed);
	});
});
