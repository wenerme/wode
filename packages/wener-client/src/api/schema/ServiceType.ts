import type { EnumValues } from './types';

/** Provider-independent operation. Classification is not a promise of an installed service. */
export const ServiceType = Object.freeze({
	__proto__: null,
	MessageGeneration: 'message-generation',
	TextCompletion: 'text-completion',
	Embedding: 'embedding',
	Reranking: 'reranking',
	TokenCounting: 'token-counting',
	Decision: 'decision',
	ImageGeneration: 'image-generation',
	ImageEditing: 'image-editing',
	VideoGeneration: 'video-generation',
	TextToSpeech: 'text-to-speech',
	SpeechToText: 'speech-to-text',
	AudioTranslation: 'audio-translation',
	AudioGeneration: 'audio-generation',
	MusicGeneration: 'music-generation',
	VoiceCloning: 'voice-cloning',
	WebSearch: 'web-search',
	WebFetch: 'web-fetch',
	ContentModeration: 'content-moderation',
} as const);
export type ServiceType = EnumValues<typeof ServiceType>;

const types = new Set(Object.values(ServiceType).filter((type) => typeof type === 'string'));

export function parseServiceType(value: string): ServiceType | undefined {
	return types.has(value as ServiceType) ? (value as ServiceType) : undefined;
}
