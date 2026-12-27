import { describe, expect, expectTypeOf, it } from 'vitest';
import { ApiHttpMethod, getApiEndpointDefs, parseApiEndpoint, parseApiTypeFromEndpoint } from './ApiEndpointDef';
import { ApiType } from './ApiType';
import {
	ApiFamily,
	type ApiTypeDef,
	ApiTypeDefs,
	getApiTypeDef,
	getDefaultServiceType,
	ModelCapability,
} from './ApiTypeDef';
import { parseServiceType, ServiceType } from './ServiceType';

const mappings = [
	['openai-agents', 'openai', null],
	['openai-chat-completions', 'openai', 'message-generation'],
	['openai-completions', 'openai', 'text-completion'],
	['openai-responses', 'openai', 'message-generation'],
	['openai-response-compact', 'openai', 'message-generation'],
	['openai-models', 'openai', null],
	['openai-embeddings', 'openai', 'embedding'],
	['openai-image-generations', 'openai', 'image-generation'],
	['openai-image-edits', 'openai', 'image-editing'],
	['openai-files', 'openai', null],
	['openai-uploads', 'openai', null],
	['openai-batches', 'openai', null],
	['openai-audio-speech', 'openai', 'audio-generation'],
	['openai-audio-transcriptions', 'openai', 'audio-transcription'],
	['sdapi-txt2img', 'sdapi', 'image-generation'],
	['sdapi-img2img', 'sdapi', 'image-editing'],
	['jina-rerank', 'jina', 'reranking'],
	['anthropic-messages', 'anthropic', 'message-generation'],
	['anthropic-messages-count-tokens', 'anthropic', 'token-counting'],
	['anthropic-messages-batches', 'anthropic', null],
	['openai-responses-input-tokens', 'openai', 'token-counting'],
	['bedrock-converse', 'bedrock', 'message-generation'],
	['bedrock-invoke', 'bedrock', 'message-generation'],
	['google-generative-ai', 'google', 'message-generation'],
	['google-generative-ai-live', 'google', 'realtime-conversation'],
	['google-generative-ai-embeddings', 'google', 'embedding'],
	['google-generative-ai-count-tokens', 'google', 'token-counting'],
	['google-generative-ai-cached-contents', 'google', null],
	['google-vertex', 'google', 'message-generation'],
	['google-vertex-anthropic-messages', 'anthropic', 'message-generation'],
	['google-vertex-anthropic-messages-count-tokens', 'anthropic', 'token-counting'],
	['systemone-decision', 'systemone', 'decision'],
	['deepseek-web-search', 'deepseek', null],
	['deepseek-web-fetch', 'deepseek', null],
	['bigmodel-web-search', 'bigmodel', null],
	['bigmodel-reader', 'bigmodel', null],
	['kimi-web-search', 'kimi', null],
	['kimi-web-search-pro', 'kimi', null],
	['kimi-web-fetch', 'kimi', null],
	['exa-search', 'exa', null],
	['exa-contents', 'exa', null],
	['jina-reader', 'jina', null],
	['kling-text-to-video', 'kling', null],
	['kling-image-to-video', 'kling', null],
	['kling-tasks', 'kling', null],
	['ark-image-generation', 'ark', 'image-generation'],
	['ark-video-generation', 'ark', null],
	['ark-video-task', 'ark', null],
] as const;

describe('ApiTypeDef', () => {
	it('拒绝删除 sessions 集合', () => {
		expect(parseApiEndpoint('/v1/agents/sessions', ApiHttpMethod.DELETE)).toBeUndefined();
	});
	it.each(['automations', 'environments', 'history_stores', 'memory_stores'])(
		'不把 Agents 的 %s 集合当成 Agent ID',
		(collection) => {
			expect(parseApiEndpoint(`/gateway/v1/agents/${collection}`, ApiHttpMethod.GET)).toBeUndefined();
			expect(parseApiEndpoint(`/agents/${collection}`, ApiHttpMethod.POST)).toBeUndefined();
		},
	);
	it.each([
		'/v1/agents/environments/env_1/files',
		'/gateway/v1/agents/environments/env_1/files/file_1/content',
		'/proxy/agents/environments/env_1/files',
		'https://api.example.test/gateway/v1/agents/environ%6dents/env_1/files?limit=10',
	])('不把未建模的 Agents 子路由 %s 识别为 Files', (path) => {
		for (const method of [ApiHttpMethod.GET, ApiHttpMethod.POST]) {
			expect(parseApiEndpoint(path, method)).toBeUndefined();
		}
	});
	it('优先匹配完整端点，方法不匹配时不转向短后缀', () => {
		expect(parseApiEndpoint('/gateway/v1/files', ApiHttpMethod.GET)).toMatchObject({
			type: ApiType.OpenAIFiles,
			operation: 'files',
			version: 'v1',
			prefix: 'gateway',
		});
		expect(parseApiEndpoint('/v1/files/agents', ApiHttpMethod.GET)).toMatchObject({
			type: ApiType.OpenAIFiles,
			operation: 'files/retrieve',
			version: 'v1',
			prefix: '',
		});
		expect(parseApiEndpoint('/v1/agents/files', ApiHttpMethod.PATCH)).toBeUndefined();
		expect(parseApiEndpoint('/proxy/openai/agents/files', ApiHttpMethod.POST)).toMatchObject({
			type: ApiType.OpenAIAgents,
			operation: 'agents/detail',
			version: '',
			prefix: 'proxy/openai',
		});
	});
	it.each([
		['agents', 'agents', ['GET', 'POST']],
		['agents/a1', 'agents/detail', ['GET', 'POST', 'DELETE']],
		['agents/sessions', 'agents/sessions', ['GET', 'POST']],
		['agents/sessions/s1', 'agents/sessions/detail', ['GET', 'POST', 'DELETE']],
		['agents/sessions/s1/events', 'agents/sessions/events', ['GET', 'POST']],
		['agents/sessions/s1/outcomes/o1/evaluations', 'agents/sessions/outcomes/evaluations', ['GET']],
		['agents/sessions/s1/outcomes/o1/evaluations/e1', 'agents/sessions/outcomes/evaluations/detail', ['GET']],
	] as const)('登记 Managed Agents %s', (path, operation, methods) => {
		expect(getApiEndpointDefs(ApiType.OpenAIAgents).find((def) => def.operation === operation)?.methods).toEqual(
			methods,
		);
		for (const method of methods) {
			expect(parseApiEndpoint(`/v1/${path}`, method)).toMatchObject({ type: ApiType.OpenAIAgents, operation });
		}
	});
	it('拒绝错误方法及相近的 outcome evaluation 路径', () => {
		const root = '/v1/agents/sessions/s1/outcomes/o1';
		expect(parseApiEndpoint(`${root}/evaluations`, ApiHttpMethod.POST)).toBeUndefined();
		expect(parseApiEndpoint(`${root}/evaluations/e1`, ApiHttpMethod.DELETE)).toBeUndefined();
		expect(parseApiEndpoint(`${root}/evaluation/e1`, ApiHttpMethod.GET)).toBeUndefined();
	});
	it('完整覆盖规范类型且不包含别名', () => {
		const canonical = Object.values(ApiType).filter((value): value is ApiType => value !== null);
		expect(Object.keys(ApiTypeDefs).sort()).toEqual([...canonical].sort());
		expect(mappings.map(([type]) => type).sort()).toEqual([...canonical].sort());
		for (const type of canonical) {
			expect(getApiTypeDef(type)).toBe(ApiTypeDefs[type]);
			expect(ApiTypeDefs[type].title).toMatch(/^[A-Za-z][A-Za-z ]*$/);
		}
	});

	it.each(mappings)('%s 的家族与能力匹配定义', (type, family, capability) => {
		expect(getApiTypeDef(type)).toMatchObject({ type, family, capability });
	});

	it('家族与能力枚举值保持稳定', () => {
		expect(Object.values(ApiFamily)).toEqual([
			'openai',
			'anthropic',
			'bedrock',
			'google',
			'jina',
			'systemone',
			'sdapi',
			'deepseek',
			'bigmodel',
			'kimi',
			'exa',
			'kling',
			'ark',
		]);
		expect(Object.values(ModelCapability)).toEqual([
			'message-generation',
			'text-completion',
			'embedding',
			'image-generation',
			'image-editing',
			'reranking',
			'token-counting',
			'decision',
			'audio-generation',
			'audio-transcription',
			'realtime-conversation',
		]);
	});

	it.each([
		'',
		' ',
		'unknown',
		'jev-decision',
		'rerank',
		'responses',
		'openai',
		'openai-chat',
		'OpenAIChatCompletions',
		'OPENAI-CHAT-COMPLETIONS',
		' openai-chat-completions',
		'openai-chat-completions ',
		'openai-chat-completions\n',
		'bedrock-converse-stream',
		'bedrock-invoke-stream',
		'BedrockConverseStream',
		'BEDROCK-CONVERSE-STREAM',
		'bedrock-converse-stream ',
		'constructor',
		'toString',
		'__proto__',
	])('拒绝非精确输入与历史别名 %j', (value) => {
		expect(getApiTypeDef(value)).toBeUndefined();
	});

	it('冻结枚举、注册表及所有定义', () => {
		for (const value of [ApiFamily, ModelCapability, ApiTypeDefs, ...Object.values(ApiTypeDefs)]) {
			expect(Object.isFrozen(value)).toBe(true);
		}
		expect(Reflect.set(ApiTypeDefs, ApiType.JinaRerank, null)).toBe(false);
		expect(Reflect.set(ApiTypeDefs[ApiType.JinaRerank], 'title', 'Changed')).toBe(false);
		expect(ApiTypeDefs[ApiType.JinaRerank].title).toBe('Jina Rerank');
	});

	it('为协议类型登记规范 endpoint path', () => {
		expect(getApiEndpointDefs(ApiType.OpenAIResponses)).toEqual([
			expect.objectContaining({
				type: ApiType.OpenAIResponses,
				path: '/{version}/responses',
				operation: 'responses',
				methods: [ApiHttpMethod.POST],
			}),
		]);
		expect(ApiTypeDefs[ApiType.OpenAIResponses].endpoints).toEqual(getApiEndpointDefs(ApiType.OpenAIResponses));
	});

	it.each([
		[
			'https://api.example.test/proxy/v1/responses?stream=true',
			{ type: ApiType.OpenAIResponses, version: 'v1', prefix: 'proxy', operation: 'responses', model: '' },
		],
		[
			'example.com/openai/chat/completions',
			{ type: ApiType.OpenAIChatCompletions, version: '', prefix: 'openai', operation: 'chat/completions', model: '' },
		],
		[
			'/api/openai/v1/models/gpt%2F4o-mini',
			{
				type: ApiType.OpenAIModels,
				version: 'v1',
				prefix: 'api/openai',
				operation: 'models/retrieve',
				model: 'gpt/4o-mini',
			},
		],
		[
			'/v1/models/gemini-2.5-pro:generateContent',
			{
				type: ApiType.GoogleGenerativeAI,
				version: 'v1',
				prefix: '',
				operation: 'generateContent',
				model: 'gemini-2.5-pro',
			},
		],
		[
			'/v1/projects/p/locations/us-central1/publishers/google/models/gemini-2.5-pro:streamGenerateContent',
			{
				type: ApiType.GoogleVertex,
				version: 'v1',
				prefix: '',
				operation: 'streamGenerateContent',
				model: 'gemini-2.5-pro',
			},
		],
		[
			'/model/anthropic.claude-3-5-sonnet/converse-stream',
			{
				type: ApiType.BedrockConverse,
				version: '',
				prefix: '',
				operation: 'converse-stream',
				model: 'anthropic.claude-3-5-sonnet',
			},
		],
		[
			'https://sd.example.test/sdapi/v1/txt2img?model=local/flux',
			{ type: ApiType.SDAPITxt2Img, version: 'v1', prefix: 'sdapi', operation: 'txt2img', model: '' },
		],
		[
			'https://api.jina.ai/v1/rerank',
			{ type: ApiType.JinaRerank, version: 'v1', prefix: '', operation: 'rerank', model: '' },
		],
	] as const)('解析 endpoint %s', (input, expected) => {
		expect(parseApiEndpoint(input)).toMatchObject(expected);
		expect(parseApiTypeFromEndpoint(input)).toBe(expected.type);
	});

	it('根据 HTTP method 区分 batch operation', () => {
		expect(parseApiEndpoint('/v1/batches', ApiHttpMethod.POST)).toMatchObject({
			type: ApiType.OpenAIBatches,
			operation: 'batches/create',
		});
		expect(parseApiEndpoint('/v1/batches', ApiHttpMethod.GET)).toMatchObject({
			type: ApiType.OpenAIBatches,
			operation: 'batches/list',
		});
		expect(parseApiEndpoint('/v1/messages/batches', ApiHttpMethod.POST)).toMatchObject({
			type: ApiType.AnthropicMessagesBatches,
			operation: 'messages/batches/create',
		});
		expect(parseApiEndpoint('/gateway/messages/batches', ApiHttpMethod.GET)).toMatchObject({
			type: ApiType.AnthropicMessagesBatches,
			operation: 'messages/batches/list',
			prefix: 'gateway',
		});
	});

	it('识别 Gemini Live 的 WebSocket 握手而非普通生成请求', () => {
		const service = 'google.ai.generativelanguage.v1beta.GenerativeService';
		const path = `/gateway/ws/${service}.BidiGenerateContent`;
		const url = `wss://generativelanguage.googleapis.com${path}?key=example`;
		expect(parseApiEndpoint(url, ApiHttpMethod.GET)).toEqual({
			raw: path,
			type: ApiType.GoogleGenerativeAILive,
			version: 'v1beta',
			prefix: 'gateway',
			model: '',
			operation: 'BidiGenerateContent',
			transport: 'websocket',
		});
		expect(
			parseApiEndpoint('/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained'),
		).toMatchObject({ version: 'v1alpha', operation: 'BidiGenerateContentConstrained', transport: 'websocket' });
		expect(getApiEndpointDefs(ApiType.GoogleGenerativeAILive)).toHaveLength(2);
		expect(parseApiEndpoint(url, ApiHttpMethod.POST)).toBeUndefined();
		expect(parseApiEndpoint(`${path}Extra`, ApiHttpMethod.GET)).toBeUndefined();
		expect(parseApiEndpoint(`/${service}.BidiGenerateContent`, ApiHttpMethod.GET)).toBeUndefined();
	});

	it('拒绝未登记或 method 不匹配的 endpoint', () => {
		expect(parseApiEndpoint('/v1/unknown', ApiHttpMethod.POST)).toBeUndefined();
		expect(parseApiEndpoint('/v1/responses', ApiHttpMethod.GET)).toBeUndefined();
	});
});

describe('service classification', () => {
	it('recognizes exactly the eighteen canonical service strings', () => {
		const expected = [
			'message-generation',
			'text-completion',
			'embedding',
			'reranking',
			'token-counting',
			'decision',
			'image-generation',
			'image-editing',
			'video-generation',
			'text-to-speech',
			'speech-to-text',
			'audio-translation',
			'audio-generation',
			'music-generation',
			'voice-cloning',
			'web-search',
			'web-fetch',
			'content-moderation',
		];
		expect(Object.values(ServiceType)).toEqual(expected);
		expect(new Set(Object.values(ServiceType)).size).toBe(18);
		expect(Object.isFrozen(ServiceType)).toBe(true);
		for (const value of expected) {
			expect(parseServiceType(value)).toBe(value);
			for (const invalid of [value.toUpperCase(), ` ${value}`, `${value} `])
				expect(parseServiceType(invalid)).toBeUndefined();
		}
		for (const invalid of ['', 'search', 'tasks', 'constructor', '__proto__'])
			expect(parseServiceType(invalid)).toBeUndefined();
	});

	it('assigns one explicit classification to every registered API, independently of capability', () => {
		const groups = {
			'message-generation': [
				'openai-chat-completions',
				'openai-responses',
				'anthropic-messages',
				'bedrock-converse',
				'google-generative-ai',
				'google-vertex',
				'google-vertex-anthropic-messages',
			],
			'text-completion': ['openai-completions'],
			embedding: ['openai-embeddings', 'google-generative-ai-embeddings'],
			reranking: ['jina-rerank'],
			'token-counting': [
				'openai-responses-input-tokens',
				'anthropic-messages-count-tokens',
				'google-generative-ai-count-tokens',
				'google-vertex-anthropic-messages-count-tokens',
			],
			decision: ['systemone-decision'],
			'image-generation': ['openai-image-generations', 'sdapi-txt2img', 'ark-image-generation'],
			'image-editing': ['openai-image-edits', 'sdapi-img2img'],
			'video-generation': ['kling-text-to-video', 'kling-image-to-video', 'ark-video-generation'],
			'text-to-speech': ['openai-audio-speech'],
			'speech-to-text': ['openai-audio-transcriptions'],
			'web-search': [
				'deepseek-web-search',
				'bigmodel-web-search',
				'exa-search',
				'kimi-web-search',
				'kimi-web-search-pro',
			],
			'web-fetch': ['deepseek-web-fetch', 'bigmodel-reader', 'exa-contents', 'jina-reader', 'kimi-web-fetch'],
		};
		const neither = [
			'openai-agents',
			'openai-response-compact',
			'openai-models',
			'openai-files',
			'openai-uploads',
			'openai-batches',
			'anthropic-messages-batches',
			'bedrock-invoke',
			'google-generative-ai-live',
			'google-generative-ai-cached-contents',
			'kling-tasks',
			'ark-video-task',
		];
		expect([...Object.values(groups).flat(), ...neither].sort()).toEqual(Object.values(ApiType).sort());
		for (const [type, values] of Object.entries(groups)) {
			for (const value of values) expect(getDefaultServiceType(value)).toBe(type);
		}
		for (const value of neither) expect(getDefaultServiceType(value)).toBeNull();
		expect(getDefaultServiceType('unknown')).toBeUndefined();
		const old: ApiTypeDef = {
			type: ApiType.OpenAIModels,
			title: 'Models',
			family: ApiFamily.OpenAI,
			capability: null,
			endpoints: [],
		};
		expect(old.serviceType).toBeUndefined();
		expectTypeOf(ApiTypeDefs[ApiType.OpenAIModels].serviceType).toEqualTypeOf<ServiceType | null>();
		expectTypeOf(getApiTypeDef(ApiType.OpenAIModels)?.serviceType).toEqualTypeOf<ServiceType | null | undefined>();
	});
});

describe('scoped native endpoint lookup', () => {
	it.each([
		['https://api.deepseek.com/v1/tools/search', 'POST', ApiType.DeepSeekWebSearch],
		['https://api.deepseek.com/v1/tools/fetch', 'POST', ApiType.DeepSeekWebFetch],
		['https://api.moonshot.cn/v1/tools/search', 'POST', ApiType.KimiWebSearch],
		['https://api.moonshot.cn/v1/tools/search_pro', 'POST', ApiType.KimiWebSearchPro],
		['https://api.moonshot.cn/v1/tools/fetch', 'POST', ApiType.KimiWebFetch],
		['https://open.bigmodel.cn/api/paas/v4/web_search', 'POST', ApiType.BigModelWebSearch],
		['https://open.bigmodel.cn/api/paas/v4/reader', 'POST', ApiType.BigModelReader],
		['https://api.exa.ai/search', 'POST', ApiType.ExaSearch],
		['https://api.exa.ai/contents', 'POST', ApiType.ExaContents],
		['https://r.jina.ai/https://site.example/path', 'GET', ApiType.JinaReader],
		['https://api-singapore.klingai.com/tasks?task_ids=1', 'GET', ApiType.KlingTasks],
		['https://api-singapore.klingai.com/text-to-video/kling-4.0', 'POST', ApiType.KlingTextToVideo],
		['https://api-singapore.klingai.com/image-to-video/kling-4.0', 'POST', ApiType.KlingImageToVideo],
		['https://ark.cn-beijing.volces.com/api/v3/images/generations', 'POST', ApiType.ArkImageGeneration],
		['https://ark.ap-southeast.bytepluses.com/api/v3/contents/generations/tasks', 'POST', ApiType.ArkVideoGeneration],
		['https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks/cgt-1', 'GET', ApiType.ArkVideoTask],
	] as const)('identifies %s only for the documented method', (url, method, type) => {
		expect(parseApiTypeFromEndpoint(url, method)).toBe(type);
		expect(parseApiTypeFromEndpoint(url, method === 'GET' ? 'POST' : 'GET')).toBeUndefined();
		expect(parseApiTypeFromEndpoint(url)).toBeUndefined();
	});

	it('does not guess a vendor from a pathname or use a legacy OpenAI suffix for Ark', () => {
		for (const path of [
			'/tools/search',
			'/v1/tools/search',
			'https://example.test/v1/tools/search',
			'/api/v3/images/generations/',
			'/api/v3/images/generations',
		]) {
			expect(parseApiTypeFromEndpoint(path, 'POST')).toBeUndefined();
		}
		expect(parseApiTypeFromEndpoint('/tasks', 'GET')).toBeUndefined();
		expect(parseApiTypeFromEndpoint('/tasks', 'GET', { family: ApiFamily.Kling })).toBe(ApiType.KlingTasks);
		const deepseek = { apiType: ApiType.DeepSeekWebSearch };
		const kimi = { family: ApiFamily.Kimi };
		expect(parseApiTypeFromEndpoint('/v1/tools/search', 'POST', kimi)).toBe(ApiType.KimiWebSearch);
		expect(parseApiTypeFromEndpoint('/v1/tools/search', 'POST', deepseek)).toBe(ApiType.DeepSeekWebSearch);
		expect(parseApiTypeFromEndpoint('https://api.moonshot.cn/v1/tools/search', 'POST', deepseek)).toBeUndefined();
		expect(parseApiTypeFromEndpoint('https://x@api.deepseek.com/v1/tools/search', 'POST', deepseek)).toBeUndefined();
		expect(parseApiTypeFromEndpoint('/v1/images/generations', 'POST', { family: ApiFamily.Ark })).toBeUndefined();
		expect(parseApiTypeFromEndpoint('/proxy/v1/images/generations', 'POST')).toBe(ApiType.OpenAIImageGenerations);
		expect(parseApiTypeFromEndpoint('https://api.deepseek.com/v1/chat/completions', 'POST')).toBe(
			ApiType.OpenAIChatCompletions,
		);
	});

	it('reserves Ark collisions before legacy suffix matching even when native matching is strict', () => {
		for (const path of [
			'//ark.cn-beijing.volces.com/api/v3/images/generations',
			'/proxy/api/v3/images/generations',
			'https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks/%72esponses',
			'https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks/responses/',
			'//ark.cn-beijing.volces.com/api/v3/./contents/generations/tasks/%72esponses',
			'//ark.cn-beijing.volces.com/api/v3/./contents/generations/tasks/responses/',
		]) {
			expect(parseApiTypeFromEndpoint(path, 'POST')).toBeUndefined();
		}
		expect(parseApiTypeFromEndpoint('/proxy/v1/images/generations', 'POST')).toBe(ApiType.OpenAIImageGenerations);
	});

	it('never treats a variant of a known provider authority as a proxy for another provider', () => {
		for (const [host, apiType] of [
			['api.moonshot.cn', ApiType.DeepSeekWebSearch],
			['api.deepseek.com', ApiType.KimiWebSearch],
		] as const) {
			for (const authority of [host, `https://${host}`, `https://${host}.`, `//${host}.`, `https://${host}:8443`]) {
				expect(parseApiTypeFromEndpoint(`${authority}/v1/tools/search`, 'POST', { apiType })).toBeUndefined();
			}
		}
		expect(parseApiTypeFromEndpoint('api.deepseek.com/v1/tools/search', 'POST')).toBeUndefined();
		expect(parseApiTypeFromEndpoint('https://api.deepseek.com./v1/tools/search', 'POST')).toBeUndefined();
	});

	it('does not let the Jina target-URL template claim a general proxy path without Jina context', () => {
		const path = '/https://api.openai.com/v1/chat/completions';
		const proxied = `https://proxy.test${path}`;
		expect(parseApiTypeFromEndpoint(proxied, 'POST')).toBe(ApiType.OpenAIChatCompletions);
		expect(parseApiTypeFromEndpoint(proxied, 'POST', { apiType: ApiType.OpenAIChatCompletions })).toBe(
			ApiType.OpenAIChatCompletions,
		);
		expect(parseApiTypeFromEndpoint(proxied, 'GET', { family: ApiFamily.Jina })).toBe(ApiType.JinaReader);
		expect(parseApiTypeFromEndpoint(proxied, 'POST', { apiType: ApiType.JinaReader })).toBeUndefined();
		expect(parseApiTypeFromEndpoint(`https://r.jina.ai${path}`, 'GET')).toBe(ApiType.JinaReader);
		expect(parseApiTypeFromEndpoint(`https://r.jina.ai${path}`, 'POST')).toBeUndefined();
		const uppercase = 'https://r.jina.ai/HTTPS://api.openai.com/v1/chat/completions';
		expect(parseApiTypeFromEndpoint(uppercase, 'GET')).toBe(ApiType.JinaReader);
		expect(parseApiTypeFromEndpoint(uppercase, 'POST')).toBeUndefined();
	});

	it('keeps legacy leading slashes and opaque decoded model segments intact', () => {
		expect(parseApiTypeFromEndpoint('//chat/completions', 'POST')).toBe(ApiType.OpenAIChatCompletions);
		expect(parseApiTypeFromEndpoint('//messages/batches', 'POST')).toBe(ApiType.AnthropicMessagesBatches);
		expect(parseApiTypeFromEndpoint('//api/v3/images/generations', 'POST')).toBeUndefined();
		expect(parseApiEndpoint('/v1/models/api%2Fv3%2Fimages%2Fgenerations', 'GET')).toMatchObject({
			type: ApiType.OpenAIModels,
			model: 'api/v3/images/generations',
		});
	});
});
