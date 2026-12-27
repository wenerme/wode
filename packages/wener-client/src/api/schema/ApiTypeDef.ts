import { type ApiEndpointDef, getApiEndpointDefs } from './ApiEndpointDef';
import { ApiType } from './ApiType';
import { ServiceType } from './ServiceType';
import type { EnumValues } from './types';

export const ApiFamily = Object.freeze({
	__proto__: null,
	OpenAI: 'openai',
	Anthropic: 'anthropic',
	Bedrock: 'bedrock',
	Google: 'google',
	Jina: 'jina',
	SystemOne: 'systemone',
	SDAPI: 'sdapi',
	DeepSeek: 'deepseek',
	BigModel: 'bigmodel',
	Kimi: 'kimi',
	Exa: 'exa',
	Kling: 'kling',
	Ark: 'ark',
} as const);
export type ApiFamily = EnumValues<typeof ApiFamily>;

export const ModelCapability = Object.freeze({
	__proto__: null,
	MessageGeneration: 'message-generation',
	TextCompletion: 'text-completion',
	Embedding: 'embedding',
	ImageGeneration: 'image-generation',
	ImageEditing: 'image-editing',
	Reranking: 'reranking',
	TokenCounting: 'token-counting',
	Decision: 'decision',
	AudioGeneration: 'audio-generation',
	AudioTranscription: 'audio-transcription',
	RealtimeConversation: 'realtime-conversation',
} as const);
export type ModelCapability = EnumValues<typeof ModelCapability>;

export interface ApiTypeDef {
	readonly type: ApiType;
	readonly title: string;
	readonly family: ApiFamily;
	readonly capability: ModelCapability | null;
	readonly endpoints: readonly ApiEndpointDef[];
	readonly serviceType?: ServiceType | null;
}

export interface RegisteredApiTypeDef extends ApiTypeDef {
	readonly serviceType: ServiceType | null;
}

function define(
	type: ApiType,
	title: string,
	family: ApiFamily,
	capability: ModelCapability | null,
	serviceType: ServiceType | null,
): RegisteredApiTypeDef {
	return Object.freeze({ type, title, family, capability, serviceType, endpoints: getApiEndpointDefs(type) });
}

export const ApiTypeDefs: Readonly<Record<ApiType, RegisteredApiTypeDef>> = Object.freeze({
	[ApiType.OpenAIChatCompletions]: define(
		ApiType.OpenAIChatCompletions,
		'OpenAI Chat Completions',
		ApiFamily.OpenAI,
		ModelCapability.MessageGeneration,
		ServiceType.MessageGeneration,
	),
	[ApiType.OpenAICompletions]: define(
		ApiType.OpenAICompletions,
		'OpenAI Completions',
		ApiFamily.OpenAI,
		ModelCapability.TextCompletion,
		ServiceType.TextCompletion,
	),
	[ApiType.OpenAIAgents]: define(ApiType.OpenAIAgents, 'OpenAI Managed Agents Beta', ApiFamily.OpenAI, null, null),
	[ApiType.OpenAIResponses]: define(
		ApiType.OpenAIResponses,
		'OpenAI Responses',
		ApiFamily.OpenAI,
		ModelCapability.MessageGeneration,
		ServiceType.MessageGeneration,
	),
	[ApiType.OpenAIResponseCompact]: define(
		ApiType.OpenAIResponseCompact,
		'OpenAI Responses Compact',
		ApiFamily.OpenAI,
		ModelCapability.MessageGeneration,
		null,
	),
	[ApiType.OpenAIModels]: define(ApiType.OpenAIModels, 'OpenAI Models', ApiFamily.OpenAI, null, null),
	[ApiType.OpenAIEmbeddings]: define(
		ApiType.OpenAIEmbeddings,
		'OpenAI Embeddings',
		ApiFamily.OpenAI,
		ModelCapability.Embedding,
		ServiceType.Embedding,
	),
	[ApiType.OpenAIImageGenerations]: define(
		ApiType.OpenAIImageGenerations,
		'OpenAI Images Generations',
		ApiFamily.OpenAI,
		ModelCapability.ImageGeneration,
		ServiceType.ImageGeneration,
	),
	[ApiType.OpenAIImageEdits]: define(
		ApiType.OpenAIImageEdits,
		'OpenAI Images Edits',
		ApiFamily.OpenAI,
		ModelCapability.ImageEditing,
		ServiceType.ImageEditing,
	),
	[ApiType.OpenAIFiles]: define(ApiType.OpenAIFiles, 'OpenAI Files', ApiFamily.OpenAI, null, null),
	[ApiType.OpenAIUploads]: define(ApiType.OpenAIUploads, 'OpenAI Uploads', ApiFamily.OpenAI, null, null),
	[ApiType.OpenAIBatches]: define(ApiType.OpenAIBatches, 'OpenAI Batches', ApiFamily.OpenAI, null, null),
	[ApiType.OpenAIAudioSpeech]: define(
		ApiType.OpenAIAudioSpeech,
		'OpenAI Audio Speech',
		ApiFamily.OpenAI,
		ModelCapability.AudioGeneration,
		ServiceType.TextToSpeech,
	),
	[ApiType.OpenAIAudioTranscriptions]: define(
		ApiType.OpenAIAudioTranscriptions,
		'OpenAI Audio Transcriptions',
		ApiFamily.OpenAI,
		ModelCapability.AudioTranscription,
		ServiceType.SpeechToText,
	),
	[ApiType.SDAPITxt2Img]: define(
		ApiType.SDAPITxt2Img,
		'SDAPI Text To Image',
		ApiFamily.SDAPI,
		ModelCapability.ImageGeneration,
		ServiceType.ImageGeneration,
	),
	[ApiType.SDAPIImg2Img]: define(
		ApiType.SDAPIImg2Img,
		'SDAPI Image To Image',
		ApiFamily.SDAPI,
		ModelCapability.ImageEditing,
		ServiceType.ImageEditing,
	),
	[ApiType.JinaRerank]: define(
		ApiType.JinaRerank,
		'Jina Rerank',
		ApiFamily.Jina,
		ModelCapability.Reranking,
		ServiceType.Reranking,
	),
	[ApiType.AnthropicMessages]: define(
		ApiType.AnthropicMessages,
		'Anthropic Messages',
		ApiFamily.Anthropic,
		ModelCapability.MessageGeneration,
		ServiceType.MessageGeneration,
	),
	[ApiType.AnthropicMessagesCountTokens]: define(
		ApiType.AnthropicMessagesCountTokens,
		'Anthropic Messages Count Tokens',
		ApiFamily.Anthropic,
		ModelCapability.TokenCounting,
		ServiceType.TokenCounting,
	),
	[ApiType.AnthropicMessagesBatches]: define(
		ApiType.AnthropicMessagesBatches,
		'Anthropic Message Batches',
		ApiFamily.Anthropic,
		null,
		null,
	),
	[ApiType.OpenAIResponsesInputTokens]: define(
		ApiType.OpenAIResponsesInputTokens,
		'OpenAI Responses Input Tokens',
		ApiFamily.OpenAI,
		ModelCapability.TokenCounting,
		ServiceType.TokenCounting,
	),
	[ApiType.BedrockConverse]: define(
		ApiType.BedrockConverse,
		'Amazon Bedrock Converse',
		ApiFamily.Bedrock,
		ModelCapability.MessageGeneration,
		ServiceType.MessageGeneration,
	),
	[ApiType.BedrockInvoke]: define(
		ApiType.BedrockInvoke,
		'Amazon Bedrock InvokeModel',
		ApiFamily.Bedrock,
		ModelCapability.MessageGeneration,
		null,
	),
	[ApiType.GoogleGenerativeAI]: define(
		ApiType.GoogleGenerativeAI,
		'Google Generative AI',
		ApiFamily.Google,
		ModelCapability.MessageGeneration,
		ServiceType.MessageGeneration,
	),
	[ApiType.GoogleGenerativeAILive]: define(
		ApiType.GoogleGenerativeAILive,
		'Google Gemini Live',
		ApiFamily.Google,
		ModelCapability.RealtimeConversation,
		null,
	),
	[ApiType.GoogleGenerativeAIEmbeddings]: define(
		ApiType.GoogleGenerativeAIEmbeddings,
		'Google Generative AI Embeddings',
		ApiFamily.Google,
		ModelCapability.Embedding,
		ServiceType.Embedding,
	),
	[ApiType.GoogleGenerativeAICountTokens]: define(
		ApiType.GoogleGenerativeAICountTokens,
		'Google Generative AI Count Tokens',
		ApiFamily.Google,
		ModelCapability.TokenCounting,
		ServiceType.TokenCounting,
	),
	[ApiType.GoogleGenerativeAICachedContents]: define(
		ApiType.GoogleGenerativeAICachedContents,
		'Google Generative AI Cached Contents',
		ApiFamily.Google,
		null,
		null,
	),
	[ApiType.GoogleVertex]: define(
		ApiType.GoogleVertex,
		'Google Vertex AI Gemini GenerateContent',
		ApiFamily.Google,
		ModelCapability.MessageGeneration,
		ServiceType.MessageGeneration,
	),
	[ApiType.GoogleVertexAnthropicMessages]: define(
		ApiType.GoogleVertexAnthropicMessages,
		'Google Vertex AI Anthropic Messages',
		ApiFamily.Anthropic,
		ModelCapability.MessageGeneration,
		ServiceType.MessageGeneration,
	),
	[ApiType.GoogleVertexAnthropicMessagesCountTokens]: define(
		ApiType.GoogleVertexAnthropicMessagesCountTokens,
		'Google Vertex AI Anthropic Messages Count Tokens',
		ApiFamily.Anthropic,
		ModelCapability.TokenCounting,
		ServiceType.TokenCounting,
	),
	[ApiType.SystemOneDecision]: define(
		ApiType.SystemOneDecision,
		'SystemOne Decision',
		ApiFamily.SystemOne,
		ModelCapability.Decision,
		ServiceType.Decision,
	),
	[ApiType.DeepSeekWebSearch]: define(
		ApiType.DeepSeekWebSearch,
		'DeepSeek Web Search',
		ApiFamily.DeepSeek,
		null,
		ServiceType.WebSearch,
	),
	[ApiType.DeepSeekWebFetch]: define(
		ApiType.DeepSeekWebFetch,
		'DeepSeek Web Fetch',
		ApiFamily.DeepSeek,
		null,
		ServiceType.WebFetch,
	),
	[ApiType.BigModelWebSearch]: define(
		ApiType.BigModelWebSearch,
		'BigModel Web Search',
		ApiFamily.BigModel,
		null,
		ServiceType.WebSearch,
	),
	[ApiType.BigModelReader]: define(
		ApiType.BigModelReader,
		'BigModel Reader',
		ApiFamily.BigModel,
		null,
		ServiceType.WebFetch,
	),
	[ApiType.KimiWebSearch]: define(
		ApiType.KimiWebSearch,
		'Kimi Web Search',
		ApiFamily.Kimi,
		null,
		ServiceType.WebSearch,
	),
	[ApiType.KimiWebSearchPro]: define(
		ApiType.KimiWebSearchPro,
		'Kimi Web Search Pro',
		ApiFamily.Kimi,
		null,
		ServiceType.WebSearch,
	),
	[ApiType.KimiWebFetch]: define(ApiType.KimiWebFetch, 'Kimi Web Fetch', ApiFamily.Kimi, null, ServiceType.WebFetch),
	[ApiType.ExaSearch]: define(ApiType.ExaSearch, 'Exa Search', ApiFamily.Exa, null, ServiceType.WebSearch),
	[ApiType.ExaContents]: define(ApiType.ExaContents, 'Exa Contents', ApiFamily.Exa, null, ServiceType.WebFetch),
	[ApiType.JinaReader]: define(ApiType.JinaReader, 'Jina Reader', ApiFamily.Jina, null, ServiceType.WebFetch),
	[ApiType.KlingTextToVideo]: define(
		ApiType.KlingTextToVideo,
		'Kling Text To Video',
		ApiFamily.Kling,
		null,
		ServiceType.VideoGeneration,
	),
	[ApiType.KlingImageToVideo]: define(
		ApiType.KlingImageToVideo,
		'Kling Image To Video',
		ApiFamily.Kling,
		null,
		ServiceType.VideoGeneration,
	),
	[ApiType.KlingTasks]: define(ApiType.KlingTasks, 'Kling Tasks', ApiFamily.Kling, null, null),
	[ApiType.ArkImageGeneration]: define(
		ApiType.ArkImageGeneration,
		'Ark Image Generation',
		ApiFamily.Ark,
		ModelCapability.ImageGeneration,
		ServiceType.ImageGeneration,
	),
	[ApiType.ArkVideoGeneration]: define(
		ApiType.ArkVideoGeneration,
		'Ark Video Generation',
		ApiFamily.Ark,
		null,
		ServiceType.VideoGeneration,
	),
	[ApiType.ArkVideoTask]: define(ApiType.ArkVideoTask, 'Ark Video Task', ApiFamily.Ark, null, null),
});

export function getApiTypeDef(value: string): RegisteredApiTypeDef | undefined {
	return Object.hasOwn(ApiTypeDefs, value) ? ApiTypeDefs[value as ApiType] : undefined;
}

export function getDefaultServiceType(value: string): ServiceType | null | undefined {
	return getApiTypeDef(value)?.serviceType;
}
