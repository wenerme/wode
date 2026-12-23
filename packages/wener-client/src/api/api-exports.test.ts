import * as api from '@wener/client/api';
import * as anthropic from '@wener/client/api/anthropic';
import * as gemini from '@wener/client/api/gemini';
import * as generateMessage from '@wener/client/api/generate-message/schema';
import * as jina from '@wener/client/api/jina';
import * as openai from '@wener/client/api/openai';
import * as agents from '@wener/client/api/openai/agents';
import * as files from '@wener/client/api/openai/files';
import * as responses from '@wener/client/api/openai/responses';
import * as uploads from '@wener/client/api/openai/uploads';
import * as schema from '@wener/client/api/schema';
import * as sdapi from '@wener/client/api/sdapi';
import * as systemone from '@wener/client/api/systemone';
import { describe, expect, test } from 'vitest';
import manifest from '../../package.json';

const familyModules = { anthropic, gemini, jina, openai, sdapi, systemone };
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

	test.each(Object.entries(openaiResources))('%s exports the same schema instances as OpenAI', (_resource, module) => {
		expectSameExports(module, openai);
	});

	test('the neutral metadata and wire union remain independently accessible', () => {
		expectSameExports(schema, api);
		expectSameExports(generateMessage, api);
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
			...Object.keys(familyModules).map((family) => `./api/${family}`),
			...Object.keys(openaiResources).map((resource) => `./api/openai/${resource}`),
			'./api/schema',
			'./api/generate-message/schema',
			'./api/generate-message/adapter',
			'./api/generate-message/adapter/anthropic-messages',
			'./api/generate-message/adapter/gemini-generate-content',
			'./api/generate-message/adapter/openai-chat-completions',
			'./api/generate-message/adapter/openai-responses',
			'./api/server',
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
