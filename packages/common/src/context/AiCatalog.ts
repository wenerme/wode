import type { MessageGenerationProtocol, MessageGenerationTarget } from '@wener/client/ai/message-generation';
import type { ModelCapability } from '@wener/common/ai/model/registry';
import { CliConfigError, previewConfigUrl, resolveConfigEnvString } from '@wener/common/service/config';
import type { AiModel, AiProtocol, AiProvider } from './AiConfig';
import type { ResolvedCliContext } from './CliConfig';

/** 与 wcli provider registry 使用同一组规范协议名和别名。 */
export function normalizeAiProtocol(api: AiProtocol): MessageGenerationProtocol {
	if (api === 'anthropic' || api === 'anthropic-messages') return 'anthropic';
	if (api === 'gemini' || api === 'google-generative-ai') return 'gemini';
	if (api === 'openai-response' || api === 'openai-responses') return 'openai-response';
	return 'openai';
}
/** Explicit model capabilities override provider defaults; legacy protocol configs generate messages. */
export function resolveAiCapabilities(model: AiModel, provider: AiProvider): readonly ModelCapability[] {
	return model.capabilities ?? provider.capabilities ?? ['message-generation'];
}
export function listAiModels(context: ResolvedCliContext) {
	return Object.entries(context.providers ?? {}).flatMap(([providerName, provider]) =>
		Object.entries(provider.models ?? {}).map(([alias, model]) => ({
			name: `${providerName}/${alias}`,
			provider: providerName,
			alias,
			model: model.name ?? alias,
			title: model.title,
			api: model.api ?? provider.api,
			capabilities: resolveAiCapabilities(model, provider),
			contextSize: model.contextSize,
			maxOutputTokens: model.maxOutputTokens,
			enabled: !provider.disabled && !model.disabled,
			default: context.defaultModel === `${providerName}/${alias}`,
		})),
	);
}
export interface ResolvedAiModel {
	name: string;
	providerName: string;
	model: string;
	config: AiModel;
	provider: AiProvider;
	capabilities: readonly ModelCapability[];
	target: MessageGenerationTarget;
}

export function resolveAiModel(
	context: ResolvedCliContext,
	options: {
		model?: string;
		provider?: string;
		protocol?: AiProtocol;
		env?: Readonly<Record<string, string | undefined>>;
		getEnv?(name: string): string | undefined;
		requireKey?: boolean;
	} = {},
): ResolvedAiModel {
	const providers = context.providers ?? {};
	const spec = options.model ?? (options.provider ? undefined : context.defaultModel);
	let providerName = options.provider;
	let alias: string | undefined;
	const slash = spec?.indexOf('/') ?? -1;
	if (spec && slash > 0 && Object.hasOwn(providers, spec.slice(0, slash))) {
		if (providerName && providerName !== spec.slice(0, slash))
			throw new Error('Model and provider selections conflict');
		providerName = spec.slice(0, slash);
		alias = spec.slice(slash + 1);
	} else alias = spec;
	if (providerName && !Object.hasOwn(providers, providerName)) throw new Error('Unknown AI provider');
	if (!providerName) {
		const matches = Object.entries(providers).filter(
			([, provider]) =>
				!provider.disabled &&
				(!alias ||
					Object.hasOwn(provider.models ?? {}, alias) ||
					Object.values(provider.models ?? {}).some((model) => model.name === alias)),
		);
		if (matches.length !== 1) throw new Error('Select one AI model with --model provider/model or configure model use');
		providerName = matches[0][0];
	}
	const provider = providers[providerName];
	if (provider.disabled) throw new Error('Selected AI provider is disabled');
	if (!alias) {
		alias = provider.defaultModel;
		if (!alias) {
			const enabled = Object.entries(provider.models ?? {}).filter(([, model]) => !model.disabled);
			if (enabled.length === 1) alias = enabled[0][0];
		}
	}
	if (!alias) throw new Error('Select an AI model with --model or configure model use');
	let modelConfig = Object.hasOwn(provider.models ?? {}, alias) ? provider.models?.[alias] : undefined;
	if (!modelConfig) {
		const matches = Object.entries(provider.models ?? {}).filter(([, model]) => model.name === alias);
		if (matches.length > 1) throw new Error('Multiple model aliases match; select one explicitly');
		if (matches.length === 1) {
			alias = matches[0][0];
			modelConfig = matches[0][1];
		}
	}
	const config = modelConfig ?? {};
	if (config.disabled) throw new Error('Selected AI model is disabled');
	const capabilities = resolveAiCapabilities(config, provider);
	if (!capabilities.includes('message-generation') && !capabilities.includes('message-streaming'))
		throw new Error('Selected AI model does not support message-generation');
	const candidateApi = normalizeAiProtocol(options.protocol ?? config.api ?? provider.api);
	const endpoint = config.endpointKey
		? provider.endpoints?.[config.endpointKey]
		: Object.entries(provider.endpoints ?? {}).find(([key, endpoint]) => {
				const candidate = endpoint.api ?? key;
				return (
					[
						'openai',
						'openai-compatible',
						'openai-chat-completions',
						'openai-response',
						'openai-responses',
						'anthropic',
						'anthropic-messages',
						'gemini',
						'google-generative-ai',
					].includes(candidate) && normalizeAiProtocol(candidate as AiProtocol) === candidateApi
				);
			})?.[1];
	if (config.endpointKey && !endpoint) throw new Error('Model endpoint is not configured');
	const api = normalizeAiProtocol(options.protocol ?? config.api ?? endpoint?.api ?? provider.api);
	const expand = options.requireKey !== false;
	const lookup = (name: string) => (options.env && Object.hasOwn(options.env, name) ? options.env[name] : undefined) ?? options.getEnv?.(name);
	const rawBaseUrl = endpoint?.baseUrl ?? provider.baseUrl;
	if (!rawBaseUrl) throw new Error('AI provider requires a base URL');
	const rawHeaders = { ...provider.headers, ...endpoint?.headers };
	// 优先级：endpoint apiKey → provider apiKey（含 ${env.NAME} 引用）→ endpoint apiKeyEnv → provider apiKeyEnv（旧兼容）
	const rawKey = endpoint?.apiKey ?? provider.apiKey;
	const keyEnv = rawKey === undefined ? (endpoint?.apiKeyEnv ?? provider.apiKeyEnv) : undefined;
	let baseUrl: string;
	let apiKey: string | undefined;
	let headers: Record<string, string>;
	if (expand) {
		baseUrl = resolveConfigEnvString(rawBaseUrl, lookup, { url: true });
		if (!URL.canParse(baseUrl)) throw new CliConfigError('Invalid AI base URL');
		headers = Object.fromEntries(
			Object.entries(rawHeaders).map(([name, value]) => [name, resolveConfigEnvString(value, lookup)]),
		);
		apiKey = rawKey !== undefined ? resolveConfigEnvString(rawKey, lookup) : keyEnv ? lookup(keyEnv) : undefined;
		if (keyEnv && !apiKey && options.requireKey !== false)
			throw new Error('Provider API key environment variable is not set');
	} else {
		baseUrl = previewConfigUrl(rawBaseUrl) ?? 'https://env.invalid/';
		headers = rawHeaders;
		// No authentication in an offline planning/description target.
		apiKey = undefined;
	}
	return {
		name: `${providerName}/${alias}`,
		providerName,
		model: config.name ?? alias,
		config,
		provider,
		capabilities,
		target: { api, baseUrl, apiKey, headers },
	};
}
