import { describe, expect, test } from 'vitest';
import {
	GeminiGenerateContentRequestSchema,
	GeminiGenerateContentResponseSchema,
	GeminiPartSchema,
} from './GeminiGenerateContentSchema';

describe('Gemini GenerateContent schemas', () => {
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
