import { z } from 'zod';

// Responses HTTP media wire types from openai@7.80.0, not the WebSocket buffer protocol.
const audioFormat = z.discriminatedUnion('type', [
	z.looseObject({ type: z.enum(['audio/wav', 'audio/mpeg', 'audio/mp4', 'audio/webm', 'audio/ogg']) }),
	z.looseObject({ type: z.literal('audio/pcm'), sample_rate: z.number().describe('PCM sample rate in hertz') }),
]);
const mediaCacheBreakpoint = z.looseObject({ mode: z.literal('explicit'), ttl: z.enum(['30m', '12h']).optional() });
const inputAudio = {
	type: z.literal('input_audio'),
	format: audioFormat.optional(),
	prompt_cache_breakpoint: mediaCacheBreakpoint.nullish(),
};

export const OpenAIResponseInputAudioContentPartSchema = z.union([
	z.looseObject({ ...inputAudio, audio_url: z.string(), file_id: z.never().optional() }),
	z.looseObject({ ...inputAudio, file_id: z.string(), audio_url: z.never().optional() }),
]);

export const OpenAIResponseReturnedInputAudioContentPartSchema = z.looseObject({
	type: z.literal('input_audio'),
	audio_url: z.string().optional(),
	file_id: z.string().optional(),
	format: z.looseObject({ type: z.string(), sample_rate: z.number().optional() }).optional(),
	prompt_cache_breakpoint: mediaCacheBreakpoint.optional(),
});

// Tool output audio has its own open encoding descriptor and nullable cache breakpoint.
const toolAudio = {
	type: z.literal('input_audio'),
	format: z.looseObject({ type: z.string(), sample_rate: z.number().optional() }).optional(),
	prompt_cache_breakpoint: mediaCacheBreakpoint.nullish(),
};
export const OpenAIResponseToolAudioContentPartSchema = z.union([
	z.looseObject({ ...toolAudio, audio_url: z.string(), file_id: z.never().optional() }),
	z.looseObject({ ...toolAudio, file_id: z.string(), audio_url: z.never().optional() }),
]);

const videoReference = {
	type: z.literal('input_video_reference'),
	prompt_cache_breakpoint: mediaCacheBreakpoint.nullish(),
};
export const OpenAIResponseInputVideoReferenceSchema = z.discriminatedUnion('execution', [
	z.looseObject({ ...videoReference, execution: z.literal('client'), video_id: z.string() }),
	z.looseObject({ ...videoReference, execution: z.literal('server'), file_id: z.string() }),
]);

const videoExecution = z.enum(['client', 'server']);
const videoReadStatus = z.enum(['in_progress', 'completed', 'incomplete']);
const videoModalities = z.array(z.enum(['frames', 'audio']));
const videoSize = z.looseObject({ height: z.number(), width: z.number() });
const videoFrameOptions = z.looseObject({
	fps: z.number(),
	crop: videoSize.extend({ x: z.number(), y: z.number() }).nullish(),
	size: videoSize.nullish(),
});
const videoMetadata = videoSize.extend({
	duration_seconds: z.number(),
	has_audio: z.boolean(),
	source_fps: z.number().optional(),
});
const videoAudioInput = z.looseObject({ start_seconds: z.number(), audio_url: z.string() });
const videoFrameInput = z.looseObject({ timestamp_seconds: z.number(), image_url: z.string() });
const videoMediaInput = z.looseObject({
	audio: videoAudioInput.nullish(),
	frames: z.array(videoFrameInput).nullish(),
	prompt_cache_breakpoint: mediaCacheBreakpoint.nullish(),
});
const videoMedia = z.looseObject({
	audio: videoAudioInput.extend({ audio_url: z.string().optional() }).optional(),
	frames: z.array(videoFrameInput.extend({ image_url: z.string().optional() })).optional(),
	prompt_cache_breakpoint: mediaCacheBreakpoint.optional(),
});
const videoCallIds = { id: z.string(), call_id: z.string() };

export const OpenAIResponseVideoReadToolSchema = z.looseObject({
	type: z.literal('video_read'),
	execution: videoExecution,
});

export const OpenAIResponseVideoMetadataCallItemSchema = z.looseObject({
	...videoCallIds,
	type: z.literal('video_metadata_call'),
	execution: videoExecution,
	file_id: z.string().optional(),
	video_id: z.string().optional(),
});

export const OpenAIResponseVideoMetadataCallInputItemSchema = OpenAIResponseVideoMetadataCallItemSchema.extend({
	file_id: z.string().nullish(),
	video_id: z.string().nullish(),
});

export const OpenAIResponseVideoMetadataCallOutputItemSchema = z.looseObject({
	...videoCallIds,
	type: z.literal('video_metadata_call_output'),
	execution: videoExecution,
	output: z.union([videoMetadata, z.string()]),
});

export const OpenAIResponseVideoMetadataCallOutputInputItemSchema = z.union([
	OpenAIResponseVideoMetadataCallOutputItemSchema.extend({
		id: z.string().nullish(),
		execution: z.literal('client').optional(),
		output: videoMetadata.extend({ source_fps: z.number() }),
	}),
	OpenAIResponseVideoMetadataCallOutputItemSchema.extend({
		id: z.string().nullish(),
		execution: z.literal('server'),
		output: z.union([videoMetadata.extend({ source_fps: z.number().nullish() }), z.string()]),
	}),
]);

export const OpenAIResponseVideoReadCallItemSchema = z.looseObject({
	...videoCallIds,
	type: z.literal('video_read_call'),
	status: videoReadStatus,
	execution: videoExecution.optional(),
	start_seconds: z.number().optional(),
	end_seconds: z.number().optional(),
	modalities: videoModalities.optional(),
	compression: z.number().optional(),
	file_id: z.string().optional(),
	video_id: z.string().optional(),
	frames: videoFrameOptions.optional(),
});

export const OpenAIResponseVideoReadCallInputItemSchema = OpenAIResponseVideoReadCallItemSchema.extend({
	status: z.literal('completed'),
	execution: videoExecution,
	start_seconds: z.number(),
	end_seconds: z.number(),
	modalities: videoModalities,
	compression: z.number().nullish(),
	file_id: z.string().nullish(),
	video_id: z.string().nullish(),
	frames: videoFrameOptions.nullish(),
});

export const OpenAIResponseVideoReadCallOutputItemSchema = z.looseObject({
	...videoCallIds,
	type: z.literal('video_read_call_output'),
	execution: videoExecution,
	status: videoReadStatus,
	output: z.union([videoMedia, z.string()]).optional(),
});

export const OpenAIResponseVideoReadCallOutputInputItemSchema = OpenAIResponseVideoReadCallOutputItemSchema.extend({
	id: z.string().nullish(),
	status: z.literal('completed'),
	output: z.union([videoMediaInput, z.string()]),
});
