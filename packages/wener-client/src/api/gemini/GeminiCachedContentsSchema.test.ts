import { describe, expect, test } from 'vitest';
import {
	GeminiCachedContentCreateRequestSchema,
	GeminiCachedContentPatchBodySchema,
	GeminiCachedContentPatchQuerySchema,
	GeminiCachedContentPatchRequestSchema,
} from './GeminiCachedContentsSchema';

describe('Gemini Cached Contents schemas', () => {
	test('allows omitted or empty contents and preserves either expiration field', () => {
		const base = { model: 'models/gemini', systemInstruction: { parts: [{ text: 'cached instructions' }] } };
		for (const fields of [{ expireTime: '2026-12-21T08:00:00Z' }, { contents: [], ttl: '3600s' }, {}]) {
			const request = { ...base, ...fields };
			expect(GeminiCachedContentCreateRequestSchema.parse(request)).toStrictEqual(request);
		}
		expect(GeminiCachedContentCreateRequestSchema.safeParse({ ...base, expireTime: null }).success).toBe(false);
		expect(GeminiCachedContentCreateRequestSchema.safeParse({ contents: [] }).success).toBe(false);
	});

	test('keeps the native PATCH body separate from the query and accepts the older combined request', () => {
		const body = { ttl: '3600s', providerField: { keep: null } };
		const query = { updateMask: 'ttl' };
		const legacy = { cachedContent: body, ...query };
		expect(GeminiCachedContentPatchBodySchema.parse(body)).toStrictEqual(body);
		expect(GeminiCachedContentPatchQuerySchema.parse(query)).toStrictEqual(query);
		expect(GeminiCachedContentPatchRequestSchema.parse(body)).toStrictEqual(body);
		expect(GeminiCachedContentPatchRequestSchema.parse(legacy)).toStrictEqual(legacy);
		expect(GeminiCachedContentPatchRequestSchema.safeParse({ ttl: null }).success).toBe(false);
	});
});
