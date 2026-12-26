import { describe, expect, expectTypeOf, test } from 'vitest';
import { GeminiLiveClientMessageSchema, GeminiLiveServerMessageSchema } from '../index';

const audio = { mimeType: 'audio/pcm;rate=16000', data: 'AAAA', providerAudioField: true };
const voice = { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } };

describe('Gemini Live client frames', () => {
	test('keeps generation, input and output transcription settings separate in setup', () => {
		const setup = {
			model: 'models/example',
			generationConfig: { audioTranscriptionConfig: { diarization: false } },
			inputAudioTranscription: { languageHints: { languageCodes: ['fr'] }, adaptationPhrases: ['Paris'] },
			outputAudioTranscription: { sourceText: '', mode: 'FUTURE_MODE', wordTimestamp: false, providerField: null },
		};
		const parsed = GeminiLiveClientMessageSchema.parse({ setup });
		expect(parsed).toStrictEqual({ setup });
		const config = parsed.setup?.generationConfig?.audioTranscriptionConfig;
		expectTypeOf(config?.diarization).toEqualTypeOf<boolean | undefined>();
		expectTypeOf(parsed.setup?.inputAudioTranscription?.adaptationPhrases).toEqualTypeOf<string[] | undefined>();
		for (const invalid of [{ languageHints: {} }, { languageAuto: false }, { adaptationPhrases: [1] }]) {
			const generationConfig = { audioTranscriptionConfig: invalid };
			expect(GeminiLiveClientMessageSchema.safeParse({ setup: { ...setup, generationConfig } }).success).toBe(false);
			for (const field of ['inputAudioTranscription', 'outputAudioTranscription']) {
				expect(GeminiLiveClientMessageSchema.safeParse({ setup: { ...setup, [field]: invalid } }).success).toBe(false);
			}
		}
	});

	test.each([
		{ setup: { model: 'models/gemini-live-model' } },
		{
			setup: {
				model: 'models/gemini-live-model',
				systemInstruction: { parts: [{ text: 'Respond concisely.' }] },
				generationConfig: { responseModalities: ['AUDIO'], speechConfig: voice, futureSetting: { value: 1 } },
				realtimeInputConfig: { automaticActivityDetection: { disabled: true, prefixPaddingMs: 0 } },
				inputAudioTranscription: {},
				outputAudioTranscription: {},
				sessionResumption: { handle: 'previous-session' },
				contextWindowCompression: { triggerTokens: '20000', slidingWindow: { targetTokens: '10000' } },
				historyConfig: { initialHistoryInClientContent: true },
				tools: [{ functionDeclarations: [{ name: 'lookup', parametersJsonSchema: { type: 'object' } }] }],
			},
			providerFrameField: 'preserved',
		},
		{ clientContent: { turns: [{ role: 'user', parts: [{ text: 'Hello' }] }], turnComplete: false } },
		{ clientContent: { turnComplete: true } },
		{ realtimeInput: { audio } },
		{
			realtimeInput: {
				video: { mimeType: 'image/jpeg', data: 'AA==' },
				mediaResolution: { level: 'MEDIA_RESOLUTION_HIGH', futureDetail: true },
			},
		},
		{ realtimeInput: { text: 'Hello' } },
		{ realtimeInput: { activityStart: {} } },
		{ realtimeInput: { activityEnd: {} } },
		{ realtimeInput: { audioStreamEnd: true } },
		{ realtimeInput: { mediaChunks: [audio] } },
		{ toolResponse: { functionResponses: [{ id: 'call-1', name: 'lookup', response: { value: 1 } }] } },
		{ contextUpdate: { tools: { tools: [] } } },
		{
			contextUpdate: {
				systemInstruction: { parts: [{ text: 'Use the latest instructions.' }] },
				tools: { tools: [{ functionDeclarations: [{ name: 'lookup' }] }], futureWrapperField: true },
				futureUpdateField: { keep: null },
			},
		},
	])('preserves the original JSON frame: %j', (frame) => {
		const input: unknown = JSON.parse(JSON.stringify(frame));
		const parsed = GeminiLiveClientMessageSchema.parse(input);
		expect(parsed).toStrictEqual(input);
		expect(JSON.parse(JSON.stringify(parsed))).toStrictEqual(frame);
	});

	test.each([
		{},
		{ setup: {} },
		{ setup: { model: 'models/example' }, clientContent: { turnComplete: true } },
		{ realtimeInput: { text: 'Hello' }, contextUpdate: { tools: { tools: [] } } },
		{ contextUpdate: { tools: [] } },
		{ realtimeInput: { audio: { mimeType: 'audio/pcm', data: [0, 1] } } },
		{ realtimeInput: { mediaResolution: 'MEDIA_RESOLUTION_HIGH' } },
		{ setup: { model: 'models/example', generationConfig: { responseModalities: 'AUDIO' } } },
		{ toolResponse: { functionResponses: [{ name: 'lookup', response: {} }] } },
	])('rejects malformed known frames: %j', (frame) => {
		expect(GeminiLiveClientMessageSchema.safeParse(frame).success).toBe(false);
	});
});

describe('Gemini Live server frames', () => {
	test('accepts partial transcription frames without the text required on a complete audio part', () => {
		const frame = {
			serverContent: {
				inputTranscription: {},
				interimInputTranscription: { languageCode: 'zh', startOffset: '0s', future: null },
				outputTranscription: { finished: false, endOffset: '1.000s' },
			},
		};
		expect(GeminiLiveServerMessageSchema.parse(frame)).toStrictEqual(frame);
	});

	test.each([
		{ setupComplete: {} },
		{
			serverContent: {
				modelTurn: { role: 'model', parts: [{ inlineData: audio }] },
				outputTranscription: { text: 'Hi', endOffset: '0.2s', futureConfidence: 0.8 },
				waitingForInput: false,
			},
			usageMetadata: { promptTokenCount: 5, responseTokenCount: 0, responseTokensDetails: [{ modality: 'AUDIO' }] },
			voiceActivity: { type: 'ACTIVITY_END', audioOffset: '1.25s' },
		},
		{ serverContent: { interrupted: true } },
		{ serverContent: { turnComplete: true, interactionStatus: 'IDLE' } },
		{ serverContent: { interimInputTranscription: { text: 'Hello', startOffset: '0s' } } },
		{ usageMetadata: { totalTokenCount: 5 } },
		{ toolCall: { functionCalls: [{ id: 'call-1', name: 'lookup', args: { value: 1 } }] } },
		{ toolCallCancellation: { ids: ['call-1'] } },
		{ goAway: { timeLeft: '10s' } },
		{ sessionResumptionUpdate: { resumable: false } },
		{ sessionResumptionUpdate: { resumable: true, newHandle: 'next-session', lastConsumedClientMessageIndex: '42' } },
		{ futureServerEvent: { timestamp: 'future' } },
	])('preserves the original JSON frame: %j', (frame) => {
		const input: unknown = JSON.parse(JSON.stringify(frame));
		const parsed = GeminiLiveServerMessageSchema.parse(input);
		expect(parsed).toStrictEqual(input);
		expect(JSON.parse(JSON.stringify(parsed))).toStrictEqual(frame);
		expectTypeOf(parsed.usageMetadata?.responseTokenCount).toEqualTypeOf<number | undefined>();
	});

	test.each([
		{ setupComplete: {}, serverContent: { turnComplete: true } },
		{ usageMetadata: { responseTokenCount: '5' } },
		{ goAway: { timeLeft: 10 } },
	])('rejects malformed known frames: %j', (frame) => {
		expect(GeminiLiveServerMessageSchema.safeParse(frame).success).toBe(false);
	});
});
