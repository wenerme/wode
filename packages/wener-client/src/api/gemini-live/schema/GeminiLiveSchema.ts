import { z } from 'zod';
import {
	GeminiBlobSchema,
	GeminiContentSchema,
	GeminiFunctionCallSchema,
	GeminiFunctionResponseSchema,
	GeminiGenerationConfigSchema,
	GeminiPartSchema,
	GeminiToolSchema,
	GeminiUsageMetadataSchema,
} from '../../gemini-generate-content/schema/GeminiGenerateContentSchema';

const Integer = z.number().multipleOf(1);

export const GeminiLiveGenerationConfigSchema = GeminiGenerationConfigSchema.pick({
	candidateCount: true,
	temperature: true,
	topP: true,
	topK: true,
	maxOutputTokens: true,
	seed: true,
	presencePenalty: true,
	frequencyPenalty: true,
	responseModalities: true,
	mediaResolution: true,
	modelSelectionConfig: true,
	enableAffectiveDialog: true,
}).extend({
	speechConfig: z
		.looseObject({
			languageCode: z.string().optional().describe('Output audio language'),
			voiceConfig: z
				.looseObject({ prebuiltVoiceConfig: z.looseObject({ voiceName: z.string().optional() }).optional() })
				.optional(),
		})
		.optional(),
	thinkingConfig: GeminiGenerationConfigSchema.shape.thinkingConfig
		.unwrap()
		.extend({ thinkingLevel: z.string().optional().describe('Reasoning level') })
		.optional(),
	translationConfig: z
		.looseObject({
			targetLanguageCode: z.string().describe('Target language for translation'),
			echoTargetLanguage: z.boolean().optional().describe('Echo audio already in the target language'),
		})
		.optional(),
});

export const GeminiLiveRealtimeInputConfigSchema = z.looseObject({
	automaticActivityDetection: z
		.looseObject({
			disabled: z.boolean().optional().describe('Use client activity signals instead of automatic detection'),
			startOfSpeechSensitivity: z.string().optional(),
			endOfSpeechSensitivity: z.string().optional(),
			prefixPaddingMs: Integer.optional(),
			silenceDurationMs: Integer.optional(),
		})
		.optional(),
	activityHandling: z.string().optional().describe('How user activity affects an ongoing response'),
	turnCoverage: z.string().optional().describe('Which input is included in a user turn'),
	interimTranscriptTimestampEnabled: z.boolean().optional(),
});

const AudioTranscriptionConfig = z.looseObject({
	languageCodes: z.array(z.string()).optional(),
	customVocabulary: z.array(z.string()).optional(),
	wordTimestamp: z.boolean().optional(),
	diarization: z.boolean().optional(),
	sourceText: z.string().optional(),
	mode: z.string().optional(),
});

/** Gemini Developer API session setup, sent as the first WebSocket message. */
export const GeminiLiveSetupSchema = z.looseObject({
	model: z.string().min(1).describe('Model resource name, such as models/gemini-live-model'),
	generationConfig: GeminiLiveGenerationConfigSchema.optional().describe('Live generation settings'),
	systemInstruction: GeminiContentSchema.optional().describe('System instructions using text parts'),
	tools: z.array(GeminiToolSchema).optional().describe('Available tools'),
	realtimeInputConfig: GeminiLiveRealtimeInputConfigSchema.optional(),
	sessionResumption: z.looseObject({ handle: z.string().optional().describe('Previous session handle') }).optional(),
	contextWindowCompression: z
		.looseObject({
			triggerTokens: z.string().optional().describe('Token count that triggers compression'),
			slidingWindow: z.looseObject({ targetTokens: z.string().optional().describe('Token count to keep') }).optional(),
		})
		.optional(),
	inputAudioTranscription: AudioTranscriptionConfig.optional(),
	outputAudioTranscription: AudioTranscriptionConfig.optional(),
	proactivity: z
		.looseObject({ proactiveAudio: z.boolean().optional(), proactiveVideo: z.boolean().optional() })
		.optional(),
	historyConfig: z.looseObject({ initialHistoryInClientContent: z.boolean().optional() }).optional(),
	labels: z.record(z.string(), z.string()).optional(),
});

export const GeminiLiveClientContentSchema = z.looseObject({
	turns: z.array(GeminiContentSchema).optional().describe('Conversation turns added to the session'),
	turnComplete: z.boolean().optional().describe('Whether the client turn is complete'),
});

export const GeminiLiveRealtimeInputSchema = z.looseObject({
	audio: GeminiBlobSchema.optional().describe('Realtime audio chunk'),
	video: GeminiBlobSchema.optional().describe('Realtime video frame'),
	text: z.string().optional().describe('Realtime text input'),
	audioStreamEnd: z.boolean().optional().describe('Whether the audio input stream has ended'),
	activityStart: z.looseObject({}).optional().describe('Explicit start of user activity'),
	activityEnd: z.looseObject({}).optional().describe('Explicit end of user activity'),
	mediaResolution: GeminiPartSchema.shape.mediaResolution,
	mediaChunks: z.array(GeminiBlobSchema).optional().describe('Deprecated inline media input'),
});

const GeminiLiveFunctionResponseSchema = GeminiFunctionResponseSchema.extend({
	id: z.string().min(1).describe('ID of the server function call'),
	scheduling: z.string().optional().describe('When the server should respond to the result'),
});

export const GeminiLiveToolResponseSchema = z.looseObject({
	functionResponses: z.array(GeminiLiveFunctionResponseSchema).optional().describe('Results of server function calls'),
});

export const GeminiLiveContextUpdateSchema = z.looseObject({
	systemInstruction: GeminiContentSchema.optional().describe('Replacement system instructions'),
	tools: z
		.looseObject({ tools: z.array(GeminiToolSchema).optional() })
		.optional()
		.describe('Replacement tools; an empty list clears the tools'),
});

const ClientMessageFields = {
	setup: GeminiLiveSetupSchema.optional(),
	clientContent: GeminiLiveClientContentSchema.optional(),
	realtimeInput: GeminiLiveRealtimeInputSchema.optional(),
	toolResponse: GeminiLiveToolResponseSchema.optional(),
	contextUpdate: GeminiLiveContextUpdateSchema.optional(),
};

/** One client-to-server JSON frame. Session ordering is a transport concern. */
export const GeminiLiveClientMessageSchema = z
	.looseObject(ClientMessageFields)
	.refine(
		(message) => Object.keys(ClientMessageFields).filter((key) => message[key] !== undefined).length === 1,
		'Expected exactly one Gemini Live client message field',
	);

export const GeminiLiveTranscriptionSchema = z.looseObject({
	text: z.string().optional(),
	languageCode: z.string().optional(),
	finished: z.boolean().optional(),
	startOffset: z.string().optional().describe('Start time relative to the audio stream'),
	endOffset: z.string().optional().describe('End time relative to the audio stream'),
});

export const GeminiLiveServerContentSchema = z.looseObject({
	modelTurn: GeminiContentSchema.optional().describe('Model output, including audio in inlineData parts'),
	generationComplete: z.boolean().optional(),
	turnComplete: z.boolean().optional(),
	interrupted: z.boolean().optional(),
	waitingForInput: z.boolean().optional(),
	interactionStatus: z.string().optional(),
	inputTranscription: GeminiLiveTranscriptionSchema.optional(),
	interimInputTranscription: GeminiLiveTranscriptionSchema.optional(),
	outputTranscription: GeminiLiveTranscriptionSchema.optional(),
	groundingMetadata: z.looseObject({}).optional(),
	urlContextMetadata: z.looseObject({}).optional(),
});

export const GeminiLiveUsageMetadataSchema = GeminiUsageMetadataSchema.pick({
	promptTokenCount: true,
	cachedContentTokenCount: true,
	totalTokenCount: true,
	thoughtsTokenCount: true,
	toolUsePromptTokenCount: true,
	promptTokensDetails: true,
	cacheTokensDetails: true,
	toolUsePromptTokensDetails: true,
}).extend({
	responseTokenCount: Integer.optional().describe('Generated output token count'),
	responseTokensDetails: GeminiUsageMetadataSchema.shape.candidatesTokensDetails.describe('Output tokens by modality'),
});

const ServerMessageFields = {
	setupComplete: z.looseObject({}).optional().describe('Acknowledgement of session setup'),
	serverContent: GeminiLiveServerContentSchema.optional(),
	toolCall: z.looseObject({ functionCalls: z.array(GeminiFunctionCallSchema).optional() }).optional(),
	toolCallCancellation: z.looseObject({ ids: z.array(z.string()).optional() }).optional(),
	goAway: z
		.looseObject({ timeLeft: z.string().optional().describe('Time before disconnection, such as 10s') })
		.optional(),
	sessionResumptionUpdate: z
		.looseObject({
			newHandle: z.string().optional(),
			resumable: z.boolean().optional(),
			lastConsumedClientMessageIndex: z.string().optional().describe('Last acknowledged client message index'),
		})
		.optional(),
};

/** One server-to-client JSON frame. Usage and voice activity are outside the message union. */
export const GeminiLiveServerMessageSchema = z
	.looseObject({
		...ServerMessageFields,
		usageMetadata: GeminiLiveUsageMetadataSchema.optional(),
		voiceActivity: z.looseObject({ type: z.string().optional(), audioOffset: z.string().optional() }).optional(),
	})
	.refine(
		(message) => Object.keys(ServerMessageFields).filter((key) => message[key] !== undefined).length <= 1,
		'Expected at most one Gemini Live server message field',
	);

export type GeminiLiveSetup = z.infer<typeof GeminiLiveSetupSchema>;
export type GeminiLiveContextUpdate = z.infer<typeof GeminiLiveContextUpdateSchema>;
export type GeminiLiveClientMessage = z.infer<typeof GeminiLiveClientMessageSchema>;
export type GeminiLiveServerMessage = z.infer<typeof GeminiLiveServerMessageSchema>;
export type GeminiLiveUsageMetadata = z.infer<typeof GeminiLiveUsageMetadataSchema>;
