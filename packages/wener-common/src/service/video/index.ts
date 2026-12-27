import { type VideoGenerator, VideoGenerationRequestSchema, type VideoTask, type VideoTaskRef, VideoTaskRefSchema, VideoTaskSchema } from '@wener/client/api/generate-video/schema';
import { oc } from '@orpc/contract';
import { defineServiceCapability } from '../registry';
import { defineContractOperation, type ServiceToolMeta } from '../runtime/contract';

export * from '@wener/client/api/generate-video/schema';
export * from './wait';

export interface VideoService extends VideoGenerator {
	readonly type: string;
	readonly readOnly: boolean;
	getTask(ref: VideoTaskRef, options?: { signal?: AbortSignal }): Promise<VideoTask>;
}

const write: ServiceToolMeta = { writeRisk: 'write', destructiveHint: false };
const read: ServiceToolMeta = { readOnlyHint: true, destructiveHint: false };
export const VideoServiceCapability = defineServiceCapability<VideoService>('video');
export const VideoServiceContract = {
	'generate-video': oc.input(VideoGenerationRequestSchema).output(VideoTaskSchema).meta(write),
	'video-task': oc.input(VideoTaskRefSchema).output(VideoTaskSchema).meta(read),
};
export const VideoOperations = {
	'generate-video': defineContractOperation({
		capability: VideoServiceCapability,
		contract: VideoServiceContract['generate-video'],
		invoke: (service, input, options) => service.generate(input, options),
	}),
	'video-task': defineContractOperation({
		capability: VideoServiceCapability,
		contract: VideoServiceContract['video-task'],
		invoke: (service, input, options) => service.getTask(input, options),
	}),
};

/** Local, trusted host port: never marshalled as request input or sourced from a vendor response extension. */
export type VideoReceiptObserver = (service: string, task: VideoTask) => void;
export const VideoReceiptPort = 'acceptVideoTask';

export class VideoSubmissionUnknown extends Error {
	constructor() {
		super('Video submission outcome is unknown; this request was not retried');
		this.name = 'VideoSubmissionUnknown';
	}
}
