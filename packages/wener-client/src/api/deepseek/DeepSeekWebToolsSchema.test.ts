import { expect, test } from 'vitest';
import {
	DeepSeekWebFetchRequestSchema,
	DeepSeekWebFetchResponseSchema,
	DeepSeekWebSearchRequestSchema,
	DeepSeekWebSearchResponseSchema,
} from './index';

test('standalone Search preserves query and explicit false without copying the Kimi wire', () => {
	for (const input of [
		{ query: '  cats  ' },
		{ query: '🌐'.repeat(10_000), ori_question: null, need_content: false, extra: null },
	]) {
		expect(DeepSeekWebSearchRequestSchema.parse(input)).toStrictEqual(input);
	}
	for (const invalid of [
		{ text_query: 'cats' },
		{ query: ' ' },
		{ query: '🌐'.repeat(10_001) },
		{ query: 'cats', count: 1.5 },
	]) {
		expect(DeepSeekWebSearchRequestSchema.safeParse(invalid).success).toBe(false);
	}
});

test('standalone Search result distinguishes null, empty strings, and authority sentinel', () => {
	const result = {
		rerank_score: 2.4,
		title: 'Cats',
		url: 'https://example.test/',
		snippet: '',
		summary: '',
		content: '',
		site_name: null,
		site_icon: null,
		date: null,
		authority: -1,
		future: null,
	};
	for (const date of [null, '2026-06-01T00:00:00+00:00']) {
		const wire = { results: [{ ...result, date }] };
		expect(DeepSeekWebSearchResponseSchema.parse(wire)).toStrictEqual(wire);
	}
	const invalid = { results: [{ ...result, date: 'yesterday' }] };
	expect(DeepSeekWebSearchResponseSchema.safeParse(invalid).success).toBe(false);
});

test('standalone Fetch retains the original URL and distinct Markdown content', () => {
	const wire = { url: 'HTTPS://Example.Test:443/a?b=%2f#top' };
	expect(DeepSeekWebFetchRequestSchema.parse(wire)).toStrictEqual(wire);
	for (const url of [
		'file:///tmp/test',
		'https:///example.test',
		' https://example.test',
		'https://user@example.test/',
	]) {
		expect(DeepSeekWebFetchRequestSchema.safeParse({ url }).success).toBe(false);
	}
	const result = { title: '', content: '# Page\n', extra: null };
	expect(DeepSeekWebFetchResponseSchema.parse(result)).toStrictEqual(result);
	expect(DeepSeekWebFetchResponseSchema.safeParse({ title: '', markdown: '# Page\n' }).success).toBe(false);
});
