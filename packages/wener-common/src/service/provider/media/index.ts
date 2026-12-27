import { decodeImageEventStream, decodeImageGeneration, encodeImageGeneration, type ImageWireProfile } from '@wener/client/api/generate-image/adapter';
import { type ArkMediaProfile, decodeVideoAcceptance, decodeVideoTask, encodeVideoGeneration, type VideoWireProfile } from '@wener/client/api/generate-video/adapter';
import { ApiType, getApiEndpointDefs } from '@wener/client/api/schema';
import { z } from 'zod';
import type { CliServiceConfig } from '../../config';
import { ImageOperations, type ImageService, ImageServiceCapability } from '../../image';
import type { ServiceProviderDefinition } from '../../registry';
import {
	type VideoCreateApiType, VideoOperations, type VideoReceiptObserver, VideoReceiptPort, type VideoService,
	VideoServiceCapability, VideoSubmissionUnknown, type VideoTaskBinding, VideoTaskBindingSchema,
	type VideoTaskRef, VideoTaskRefSchema,
} from '../../video';
import { type MediaConnection, MediaHttpError, mediaTransport, normalizeMediaBase } from './transport';

const origin = {
	'ark-cn-beijing': 'https://ark.cn-beijing.volces.com/',
	'modelark-ap-southeast': 'https://ark.ap-southeast.bytepluses.com/',
	'kling-4.0': 'https://api-singapore.klingai.com/',
};
const region = { 'ark-cn-beijing': 'cn-beijing', 'modelark-ap-southeast': 'ap-southeast', 'kling-4.0': 'singapore' };

function endpoint(apiType: ApiType, method: 'POST' | 'GET'): string {
	const endpoints = getApiEndpointDefs(apiType).filter((it) => it.methods?.includes(method));
	if (endpoints.length !== 1) throw new Error('Invalid configured media route declaration');
	return endpoints[0].path.replace('{version}', 'v1');
}

function nativeBase(profile: VideoWireProfile, baseUrl?: string): string {
	const base = normalizeMediaBase(baseUrl ?? origin[profile]);
	if (base !== origin[profile]) throw new TypeError('Media endpoint does not match the configured regional profile');
	return base;
}

const sharedOptions = {
	apiKey: z.string().trim().min(1).optional().describe('Bearer API key, optionally an environment reference.'),
	timeout: z.number().int().min(1).max(2_147_483_647).optional(),
};
const configuredModel = z.string().regex(/\S/u);
const taskScope = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u)
	.describe('Required public account/project/tenant identifier for task binding. Do not use a credential or reference.');

export const OpenAIImageServiceOptionsSchema = z.strictObject({ ...sharedOptions, model: configuredModel.optional() });
export const ArkMediaServiceOptionsSchema = z.strictObject({
	...sharedOptions,
	profile: z.enum(['ark-cn-beijing', 'modelark-ap-southeast']),
	imageModel: configuredModel.optional().describe('Seedream 4.0 model or endpoint.'),
	videoModel: configuredModel.optional().describe('Seedance 2.0 model or endpoint.'),
	taskScope: taskScope.optional(),
});
export const KlingVideoServiceOptionsSchema = z.strictObject({
	...sharedOptions,
	apiType: z.enum([ApiType.KlingTextToVideo, ApiType.KlingImageToVideo]),
	taskScope,
});

function assertWrite(options: MediaConnection, signal?: AbortSignal): void {
	signal?.throwIfAborted();
	if (options.readOnly) throw new Error('Selected media service is read-only');
}

function createImageService(
	name: string, profile: ImageWireProfile, apiType: ApiType, base: string, connection: MediaConnection & { model?: string },
): ImageService {
	const options = { ...connection };
	const send = mediaTransport({ ...options, timeout: options.timeout ?? 120_000 }, base);
	const nativePath = endpoint(apiType, 'POST');
	const path = apiType === ApiType.OpenAIImageGenerations && new URL(base).pathname.endsWith('/v1/')
		? nativePath.slice(3) : nativePath;
	return {
		type: name,
		readOnly: options.readOnly === true,
		async generate(request, call) {
			assertWrite(options, call?.signal);
			const body = encodeImageGeneration(profile, { ...request, model: request.model ?? options.model });
			try {
				const response = await send(path, 'POST', { body, signal: call?.signal, stream: body.stream === true });
				const responseId = response.headers.get('x-request-id') ?? undefined;
				let result;
				if (body.stream) {
					if (!response.headers.get('content-type')?.toLowerCase().startsWith('text/event-stream') || !response.body) {
						throw new Error('Expected an image event stream');
					}
					result = await decodeImageEventStream(profile, response.body, call?.signal);
				} else result = decodeImageGeneration(profile, await response.json());
				call?.signal?.throwIfAborted();
				return responseId === undefined ? result : { ...result, requestId: responseId };
			} catch (error) {
				call?.signal?.throwIfAborted();
				if (error instanceof MediaHttpError) throw error;
				throw new Error('Image API failed or returned an invalid result');
			}
		},
	};
}

export function createOpenAIImageService(options: MediaConnection & { model?: string } = {}) {
	const base = normalizeMediaBase(options.baseUrl ?? 'https://api.openai.com/');
	return createImageService('openai-image', 'openai-image', ApiType.OpenAIImageGenerations, base, options);
}

export function createArkImageService(options: MediaConnection & { profile: ArkMediaProfile; model?: string }) {
	const base = nativeBase(options.profile, options.baseUrl);
	return createImageService('ark', 'seedream-4.0', ApiType.ArkImageGeneration, base, options);
}

interface VideoConnection extends MediaConnection {
	service: string;
	taskScope?: string;
	model?: string;
	onAccepted?: VideoReceiptObserver;
}

function videoBinding(provider: string, profile: VideoWireProfile, connection: VideoConnection): VideoTaskBinding {
	const scope = taskScope.safeParse(connection.taskScope);
	if (!scope.success) throw new TypeError('A non-secret taskScope is required for resumable video tasks');
	return VideoTaskBindingSchema.parse({
		provider, profile, region: region[profile], endpoint: nativeBase(profile, connection.baseUrl), taskScope: scope.data,
	});
}

function ensureVideoRef(value: VideoTaskRef, service: string, apiType: VideoCreateApiType, binding: VideoTaskBinding): VideoTaskRef {
	const ref = VideoTaskRefSchema.parse(value);
	if (ref.service !== service || ref.apiType !== apiType || (Object.keys(binding) as Array<keyof VideoTaskBinding>)
		.some((key) => ref.binding[key] !== binding[key])) throw new TypeError('Video task ref does not match the configured service, API, region or task scope');
	return ref;
}

function createVideoService(
	provider: 'ark' | 'kling', profile: VideoWireProfile, apiType: VideoCreateApiType, connection: VideoConnection,
): VideoService {
	// Bind the transport, write permission and task scope to one configuration snapshot.
	const options = { ...connection };
	const base = nativeBase(profile, options.baseUrl);
	const send = mediaTransport({ ...options, timeout: options.timeout ?? 30_000 }, base);
	const createPath = endpoint(apiType, 'POST');
	const queryPath = endpoint(profile === 'kling-4.0' ? ApiType.KlingTasks : ApiType.ArkVideoTask, 'GET');
	const name = options.service;
	return {
		type: provider,
		readOnly: options.readOnly === true,
		async generate(request, call) {
			assertWrite(options, call?.signal);
			const binding = videoBinding(provider, profile, options);
			const body = encodeVideoGeneration(apiType, profile, { ...request, model: request.model ?? options.model });
			call?.signal?.throwIfAborted();
			let receipt;
			try {
				const response = await send(createPath, 'POST', { body, signal: call?.signal });
				// Decode even if cancellation arrived after the server response was made available.
				receipt = decodeVideoAcceptance({ service: name, apiType, binding }, await response.json());
				const requestId = receipt.requestId ?? response.headers.get('x-request-id') ?? undefined;
				if (requestId !== undefined) receipt = { ...receipt, requestId };
			} catch (error) {
				if (error instanceof MediaHttpError && error.status >= 400 && error.status < 500 && error.status !== 408) throw error;
				throw new VideoSubmissionUnknown();
			}
			// Validated receipt is delivered to the local trusted owner before the runtime's post-call abort check.
			options.onAccepted?.(name, receipt);
			return receipt;
		},
		async getTask(value, call) {
			call?.signal?.throwIfAborted();
			const ref = ensureVideoRef(value, name, apiType, videoBinding(provider, profile, options));
			const query = profile === 'kling-4.0'
				? `${queryPath}?${new URLSearchParams({ task_ids: ref.taskId })}`
				: queryPath.replace('{id}', encodeURIComponent(ref.taskId));
			try {
				const response = await send(query, 'GET', { signal: call?.signal });
				const data: unknown = await response.json();
				call?.signal?.throwIfAborted();
				return decodeVideoTask(ref, data);
			} catch (error) {
				call?.signal?.throwIfAborted();
				if (error instanceof MediaHttpError) throw error;
				throw new Error('Video task query failed or returned an invalid task');
			}
		},
	};
}

export function createKlingVideoService(options: VideoConnection & { apiType: typeof ApiType.KlingTextToVideo | typeof ApiType.KlingImageToVideo }) {
	return createVideoService('kling', 'kling-4.0', options.apiType, options);
}

export function createArkVideoService(options: VideoConnection & { profile: ArkMediaProfile }) {
	return createVideoService('ark', options.profile, ApiType.ArkVideoGeneration, options);
}

function configConnection(config: CliServiceConfig, fetch: typeof globalThis.fetch): MediaConnection {
	return { baseUrl: config.baseUrl, headers: config.headers, readOnly: config.readOnly !== false, fetch };
}

function optionData<T>(schema: z.ZodType<T>, config: Readonly<CliServiceConfig>): T {
	const checked = schema.safeParse(config.options ?? {});
	if (!checked.success) throw new TypeError('Invalid media service options');
	return checked.data;
}

function observer(port: unknown): VideoReceiptObserver | undefined {
	return typeof port === 'function' ? (port as VideoReceiptObserver) : undefined;
}

export const OpenAIImageServiceProvider: ServiceProviderDefinition<ImageService> = {
	name: 'openai-image',
	provides: [ImageServiceCapability],
	optionsSchema: OpenAIImageServiceOptionsSchema,
	operations: ImageOperations,
	create({ config, fetch }) {
		return { image: createOpenAIImageService({ ...configConnection(config, fetch), ...optionData(OpenAIImageServiceOptionsSchema, config) }) };
	},
};

export const KlingVideoServiceProvider: ServiceProviderDefinition<VideoService> = {
	name: 'kling',
	provides: [VideoServiceCapability],
	localRuntimeOnly: true,
	optionsSchema: KlingVideoServiceOptionsSchema,
	checkConfig(config) {
		optionData(KlingVideoServiceOptionsSchema, config);
		nativeBase('kling-4.0', config.baseUrl);
	},
	operations: VideoOperations,
	create({ name, config, fetch, hostPorts }) {
		return { video: createKlingVideoService({
			...configConnection(config, fetch), ...optionData(KlingVideoServiceOptionsSchema, config),
			service: name, onAccepted: observer(hostPorts?.[VideoReceiptPort]),
		}) };
	},
};

export const ArkMediaServiceProvider: ServiceProviderDefinition<ImageService | VideoService> = {
	name: 'ark',
	provides: [ImageServiceCapability, VideoServiceCapability],
	localRuntimeOnly: true,
	optionsSchema: ArkMediaServiceOptionsSchema,
	checkConfig(config) {
		const { profile } = optionData(ArkMediaServiceOptionsSchema, config);
		nativeBase(profile, config.baseUrl);
	},
	operations: { ...ImageOperations, ...VideoOperations },
	create({ name, config, fetch, hostPorts }) {
		const { imageModel, videoModel, ...settings } = optionData(ArkMediaServiceOptionsSchema, config);
		const conn = { ...configConnection(config, fetch), ...settings };
		return {
			image: createArkImageService({ ...conn, model: imageModel }),
			video: createArkVideoService({ ...conn, service: name, model: videoModel, onAccepted: observer(hostPorts?.[VideoReceiptPort]) }),
		};
	},
};
