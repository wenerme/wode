import * as api from '@wener/client/api';
import * as anthropic from '@wener/client/api/anthropic';
import * as bailian from '@wener/client/api/bailian';
import * as bigmodel from '@wener/client/api/bigmodel';
import * as deepseek from '@wener/client/api/deepseek';
import * as gemini from '@wener/client/api/gemini';
import * as generateMessage from '@wener/client/api/generate-message/schema';
import * as jina from '@wener/client/api/jina';
import * as kimi from '@wener/client/api/kimi';
import * as openai from '@wener/client/api/openai';
import * as agents from '@wener/client/api/openai/agents';
import * as files from '@wener/client/api/openai/files';
import * as responses from '@wener/client/api/openai/responses';
import * as uploads from '@wener/client/api/openai/uploads';
import * as openrouter from '@wener/client/api/openrouter';
import * as schema from '@wener/client/api/schema';
import * as sdapi from '@wener/client/api/sdapi';
import * as systemone from '@wener/client/api/systemone';
import * as webAdapter from '@wener/client/api/tools/adapter';
import * as web from '@wener/client/api/tools/schema';
import { describe, expect, expectTypeOf, test } from 'vitest';
import manifest from '../../package.json';

const familyModules = { anthropic, gemini, jina, openai, sdapi, systemone };
const vendorModules = { bailian, bigmodel, deepseek, kimi, openrouter };
const openaiResources = { agents, files, responses, uploads };

function expectSameExports(module: Record<string, unknown>, root: Record<string, unknown>) {
	expect(Object.keys(module).length).toBeGreaterThan(0);
	for (const [name, value] of Object.entries(module)) {
		expect(root[name], name).toBe(value);
	}
}

describe('API protocol family exports', () => {
	test.each(Object.entries(familyModules))('%s exports the same schema instances as the root', (_family, module) => {
		expectSameExports(module, api);
	});

	test('keeps neutral web contracts and codecs in separate entry points', () => {
		expect(web.WebSearchRequestSchema.parse({ query: 'cats', offset: 0 })).toStrictEqual({ query: 'cats', offset: 0 });
		expect(webAdapter.encodeDeepSeekWebSearch({ query: 'cats' }).body).toStrictEqual({ query: 'cats' });
		for (const name of Object.keys(webAdapter)) {
			expect(web).not.toHaveProperty(name);
			expect(api).not.toHaveProperty(name);
		}
		expect(api).not.toHaveProperty('WebSearchRequestSchema');
	});

	test.each(Object.entries(openaiResources))('%s exports the same schema instances as OpenAI', (_resource, module) => {
		expectSameExports(module, openai);
	});

	test('the neutral metadata and wire union remain independently accessible', () => {
		const { ApiServiceType, ServiceType, parseServiceType, getDefaultServiceType, ...legacy } = schema;
		expectSameExports(legacy, api);
		expectTypeOf<api.ApiEndpointDef>().toEqualTypeOf<schema.ApiEndpointDef>();
		expectSameExports(generateMessage, api);
		expect(ApiServiceType.OpenRouter).toBe('openrouter');
		expect(schema.getDefaultServiceType(schema.ApiType.DeepSeekWebSearch)).toBe(ServiceType.WebSearch);
		expect(parseServiceType(' WEB-SEARCH ')).toBeUndefined();
		for (const key of ['ApiServiceType', 'ServiceType', 'parseServiceType', 'getDefaultServiceType']) {
			expect(api).not.toHaveProperty(key);
		}
	});

	test.each(Object.entries(vendorModules))(
		'%s wire schemas stay out of the root and base families',
		(_vendor, module) => {
			expect(Object.keys(module).length).toBeGreaterThan(0);
			for (const key of Object.keys(module)) {
				expect(api).not.toHaveProperty(key);
				for (const family of Object.values(familyModules)) expect(family).not.toHaveProperty(key);
			}
		},
	);

	test('vendor wire types and service metadata are subpath-only, including type-only imports', () => {
		expectTypeOf<api.ApiTypeDef>().toEqualTypeOf<schema.ApiTypeDef>();
		// @ts-expect-error service identity is deliberately not a legacy protocol export.
		expectTypeOf<api.ServiceType>();
		// @ts-expect-error hosted service identity belongs to the metadata entry only.
		expectTypeOf<api.ApiServiceType>();
		// @ts-expect-error vendor wire types are deliberately not root exports.
		expectTypeOf<api.DeepSeekWebSearchRequest>();
		// @ts-expect-error BigModel types belong to /api/bigmodel.
		expectTypeOf<api.BigModelReaderResponse>();
		// @ts-expect-error Kimi types belong to /api/kimi.
		expectTypeOf<api.KimiWebFetchResponse>();
		// @ts-expect-error Bailian types belong to /api/bailian.
		expectTypeOf<api.BailianResponsesWebTool>();
		// @ts-expect-error OpenRouter types belong to /api/openrouter.
		expectTypeOf<api.OpenRouterChatCompletionsRequest>();
		// @ts-expect-error OpenRouter types do not belong to the OpenAI family.
		expectTypeOf<openai.OpenRouterChatCompletionsRequest>();
		expectTypeOf<schema.ApiServiceType>().toEqualTypeOf<'bailian' | 'bigmodel' | 'deepseek' | 'kimi' | 'openrouter'>();
		expectTypeOf<deepseek.DeepSeekWebSearchRequest>().toHaveProperty('query').toEqualTypeOf<string>();
		expectTypeOf<bigmodel.BigModelReaderResponse>().toHaveProperty('reader_result');
		expectTypeOf<kimi.KimiWebFetchResponse>().toHaveProperty('markdown').toEqualTypeOf<string>();
		expectTypeOf<bailian.BailianResponsesWebTool>()
			.toHaveProperty('type')
			.toEqualTypeOf<'web_search' | 'web_extractor'>();
		expectTypeOf<openrouter.OpenRouterChatCompletionsRequest['models']>().toEqualTypeOf<string[] | undefined>();
	});

	test('identifies a hosted service independently of a wire protocol or path', () => {
		expect(Object.values(schema.ApiServiceType).sort()).toEqual(Object.keys(vendorModules).sort());
		expect(Object.isFrozen(schema.ApiServiceType)).toBe(true);
		expect(schema.parseApiTypeFromEndpoint('/v1/chat/completions', 'POST')).toBe(schema.ApiType.OpenAIChatCompletions);
		expect(schema.parseApiTypeFromEndpoint('/v1/tools/search', 'POST')).toBeUndefined();
		expect(deepseek.DeepSeekWebSearchRequestSchema.safeParse({ text_query: 'test' }).success).toBe(false);
		expect(kimi.KimiWebSearchRequestSchema.safeParse({ query: 'test' }).success).toBe(false);
	});

	test('OpenRouter uses the Chat protocol but has its own model selection contract', () => {
		expect(schema.ApiServiceType.OpenRouter).toBe('openrouter');
		const path = 'https://openrouter.ai/api/v1/chat/completions';
		expect(schema.parseApiTypeFromEndpoint(path, 'POST')).toBe(schema.ApiType.OpenAIChatCompletions);
		const request = { messages: [{ role: 'user', content: 'Hello' }] };
		expect(openrouter.OpenRouterChatCompletionsRequestSchema.parse(request)).toStrictEqual(request);
		expect(openai.OpenAIChatCompletionsRequestSchema.safeParse(request).success).toBe(false);
	});

	test('exports only the native Gemini Cached Contents PATCH schemas', () => {
		expect(api.GeminiCachedContentPatchBodySchema).toBe(gemini.GeminiCachedContentPatchBodySchema);
		expect(api.GeminiCachedContentPatchQuerySchema).toBe(gemini.GeminiCachedContentPatchQuerySchema);
		expect(api).not.toHaveProperty('GeminiCachedContentPatchRequestSchema');
		expect(gemini).not.toHaveProperty('GeminiCachedContentPatchRequestSchema');
	});

	test('source and publish exports expose only the explicit protocol entry points', () => {
		const entries = [
			'./api',
			'./api/ark',
			'./api/kling',
			'./api/generate-image/schema',
			'./api/generate-image/adapter',
			'./api/generate-video/schema',
			'./api/generate-video/adapter',
			...Object.keys(familyModules).map((family) => `./api/${family}`),
			...Object.keys(vendorModules).map((vendor) => `./api/${vendor}`),
			...Object.keys(openaiResources).map((resource) => `./api/openai/${resource}`),
			'./api/schema',
			'./api/generate-message/schema',
			'./api/generate-message/adapter',
			'./api/generate-message/adapter/anthropic-messages',
			'./api/generate-message/adapter/gemini-generate-content',
			'./api/generate-message/adapter/openai-chat-completions',
			'./api/generate-message/adapter/openai-responses',
			'./api/server',
			'./api/tools/adapter',
			'./api/tools/schema',
		];
		const apiKeys = (exports: object) =>
			Object.keys(exports).filter((key) => key === './api' || key.startsWith('./api/'));
		expect(apiKeys(manifest.exports).sort()).toEqual(entries.sort());
		expect(apiKeys(manifest.publishConfig.exports).sort()).toEqual(entries);
		for (const entry of entries) {
			const suffix = entry.slice(2);
			expect(manifest.exports).toHaveProperty([entry], `./src/${suffix}/index.ts`);
			expect(manifest.publishConfig.exports).toHaveProperty([entry], {
				types: `./src/${suffix}/index.ts`,
				default: `./lib/${suffix}/index.js`,
			});
		}
	});
});
