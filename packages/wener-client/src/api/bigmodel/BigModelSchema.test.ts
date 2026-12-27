import { expect, test } from 'vitest';
import {
	BigModelReaderRequestSchema,
	BigModelReaderResponseSchema,
	BigModelWebSearchRequestSchema,
	BigModelWebSearchResponseSchema,
} from './index';

test('standalone Web Search preserves native options and Sogou count limits', () => {
	const wire = { search_query: '  cats  ', search_engine: 'search_std', search_intent: false, unknown: null };
	expect(BigModelWebSearchRequestSchema.parse(wire)).toStrictEqual(wire);
	for (const count of [5, 10, 15, 20, 30, 40, 50]) {
		const parsed = BigModelWebSearchRequestSchema.safeParse({ ...wire, search_engine: 'search_pro_sogou', count });
		expect(parsed.success).toBe(count % 10 === 0);
	}
	const result = { search_result: [{ link: 'https://example.test/', refer: 'ref_1', extra: false }, {}] };
	expect(BigModelWebSearchResponseSchema.parse(result)).toStrictEqual(result);
});

test('Reader preserves optional switches and partial nested result wire', () => {
	const request = { url: 'https://example.test/', retain_images: false, return_format: 'markdown', extension: [] };
	expect(BigModelReaderRequestSchema.parse(request)).toStrictEqual(request);
	const result = {
		reader_result: {
			external: { stylesheet: { 'https://example.test/a.css': { type: 'text/css', ext: null } } },
			metadata: { 'format-detection': 'telephone=no' },
		},
	};
	expect(BigModelReaderResponseSchema.parse(result)).toStrictEqual(result);
	expect(BigModelReaderRequestSchema.safeParse({ ...request, retain_images: 'false' }).success).toBe(false);
});
