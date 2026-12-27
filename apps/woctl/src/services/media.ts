import { type CliOption, type CliOptions, CliUsageError } from '@wener/common/cli';
import { serviceCliConfirmWrite } from '@wener/common/service/cli';
import { ImageGenerationRequestSchema, ImageGenerationResultSchema, type MediaArtifact } from '@wener/common/service/image';
import type { ServiceRuntimeClient } from '@wener/common/service/runtime';
import {
	isTerminalVideoTask, type MediaInput, VideoGenerationRequestSchema, VideoMaxPollMs, VideoMaxWaitMs,
	type VideoTask, type VideoTaskRef, VideoTaskRefSchema, VideoTaskSchema, VideoWaitInterrupted, waitForVideoTask,
} from '@wener/common/service/video';
import { optionNumber, optionString, optionStrings, readCommandText, writeCommandOutput } from '../command-utils';
import { booleanOption, capabilityOptions, listCapabilityServices, selectCapabilityService } from '../commands/service-capability';
import type { CliExecution, WoctlCommand } from '../createCli';

const outputFileOption: CliOption = { name: 'output-file', repeatable: true, description: 'Save final artifacts to explicit file paths' };
const inputOptions: readonly CliOption[] = [
	...capabilityOptions.filter(({ name }) => name !== 'raw'),
	{ name: 'yes', type: 'boolean', description: 'Confirm one media creation' },
	{ name: 'input', description: 'Read one neutral JSON request from @file or stdin (-)' },
	{ name: 'model', description: 'Model or endpoint in the selected service' },
	outputFileOption,
	{ name: 'watermark', type: 'boolean', negatable: true, description: 'Control the watermark when supported' },
];
const waitOptions: readonly CliOption[] = [
	{ name: 'wait-timeout-ms', description: 'Maximum time for task queries in milliseconds' },
	{ name: 'poll-ms', description: 'Minimum interval between task queries' },
];
const positive = { min: 1, integer: true };

function waitLimits(options: CliOptions) {
	return {
		timeoutMs: optionNumber(options, 'wait-timeout-ms', { ...positive, max: VideoMaxWaitMs }),
		pollMs: optionNumber(options, 'poll-ms', { ...positive, max: VideoMaxPollMs }),
	};
}

function selection(options: CliOptions, context: CliExecution, capability: 'image' | 'video'): string {
	const resolved = context.getConfigContext(options);
	const service = selectCapabilityService(context, resolved, capability, options);
	serviceCliConfirmWrite('write', options, resolved.services[service].readOnly !== false, `${capability} generation`);
	return service;
}

function orderedImages(options: CliOptions): MediaInput[] | undefined {
	const items: MediaInput[] = [];
	const first = optionString(options, 'first-frame');
	if (first) items.push({ kind: 'image', role: 'first-frame', source: { url: first } });
	for (const url of optionStrings(options, 'middle-frame')) items.push({ kind: 'image', role: 'middle-frame', source: { url } });
	const last = optionString(options, 'last-frame');
	if (last) items.push({ kind: 'image', role: 'last-frame', source: { url: last } });
	return items.length ? items : undefined;
}

async function inputObject(input: string | undefined, flags: Record<string, unknown>, context: CliExecution): Promise<unknown> {
	if (input === undefined) return Object.fromEntries(Object.entries(flags).filter(([, value]) => value !== undefined));
	if (input !== '-' && (!input.startsWith('@') || input.length < 2)) throw new CliUsageError('--input expects @file or -');
	if (Object.values(flags).some((value) => value !== undefined)) throw new CliUsageError('--input cannot be combined with generation flags or a prompt');
	return readJson(input, context);
}

async function readJson(value: string, context: CliExecution): Promise<unknown> {
	const text = await readCommandText(value, context);
	try { return JSON.parse(text); } catch { throw new CliUsageError('Expected valid JSON input'); }
}

function fileTargets(options: CliOptions, context: CliExecution): string[] {
	const paths = optionStrings(options, 'output-file');
	if (paths.some((path) => !path.trim() || path === '-') || new Set(paths).size !== paths.length) {
		throw new CliUsageError('Use distinct explicit --output-file paths');
	}
	if (paths.length && !context.host.writeBytes) throw new CliUsageError('Host does not support binary file output');
	return paths;
}

async function saveArtifacts(artifacts: readonly MediaArtifact[], paths: readonly string[], context: CliExecution) {
	if (!paths.length) return undefined;
	const files = artifacts.filter(({ kind }) => kind !== 'preview');
	if (files.length !== paths.length) throw new CliUsageError('Specify one explicit --output-file for each final artifact');
	for (const [index, { source }] of files.entries()) {
		context.signal.throwIfAborted();
		let bytes: Uint8Array;
		if ('base64' in source) bytes = Uint8Array.from(atob(source.base64), (char) => char.charCodeAt(0));
		else {
			// This is a separate, unauthenticated download; no provider headers or cookies are forwarded.
			const response = await (context.host.fetch ?? globalThis.fetch)(source.url, {
				credentials: 'omit', redirect: 'error', signal: context.signal,
			});
			if (!response.ok) {
				void response.body?.cancel().catch(() => {});
				throw new Error('Media artifact download failed');
			}
			bytes = new Uint8Array(await response.arrayBuffer());
		}
		context.signal.throwIfAborted();
		await context.host.writeBytes!(paths[index], bytes, { signal: context.signal });
	}
	return paths;
}

function jsonOutput(value: unknown, options: CliOptions, context: CliExecution) {
	const explicit = options.json !== undefined || options.output !== undefined || options.format !== undefined;
	writeCommandOutput(value, explicit ? options : { ...options, json: true }, context);
}

function videoTask(runtime: ServiceRuntimeClient, ref: VideoTaskRef, signal: AbortSignal) {
	return runtime.call({ params: { service: ref.service }, body: { toolName: 'video-task', input: ref } }, { signal })
		.then((value) => VideoTaskSchema.parse(value));
}

function failureCode(task: VideoTask): number {
	return task.status === 'failed' || task.status === 'cancelled' || task.status === 'expired' ? 1 : 0;
}

/** Only called for an already validated receipt, at most once; regular output still checks cancellation. */
function interruptedReceipt(task: VideoTask, error: unknown, context: CliExecution) {
	const stop = context.signal.aborted ? 'aborted' : error instanceof VideoWaitInterrupted ? error.reason : 'query-or-output-failed';
	context.stdout(`${JSON.stringify({ ...task, stop })}\n`);
	context.stderr?.(stop === 'aborted' ? 'Video operation interrupted; task ref retained' :
		stop === 'timeout' ? 'Video wait reached its deadline; task ref retained' : 'Video task is already accepted; use its ref to check the result');
	return { exitCode: stop === 'aborted' ? 130 : stop === 'timeout' ? 124 : 1 };
}

export function createImageCommand(): WoctlCommand {
	return {
		name: 'image', description: 'Image generation through a configured service', serviceCapability: 'image',
		commands: [{
			name: 'gen', description: 'Generate images once', output: 'custom', arguments: '[prompt...]',
			options: [
				...inputOptions,
				{ name: 'size', description: 'Provider-supported size or resolution' },
				{ name: 'count', description: 'Exact image count where supported' },
				{ name: 'max-group-images', description: 'Maximum size of a generated group, not an exact count' },
				{ name: 'response-format', description: 'url or base64' },
				{ name: 'reference-image', repeatable: true, description: 'Reference image URL where supported' },
				{ name: 'stream', type: 'boolean', negatable: true, description: 'Consume image events, preserving previews separately' },
				{ name: 'partial-images', description: 'Number of requested previews where supported' },
			],
			async run({ args, options }, context) {
				if (options['list-services']) return listCapabilityServices(context, options, 'image');
				const service = selection(options, context, 'image');
				const paths = fileTargets(options, context);
				const refs = optionStrings(options, 'reference-image');
				const value = await inputObject(optionString(options, 'input'), {
					prompt: args.length ? args.join(' ') : undefined, model: optionString(options, 'model'),
					size: optionString(options, 'size'), count: optionNumber(options, 'count', positive),
					maxGroupImages: optionNumber(options, 'max-group-images', positive), responseFormat: optionString(options, 'response-format'),
					inputs: refs.length ? refs.map((url) => ({ kind: 'image', role: 'reference', source: { url } })) : undefined,
					watermark: booleanOption(options, 'watermark'), stream: booleanOption(options, 'stream'),
					partialImages: optionNumber(options, 'partial-images', { min: 0, max: 3, integer: true }),
				}, context);
				const input = ImageGenerationRequestSchema.safeParse(value);
				if (!input.success) throw new CliUsageError('Invalid image generation request');
				return context.withServices(options, async (runtime) => {
					const result = ImageGenerationResultSchema.parse(await runtime.call(
						{ params: { service }, body: { toolName: 'generate-image', input: input.data } }, { signal: context.signal },
					));
					if (paths.length && result.artifacts.filter(({ kind }) => kind === 'image').length !== paths.length) {
						context.stderr?.('Specify one explicit --output-file for each final artifact; none were saved');
						jsonOutput(result, options, context);
						return { exitCode: 1 };
					}
					const files = await saveArtifacts(result.artifacts, paths, context);
					jsonOutput(files ? { ...result, files } : result, options, context);
					return { exitCode: result.artifacts.some(({ kind }) => kind === 'image') ? 0 : 1 };
				});
			},
		}],
	};
}

async function generateVideo(args: readonly string[], options: CliOptions, context: CliExecution) {
	if (options['list-services']) return listCapabilityServices(context, options, 'video');
	const service = selection(options, context, 'video');
	const paths = fileTargets(options, context);
	const noWait = options.wait === false;
	if (noWait && (paths.length || options['wait-timeout-ms'] !== undefined || options['poll-ms'] !== undefined)) {
		throw new CliUsageError('--no-wait cannot be combined with file output or wait options');
	}
	const limits = waitLimits(options);
	const value = await inputObject(optionString(options, 'input'), {
		prompt: args.length ? args.join(' ') : undefined, model: optionString(options, 'model'),
		durationSeconds: optionNumber(options, 'duration', { min: 0 }), resolution: optionString(options, 'resolution'),
		aspectRatio: optionString(options, 'aspect-ratio'), seed: optionNumber(options, 'seed', { min: -1, integer: true }),
		watermark: booleanOption(options, 'watermark'), generateAudio: booleanOption(options, 'audio'),
		returnLastFrame: booleanOption(options, 'last-frame-output'), inputs: orderedImages(options),
	}, context);
	const input = VideoGenerationRequestSchema.safeParse(value);
	if (!input.success) throw new CliUsageError('Invalid video generation request');
	let receipt: VideoTask | undefined;
	let published = false;
	try {
		return await context.withServices(options, async (runtime) => {
			const created = VideoTaskSchema.parse(await runtime.call(
				{ params: { service }, body: { toolName: 'generate-video', input: input.data } }, { signal: context.signal },
			));
			if (!receipt || receipt.ref.taskId !== created.ref.taskId) throw new Error('Local video receipt was not captured');
			context.signal.throwIfAborted();
			const task = noWait || isTerminalVideoTask(created) ? created : await waitForVideoTask(
				(ref, { signal }) => videoTask(runtime, ref, signal), created.ref, { ...limits, signal: context.signal },
			);
			const files = task.status === 'succeeded' ? await saveArtifacts(task.artifacts, paths, context) : undefined;
			jsonOutput(files ? { ...task, files } : task, options, context);
			published = true;
			return { exitCode: failureCode(task) };
		}, undefined, { service, accept: (task) => { receipt = task; } });
	} catch (error) {
		if (!receipt || published) throw error;
		return interruptedReceipt(receipt, error, context);
	}
}

async function resumeVideo(wait: boolean, args: readonly string[], options: CliOptions, context: CliExecution) {
	const explicit = optionString(options, 'ref');
	if (args.length + Number(explicit !== undefined) !== 1) throw new CliUsageError('Provide one task ref as JSON, @file or -');
	const limits = waitLimits(options);
	const paths = fileTargets(options, context);
	const value = await readJson(explicit ?? args[0], context);
	const input = VideoTaskRefSchema.safeParse(value && typeof value === 'object' && 'ref' in value ? value.ref : value);
	if (!input.success) throw new CliUsageError('Invalid video task ref');
	const ref = input.data;
	if (options.service !== undefined && options.service !== ref.service) throw new CliUsageError('Video task ref is for a different service');
	const resolved = context.getConfigContext(options);
	if (!Object.hasOwn(resolved.services, ref.service)) throw new CliUsageError('The original video service is absent or disabled');
	try {
		return await context.withServices(options, async (runtime) => {
			const task = wait ? await waitForVideoTask((current, { signal }) => videoTask(runtime, current, signal), ref, { ...limits, signal: context.signal })
				: await videoTask(runtime, ref, context.signal);
			const files = task.status === 'succeeded' ? await saveArtifacts(task.artifacts, paths, context) : undefined;
			jsonOutput(files ? { ...task, files } : task, options, context);
			return { exitCode: failureCode(task) };
		});
	} catch (error) {
		if (!context.signal.aborted && !(error instanceof VideoWaitInterrupted)) throw error;
		// A resume input is not a newly validated provider receipt; never bypass the abort output guard here.
		throw new VideoWaitInterrupted(ref, context.signal.aborted ? 'aborted' : 'timeout');
	}
}

export function createVideoCommand(): WoctlCommand {
	const resumeOptions: readonly CliOption[] = [
		{ name: 'ref', description: 'Task ref JSON, @file or -' },
		{ name: 'service', description: 'Require this exact service from the original ref' },
		outputFileOption,
	];
	return {
		name: 'video', description: 'Generate and resume video tasks', serviceCapability: 'video',
		commands: [
			{
				name: 'gen', description: 'Create exactly one video task', output: 'custom', arguments: '[prompt...]',
				options: [
					...inputOptions, ...waitOptions,
					{ name: 'wait', type: 'boolean', negatable: true, description: 'Wait for the original task (default)' },
					{ name: 'duration', description: 'Target duration in seconds' },
					{ name: 'resolution', description: 'Video resolution' },
					{ name: 'aspect-ratio', description: 'Aspect ratio' },
					{ name: 'seed', description: 'Explicit random seed where supported' },
					{ name: 'audio', type: 'boolean', negatable: true, description: 'Generate synchronized audio where supported' },
					{ name: 'last-frame-output', type: 'boolean', negatable: true, description: 'Also return a last-frame image where supported' },
					{ name: 'first-frame', description: 'First frame image URL' },
					{ name: 'middle-frame', repeatable: true, description: 'Ordered middle-frame image URLs where supported' },
					{ name: 'last-frame', description: 'Last frame image URL' },
				],
				run: ({ args, options }, context) => generateVideo(args, options, context),
			},
			{
				name: 'get', description: 'Read one snapshot of the original task', output: 'custom', arguments: '[ref]',
				options: resumeOptions, run: ({ args, options }, context) => resumeVideo(false, args, options, context),
			},
			{
				name: 'wait', description: 'Wait with a deadline for the original task', output: 'custom', arguments: '[ref]',
				options: [...resumeOptions, ...waitOptions], run: ({ args, options }, context) => resumeVideo(true, args, options, context),
			},
		],
	};
}
