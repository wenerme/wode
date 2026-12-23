import { describe, expect, test } from 'vitest';
import {
	GeminiCachedContentCreateRequestSchema,
	GeminiCachedContentPatchBodySchema,
	GeminiCachedContentPatchQuerySchema,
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

	test('keeps the native PATCH body flat and updateMask in the query', () => {
		for (const body of [{ ttl: '3600s' }, { expireTime: '2026-12-21T08:00:00Z' }, {}]) {
			expect(GeminiCachedContentPatchBodySchema.parse(body)).toStrictEqual(body);
		}
		expect(GeminiCachedContentPatchBodySchema.shape).not.toHaveProperty('cachedContent');
		expect(GeminiCachedContentPatchBodySchema.shape).not.toHaveProperty('updateMask');
		expect(Object.keys(GeminiCachedContentPatchQuerySchema.shape)).toEqual(['updateMask']);
		expect(GeminiCachedContentPatchQuerySchema.parse({})).toStrictEqual({});
		const query = { updateMask: 'ttl,expireTime', providerParam: 'keep' };
		expect(GeminiCachedContentPatchQuerySchema.parse(query)).toStrictEqual(query);
	});

	test('preserves body extensions without interpreting or unwrapping the retired shape', () => {
		const legacy = { cachedContent: { ttl: '3600s' }, updateMask: 'ttl', providerField: { keep: null } };
		const parsed = GeminiCachedContentPatchBodySchema.parse(legacy);
		expect(parsed).toStrictEqual(legacy);
		expect(parsed).not.toHaveProperty('ttl');
		expect(GeminiCachedContentPatchBodySchema.safeParse({ ...legacy, ttl: null }).success).toBe(false);
	});

	test('rejects invalid native PATCH body and query values', () => {
		for (const body of [null, [], { ttl: null }, { ttl: 3600 }, { expireTime: null }, { contents: 'text' }]) {
			expect(GeminiCachedContentPatchBodySchema.safeParse(body).success).toBe(false);
		}
		for (const query of [null, [], { updateMask: null }, { updateMask: 1 }, { updateMask: ['ttl'] }]) {
			expect(GeminiCachedContentPatchQuerySchema.safeParse(query).success).toBe(false);
		}
	});
});
