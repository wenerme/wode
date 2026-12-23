import { describe, expect, it, vi } from 'vitest';
import { listAiModels, resolveAiModel } from './AiCatalog';
import type { AiModel, AiProtocol } from './AiConfig';
import { parseCliConfig, resolveCliContext } from './CliConfig';

function context(model: AiModel = { endpointKey: 'claude' }) {
	return resolveCliContext(
		parseCliConfig({
			providers: {
				example: {
					api: 'openai',
					baseUrl: 'https://example.com/openai/v1',
					endpoints: {
						claude: {
							api: 'anthropic',
							baseUrl: 'https://example.com/anthropic',
							apiKeyEnv: 'ANTHROPIC_TEST_KEY',
						},
						'openai-responses': { baseUrl: 'https://example.com/responses/v1' },
					},
					models: { fast: model },
				},
			},
			defaultModel: 'fast',
		}),
	);
}

describe('AI endpoint protocol resolution', () => {
	it.each(['embedding', 'image-generation'] as const)('rejects %s before resolving secrets', (capability) => {
		const getEnv = vi.fn();
		const selected = context({ endpointKey: 'claude', capabilities: [capability] });
		expect(() => resolveAiModel(selected, { getEnv })).toThrow('does not support message-generation');
		expect(() => resolveAiModel(selected, { getEnv, requireKey: false })).toThrow(
			'does not support message-generation',
		);
		expect(getEnv).not.toHaveBeenCalled();
		expect(listAiModels(selected)[0].capabilities).toEqual([capability]);
	});
	it('inherits provider capabilities, honors model overrides and keeps legacy message inference', () => {
		const selected = context({});
		expect(listAiModels(selected)[0].capabilities).toEqual(['message-generation']);
		selected.providers!.example.capabilities = ['embedding'];
		expect(() => resolveAiModel(selected)).toThrow('does not support message-generation');
		selected.providers!.example.models!.fast.capabilities = ['message-generation', 'image-generation'];
		expect(resolveAiModel(selected).capabilities).toEqual(['message-generation', 'image-generation']);
		selected.providers!.example.models!.fast.capabilities = [];
		expect(() => resolveAiModel(selected)).toThrow('does not support message-generation');
	});
	it('lets an explicit endpoint protocol override the provider protocol and still requires its key', () => {
		const selected = context();
		expect(() => resolveAiModel(selected)).toThrow('environment variable');
		expect(resolveAiModel(selected, { requireKey: false }).target).toMatchObject({
			api: 'anthropic',
			baseUrl: 'https://example.com/anthropic',
			apiKey: undefined,
		});
		expect(resolveAiModel(selected, { env: { ANTHROPIC_TEST_KEY: 'test-only' } }).target).toMatchObject({
			api: 'anthropic',
			apiKey: 'test-only',
		});
	});
	it.each([
		{ modelApi: undefined, protocol: 'openai-responses', expected: 'openai-response' },
		{ modelApi: 'gemini', protocol: undefined, expected: 'gemini' },
		{ modelApi: 'gemini', protocol: 'openai', expected: 'openai' },
	] satisfies { modelApi?: AiProtocol; protocol?: AiProtocol; expected: string }[])(
		'honors model=$modelApi and command=$protocol over endpoint protocol',
		({ modelApi, protocol, expected }) => {
			expect(
				resolveAiModel(context({ endpointKey: 'claude', api: modelApi }), { protocol, requireKey: false }).target,
			).toMatchObject({ api: expected, baseUrl: 'https://example.com/anthropic' });
		},
	);
	it('retains automatic endpoint selection from the candidate protocol and endpoint key aliases', () => {
		expect(resolveAiModel(context({ api: 'anthropic' }), { requireKey: false }).target).toMatchObject({
			api: 'anthropic',
			baseUrl: 'https://example.com/anthropic',
		});
		expect(resolveAiModel(context({}), { protocol: 'openai-response', requireKey: false }).target).toMatchObject({
			api: 'openai-response',
			baseUrl: 'https://example.com/responses/v1',
		});
		expect(resolveAiModel(context({}), { requireKey: false }).target).toMatchObject({
			api: 'openai',
			baseUrl: 'https://example.com/openai/v1',
		});
	});
	it('rejects missing explicit endpoints instead of silently using the provider URL', () => {
		expect(() => resolveAiModel(context({ endpointKey: 'missing' }), { requireKey: false })).toThrow(
			'Model endpoint is not configured',
		);
	});
	it('expands ${env.NAME} only for the selected endpoint and keeps canonical key priority', () => {
		const selected = resolveCliContext(
			parseCliConfig({
				providers: {
					example: {
						api: 'openai',
						baseUrl: 'https://${env.UNSELECTED_HOST}/v1',
						apiKey: '${env.PROVIDER_KEY}',
						apiKeyEnv: 'LEGACY_PROVIDER_KEY',
						headers: { 'x-team': '${env.TEAM}', 'x-lit': '$${env.TEAM}' },
						endpoints: {
							claude: { api: 'anthropic', baseUrl: 'https://example.com/${env.ACCOUNT}', apiKeyEnv: 'LEGACY_EP_KEY' },
							other: { api: 'gemini', baseUrl: 'https://${env.OTHER_HOST}', apiKey: '${env.OTHER_KEY}' },
						},
						models: { fast: { endpointKey: 'claude' } },
					},
				},
				defaultModel: 'fast',
			}),
		);
		const env: Record<string, string> = { PROVIDER_KEY: 'pk', TEAM: 't', ACCOUNT: 'a b', LEGACY_EP_KEY: 'legacy' };
		const getEnv = vi.fn((name: string) => env[name]);
		const resolved = resolveAiModel(selected, { getEnv });
		expect(resolved.target).toMatchObject({
			baseUrl: 'https://example.com/a%20b',
			apiKey: 'pk',
			headers: { 'x-team': 't', 'x-lit': '${env.TEAM}' },
		});
		expect(getEnv.mock.calls.map(([name]) => name).sort()).toEqual(['ACCOUNT', 'PROVIDER_KEY', 'TEAM']);
		// config 原值不被改写
		expect(selected.providers?.example.apiKey).toBe('${env.PROVIDER_KEY}');
		delete env.PROVIDER_KEY;
		expect(() => resolveAiModel(selected, { getEnv })).toThrow('PROVIDER_KEY is unavailable');
		const offline = vi.fn();
		expect(resolveAiModel(selected, { getEnv: offline, requireKey: false }).target).toMatchObject({
			baseUrl: 'https://example.com/1',
			apiKey: undefined,
			headers: { 'x-team': '${env.TEAM}' },
		});
		expect(offline).not.toHaveBeenCalled();
	});
	it('falls back to legacy apiKeyEnv endpoint before provider only without canonical apiKey', () => {
		const selected = context();
		expect(resolveAiModel(selected, { env: { ANTHROPIC_TEST_KEY: 'k' } }).target.apiKey).toBe('k');
		expect(() => resolveAiModel(selected, { env: {} })).toThrow('environment variable is not set');
	});
});
