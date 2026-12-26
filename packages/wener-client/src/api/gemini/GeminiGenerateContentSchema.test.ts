import { describe, expect, expectTypeOf, test } from 'vitest';
import {
	GeminiGenerateContentRequestSchema,
	GeminiGenerateContentResponseSchema,
	GeminiPartSchema,
} from './GeminiGenerateContentSchema';

describe('Gemini GenerateContent schemas', () => {
	test('keeps native transcription options inside generationConfig without supplying defaults', () => {
		const contents = [{ parts: [{ fileData: { fileUri: 'files/audio-1', mimeType: 'audio/wav' } }] }];
		for (const audioTranscriptionConfig of [
			{},
			{ mode: 'SMART', sourceText: '  original text  ', languageCodes: [], customVocabulary: ['Gemini'] },
			{ mode: 'FUTURE_MODE', wordTimestamp: false, diarization: true, futureOption: null },
			{ languageAuto: { providerField: null } },
			{ languageHints: { languageCodes: ['zh-Hans'], futureField: true }, adaptationPhrases: ['Wode'] },
		]) {
			const request = { contents, generationConfig: { audioTranscriptionConfig } };
			const parsed = GeminiGenerateContentRequestSchema.parse(request);
			expect(parsed).toStrictEqual(request);
			expectTypeOf(parsed.generationConfig?.audioTranscriptionConfig?.sourceText).toEqualTypeOf<string | undefined>();
		}
		expect(GeminiGenerateContentRequestSchema.parse({ contents })).toStrictEqual({ contents });
		for (const audioTranscriptionConfig of [null, { wordTimestamp: 'true' }, { sourceText: null }, { mode: 2 }]) {
			const request = { contents, generationConfig: { audioTranscriptionConfig } };
			expect(GeminiGenerateContentRequestSchema.safeParse(request).success).toBe(false);
		}
	});

	test('preserves audio part transcripts and word durations on response and replay', () => {
		const audioTranscription = {
			text: '  hello world  ',
			languageCode: 'en-US',
			speakerLabel: 'spk_1',
			words: [{ word: 'hello', startOffset: '0s', endOffset: '0.123456789s', extra: null }, { word: 'world' }],
			providerField: { keep: null },
		};
		const content = {
			role: 'model',
			parts: [{ inlineData: { mimeType: 'audio/wav', data: 'AA==' }, audioTranscription }],
		};
		const response = { candidates: [{ content }] };
		const parsed = GeminiGenerateContentResponseSchema.parse(response);
		expect(parsed).toStrictEqual(response);
		const transcript = parsed.candidates?.[0]?.content?.parts?.[0]?.audioTranscription;
		expectTypeOf(transcript?.text).toEqualTypeOf<string | undefined>();
		expectTypeOf(transcript?.languageCode).toEqualTypeOf<string | undefined>();
		expectTypeOf(transcript?.words?.[0]?.startOffset).toEqualTypeOf<string | undefined>();
		const history = { contents: [content] };
		expect(GeminiGenerateContentRequestSchema.parse(history)).toStrictEqual(history);
		const emptyText = { audioTranscription: { text: '' } };
		expect(GeminiPartSchema.parse(emptyText)).toStrictEqual(emptyText);
	});

	test('requires segment text and each word, and does not coerce offsets or language codes', () => {
		for (const audioTranscription of [
			null,
			{},
			{ text: null },
			{ text: 'hello', languageCode: 1 },
			{ text: 'hello', speakerLabel: false },
			{ text: 'hello', words: [{ startOffset: '0s' }] },
			{ text: 'hello', words: [{ word: 'hello', endOffset: 1 }] },
		]) {
			expect(GeminiPartSchema.safeParse({ audioTranscription }).success).toBe(false);
		}
	});

	test('preserves media metadata as native optional part fields', () => {
		const parts = [
			{ fileData: { fileUri: 'files/audio-1' }, audioMetadata: { startOffset: '0.5s', providerField: null } },
			{ fileData: { fileUri: 'files/doc-1' }, documentMetadata: { startPage: 1, endPage: 2, contentLayers: [] } },
			{ fileData: { fileUri: 'files/image-1' }, imageMetadata: {} },
			{ fileData: { fileUri: 'files/sheet-1' }, spreadsheetMetadata: { sheetIndex: 1, visibleCells: 'A1:B3' } },
			{
				fileData: { fileUri: 'files/video-1', mimeType: 'video/mp4' },
				mediaProcessing: 'AUTO',
				videoMetadata: { contentLayers: ['FRAMES', 'PROVIDER_LAYER'], fps: 0.5 },
			},
			{ text: 'read this', speechMetadata: { speaker: 'speaker-1', style: 'calm', providerField: null } },
		];
		const request = { contents: [{ role: 'user', parts }] };
		expect(GeminiGenerateContentRequestSchema.parse(request)).toStrictEqual(request);
		expect(GeminiPartSchema.parse({ text: 'unchanged' })).toStrictEqual({ text: 'unchanged' });
		expect(GeminiPartSchema.safeParse({ audioMetadata: { endOffset: 2 } }).success).toBe(false);
		expect(GeminiPartSchema.safeParse({ spreadsheetMetadata: { sheetIndex: 0.5 } }).success).toBe(false);
		expect(GeminiPartSchema.safeParse({ videoMetadata: { contentLayers: 'FRAMES' } }).success).toBe(false);
	});

	test('keeps the Developer response-format object and the Vertex array in their wire forms', () => {
		const responseFormat = {
			text: { mimeType: 'application/json', schema: { type: 'object' }, providerField: null },
			audio: { mimeType: 'audio/mpeg', sampleRate: 24000, bitRate: 64000, delivery: 'INLINE' },
			image: { mimeType: 'image/png', aspectRatio: '1:1', imageSize: '2K' },
		};
		const request = {
			contents: [{ parts: [{ text: 'describe' }] }],
			generationConfig: {
				responseFormat,
				thinkingConfig: { thinkingLevel: 'XHIGH' },
				imageConfig: { imageSize: '2K', background: 'TRANSPARENT', task: 'PROVIDER_TASK' },
			},
		};
		expect(GeminiGenerateContentRequestSchema.parse(request)).toStrictEqual(request);
		const vertex = {
			...request,
			generationConfig: { ...request.generationConfig, responseFormat: [{ text: responseFormat.text }] },
		};
		expect(GeminiGenerateContentRequestSchema.parse(vertex)).toStrictEqual(vertex);
		expect(() =>
			GeminiGenerateContentRequestSchema.parse({
				...request,
				generationConfig: { responseFormat: { audio: { sampleRate: '24000' } } },
			}),
		).toThrow();
	});

	test('preserves integer Developer and fractional Vertex topK values without coercion', () => {
		const request = { contents: [{ parts: [{ text: 'hello' }] }] };
		for (const topK of [40, 40.5]) {
			const input = { ...request, generationConfig: { topK, providerOption: null } };
			expect(GeminiGenerateContentRequestSchema.parse(input)).toStrictEqual(input);
		}
		expect(GeminiGenerateContentRequestSchema.parse(request)).toStrictEqual(request);
		for (const topK of [null, '40', true]) {
			expect(GeminiGenerateContentRequestSchema.safeParse({ ...request, generationConfig: { topK } }).success).toBe(
				false,
			);
		}
	});

	test('解析多模态、function tool和generation config请求', () => {
		const request = GeminiGenerateContentRequestSchema.parse({
			contents: [
				{
					role: 'user',
					parts: [
						{ text: 'describe', mediaResolution: { level: 'MEDIA_RESOLUTION_HIGH' } },
						{ inlineData: { mimeType: 'image/png', data: 'AA==' } },
					],
				},
			],
			systemInstruction: { parts: [{ text: 'be concise' }] },
			tools: [
				{
					functionDeclarations: [{ name: 'lookup', parametersJsonSchema: { type: 'object', properties: {} } }],
				},
			],
			toolConfig: {
				functionCallingConfig: { mode: 'ANY', allowedFunctionNames: ['lookup'] },
				includeServerSideToolInvocations: true,
			},
			generationConfig: {
				maxOutputTokens: 256,
				responseMimeType: 'application/json',
				thinkingConfig: { includeThoughts: true, thinkingBudget: 64 },
				audioTimestamp: true,
				enableAffectiveDialog: true,
				routingConfig: { autoMode: {} },
			},
		});

		expect(request).toMatchObject({
			contents: [{ role: 'user' }],
			generationConfig: { maxOutputTokens: 256 },
		});
	});

	test('解析candidate、functionCall和usageMetadata响应', () => {
		const response = GeminiGenerateContentResponseSchema.parse({
			candidates: [
				{
					index: 0,
					content: {
						role: 'model',
						parts: [{ text: 'done' }, { functionCall: { name: 'lookup', args: { id: 1 } } }],
					},
					finishReason: 'STOP',
				},
			],
			usageMetadata: {
				promptTokenCount: 8,
				candidatesTokenCount: 5,
				totalTokenCount: 13,
				thoughtsTokenCount: 2,
			},
			modelVersion: 'gemini-private',
			responseId: 'response-1',
		});

		expect(response).toMatchObject({ usageMetadata: { totalTokenCount: 13 }, modelVersion: 'gemini-private' });
	});

	test('keeps continuation tokens and top-level request options in their wire positions', () => {
		const token = 'YQ==';
		const response = { candidates: [{ finishReason: 'CONTINUATION', continuationToken: token, providerField: null }] };
		expect(GeminiGenerateContentResponseSchema.parse(response)).toStrictEqual(response);
		const request = {
			contents: [{ parts: [{ text: 'Continue' }] }],
			continuationToken: token,
			cacheControl: { mode: 'OFF', providerCacheOption: true },
			store: false,
			labels: { suite: 'offline' },
			serviceTier: 'flex',
		};
		expect(GeminiGenerateContentRequestSchema.parse(request)).toStrictEqual(request);
		expect(GeminiGenerateContentRequestSchema.safeParse({ ...request, continuationToken: true }).success).toBe(false);
	});

	test('保留扩展字段、未知结束原因及零和负数整数', () => {
		const request = {
			contents: [{ role: 'provider-role', parts: [{ text: 'hi', providerPart: { keep: true } }] }],
			generationConfig: { candidateCount: 0, maxOutputTokens: -1, topK: -2 },
		};
		expect(GeminiGenerateContentRequestSchema.parse(request)).toStrictEqual(request);

		const response = {
			candidates: [{ index: -1, finishReason: 'PROVIDER_FINISHED', content: { parts: [] } }],
			usageMetadata: { promptTokenCount: -1, candidatesTokenCount: 0, totalTokenCount: -1, serviceTier: 'flex' },
			providerResponse: { keep: true },
		};
		expect(GeminiGenerateContentResponseSchema.parse(response)).toStrictEqual(response);
	});
});
