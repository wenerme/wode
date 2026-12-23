import type { OpenAiTtsClientOptions } from '@wener/client/tts';
import { TTS_MAX_AUDIO_BYTES } from '@wener/client/tts';
import { z } from 'zod';

const label = z.string().trim().min(1).max(256);
const timeoutMs = z.number().int().min(1).max(2_147_483_647).optional();
const maxAudioBytes = z.number().int().min(1).max(TTS_MAX_AUDIO_BYTES).optional();
export const EdgeTtsServiceOptionsSchema = z.strictObject({ voice: label.optional(), timeoutMs, maxAudioBytes });
export const OpenAiTtsServiceOptionsSchema = z
	.strictObject({
		apiKey: z
			.string()
			.min(1)
			.refine((v) => !/[\r\n]/u.test(v))
			.meta({ 'x-sensitive': true })
			.optional(),
		model: label.optional(),
		voice: label.optional(),
		timeoutMs,
		maxAudioBytes,
	});
export const EdgeTtsServiceConfigSchema = z.object({ options: EdgeTtsServiceOptionsSchema.default({}) });
export const OpenAiTtsServiceConfigSchema = z.object({
	baseUrl: z.url().optional(),
	options: OpenAiTtsServiceOptionsSchema.default({}),
});
export type EdgeTtsServiceOptions = z.input<typeof EdgeTtsServiceOptionsSchema>;
export type OpenAiTtsServiceOptions = z.input<typeof OpenAiTtsServiceOptionsSchema>;

/** Validate the already resolved provider connection settings. */
export function resolveOpenAiTtsConnectionOptions(config: unknown): OpenAiTtsClientOptions {
	try {
		const { baseUrl, options } = OpenAiTtsServiceConfigSchema.parse(config);
		return { ...options, baseUrl };
	} catch {
		throw new TypeError('Invalid OpenAI TTS configuration');
	}
}
