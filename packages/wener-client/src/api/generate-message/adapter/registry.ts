import type { ApiType } from '../../schema/ApiType';
import { AnthropicMessagesCodec } from './anthropic-messages';
import type { GenerateMessageCodec } from './codec';
import { GeminiGenerateContentCodec } from './gemini-generate-content';
import { OpenAIChatCompletionsCodec } from './openai-chat-completions';
import { OpenAIResponsesCodec } from './openai-responses';

// Vertex 的路径与请求体不同，不作为内置协议的别名注册。
const codecs = new Map<ApiType, GenerateMessageCodec>([
	[OpenAIChatCompletionsCodec.api, OpenAIChatCompletionsCodec],
	[OpenAIResponsesCodec.api, OpenAIResponsesCodec],
	[AnthropicMessagesCodec.api, AnthropicMessagesCodec],
	[GeminiGenerateContentCodec.api, GeminiGenerateContentCodec],
]);

/** Registers a codec for its protocol and any wire-compatible aliases, replacing an existing registration. */
export function registerGenerateMessageCodec(codec: GenerateMessageCodec, aliases: readonly ApiType[] = []): void {
	codecs.set(codec.api, codec);
	for (const alias of aliases) codecs.set(alias, codec);
}

export function getGenerateMessageCodec(api: ApiType): GenerateMessageCodec | undefined {
	return codecs.get(api);
}

export function getGenerateMessageCodecApis(): ApiType[] {
	return [...codecs.keys()];
}
