import { type VideoTask, type VideoTaskBinding, type VideoTaskRef, VideoTaskRefSchema, VideoTaskSchema } from '@wener/client/api/generate-video/schema';

export const VideoDefaultWaitMs = 300_000;
export const VideoMaxWaitMs = 900_000;
export const VideoDefaultPollMs = 1_000;
export const VideoMaxPollMs = 30_000;

export function isTerminalVideoTask(task: VideoTask): boolean {
	return task.status !== 'accepted' && task.status !== 'queued' && task.status !== 'running';
}

export class VideoWaitInterrupted extends Error {
	constructor(readonly ref: VideoTaskRef, readonly reason: 'aborted' | 'timeout') {
		super(reason === 'timeout' ? 'Video wait reached its deadline' : 'Video wait was interrupted');
		this.name = 'VideoWaitInterrupted';
	}
}

function interruptible<T>(run: () => Promise<T>, signal: AbortSignal): Promise<T> {
	return new Promise((resolve, reject) => {
		if (signal.aborted) return reject(signal.reason);
		const abort = () => reject(signal.reason);
		signal.addEventListener('abort', abort, { once: true });
		void Promise.resolve().then(() => {
			signal.throwIfAborted();
			return run();
		}).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
	});
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		if (signal.aborted) return reject(signal.reason);
		const abort = () => {
			clearTimeout(timer);
			reject(signal.reason);
		};
		const timer = setTimeout(() => {
			signal.removeEventListener('abort', abort);
			resolve();
		}, ms);
		signal.addEventListener('abort', abort, { once: true });
	});
}

export async function waitForVideoTask(
	getTask: (ref: VideoTaskRef, options: { signal: AbortSignal }) => Promise<VideoTask>,
	input: VideoTaskRef,
	options: { timeoutMs?: number; pollMs?: number; signal?: AbortSignal } = {},
): Promise<VideoTask> {
	const ref = VideoTaskRefSchema.parse(input);
	Object.freeze(ref.binding);
	Object.freeze(ref);
	const timeoutMs = options.timeoutMs ?? VideoDefaultWaitMs;
	const pollMs = options.pollMs ?? VideoDefaultPollMs;
	if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > VideoMaxWaitMs ||
		!Number.isSafeInteger(pollMs) || pollMs < 1 || pollMs > VideoMaxPollMs) throw new TypeError('Invalid video wait limits');
	const deadline = new AbortController();
	const expiresAt = performance.now() + timeoutMs;
	const expire = () => deadline.abort(new VideoWaitInterrupted(ref, 'timeout'));
	const timer = setTimeout(expire, timeoutMs);
	const signal = options.signal ? AbortSignal.any([options.signal, deadline.signal]) : deadline.signal;
	const assertActive = () => {
		signal.throwIfAborted();
		// Promise microtasks can run before the timer after a synchronous, blocking query.
		if (performance.now() >= expiresAt) expire();
		signal.throwIfAborted();
	};
	try {
		while (true) {
			assertActive();
			const value = await interruptible(() => {
				assertActive();
				return getTask(ref, { signal });
			}, signal);
			assertActive();
			const task = VideoTaskSchema.parse(value);
			const returned = task.ref;
			if (returned.service !== ref.service || returned.apiType !== ref.apiType || returned.taskId !== ref.taskId ||
				(Object.keys(ref.binding) as Array<keyof VideoTaskBinding>).some((key) => returned.binding[key] !== ref.binding[key])) {
				throw new Error('Video wait received a different task ref');
			}
			assertActive();
			if (isTerminalVideoTask(task)) return task;
			await sleep(Math.min(pollMs, expiresAt - performance.now()), signal);
		}
	} catch (error) {
		if (signal.aborted || performance.now() >= expiresAt) {
			throw new VideoWaitInterrupted(ref, options.signal?.aborted ? 'aborted' : 'timeout');
		}
		throw error;
	} finally {
		clearTimeout(timer);
	}
}
