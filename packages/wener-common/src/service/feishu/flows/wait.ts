import type { FeishuOperationName, FeishuServiceInputs } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import {
	type FeishuBoundCall,
	type FeishuFlowOptions,
	feishuAsRecord,
	feishuBindFlow,
	feishuCallTool,
	feishuSleep,
} from './bind';
import { feishuParseToolInput } from './plan';
import { FeishuFlowInputError, feishuProgressFailure } from './report';

/**
 * Waiting for an asynchronous Feishu task: polling its status read with backoff until it is done, failed or out of
 * attempts, every check as the caller that started the wait. A wait that runs out answers `unknown` with the ID to
 * check later; it never fails silently.
 */

export type FeishuTaskState = 'done' | 'failed' | 'pending';

/** What some task kinds need besides the ID: an export's document token, a wiki task's type (default `move`). */
export interface FeishuTaskExtra {
	token?: string;
	taskType?: 'move' | 'move_wiki_to_docs' | 'delete_space' | 'delete_node';
}

/** How one kind of task is checked: the read, its input from the task ID, and where its output stands. */
export interface FeishuTaskPoll<T extends FeishuOperationName = FeishuOperationName> {
	tool: T;
	/** The status read's input for a task ID; `extra` holds what some kinds need besides it. */
	input(id: string, extra?: FeishuTaskExtra): FeishuServiceInputs[T];
	state(output: unknown): FeishuTaskState;
	intervalMs: number;
	maxIntervalMs: number;
	attempts: number;
}

/** `job_status` of an import or export task, as lark-cli reads it: 0 with the result token done, 1 or 2 (or 0 without
 * the token) pending, anything else failed. */
function jobState(output: unknown, token: 'token' | 'file_token'): FeishuTaskState {
	const result = feishuAsRecord(feishuAsRecord(output).result);
	const status = Number(result.job_status);
	const ready = typeof result[token] === 'string' && result[token] !== '';
	if (status === 0) return ready ? 'done' : 'pending';
	if (status === 1 || status === 2 || result.job_status === undefined) return 'pending';
	return 'failed';
}

/** A wiki task's state, as lark-cli `drive +task_result` reads each kind of result. */
function wikiState(output: unknown): FeishuTaskState {
	const task = feishuAsRecord(feishuAsRecord(output).task);
	const moves = task.move_result;
	if (Array.isArray(moves)) {
		const codes = moves.map((entry) => Number(feishuAsRecord(entry).status));
		if (codes.some((code) => code < 0)) return 'failed';
		return codes.length && codes.every((code) => code === 0) ? 'done' : 'pending';
	}
	const toDocs = feishuAsRecord(task.move_wiki_to_docs_result);
	if (toDocs.status !== undefined) {
		const code = Number(toDocs.status);
		return code === 0 ? 'done' : code < 0 ? 'failed' : 'pending';
	}
	const simple = feishuAsRecord(task.delete_space_result ?? task.simple_task_result).status;
	const word = typeof simple === 'string' ? simple.trim().toLowerCase() : '';
	return word === 'success' ? 'done' : word === 'failure' || word === 'failed' ? 'failed' : 'pending';
}

/**
 * The task kinds a wait knows: a Drive move or delete (`getDriveTask`), an import or export ticket
 * (`getDriveImportTask`, `getDriveExportTask`; an export ticket is checked with its document token) and a wiki task
 * (`getWikiTask`, by its task type). The backoff follows lark-cli's polls.
 */
export const FEISHU_TASK_POLLS = {
	/** As lark-cli `pollDriveTaskCheck`: `success` is done, `failed`/`fail` failed, anything else pending. */
	drive: {
		tool: 'getDriveTask',
		input: (taskId: string) => ({ taskId }),
		state(output: unknown) {
			const status = String(feishuAsRecord(output).status ?? '')
				.trim()
				.toLowerCase();
			return status === 'success' ? 'done' : status === 'failed' || status === 'fail' ? 'failed' : 'pending';
		},
		intervalMs: 2_000,
		maxIntervalMs: 10_000,
		attempts: 30,
	} satisfies FeishuTaskPoll<'getDriveTask'>,
	import: {
		tool: 'getDriveImportTask',
		input: (ticket: string) => ({ ticket }),
		state: (output: unknown) => jobState(output, 'token'),
		intervalMs: 2_000,
		maxIntervalMs: 10_000,
		attempts: 30,
	} satisfies FeishuTaskPoll<'getDriveImportTask'>,
	export: {
		tool: 'getDriveExportTask',
		input: (ticket: string, extra?: FeishuTaskExtra) => ({ ticket, token: extra?.token ?? '' }),
		state: (output: unknown) => jobState(output, 'file_token'),
		intervalMs: 2_000,
		maxIntervalMs: 10_000,
		attempts: 30,
	} satisfies FeishuTaskPoll<'getDriveExportTask'>,
	wiki: {
		tool: 'getWikiTask',
		input: (taskId: string, extra?: FeishuTaskExtra) => ({ taskId, taskType: extra?.taskType ?? 'move' }),
		state: wikiState,
		intervalMs: 2_000,
		maxIntervalMs: 10_000,
		attempts: 30,
	} satisfies FeishuTaskPoll<'getWikiTask'>,
} as const;
export type FeishuTaskKind = keyof typeof FEISHU_TASK_POLLS;

/** Where a wait ended: the task `done` (with its last status read), `failed`, or `unknown` once out of attempts. */
export interface FeishuWaitResult {
	status: 'done' | 'failed' | 'unknown';
	/** The task ID, to check it later. */
	id: string;
	/** The last status read. */
	result?: unknown;
	/** Status reads made. */
	checks: number;
}

/**
 * Poll one task until it is done, failed or out of attempts, with backoff (`intervalMs` doubling up to
 * `maxIntervalMs`). A status read that fails stops the wait at once, with `after` appended to the message (the CLI
 * names a command to check later).
 */
export async function feishuPollTask(
	service: IFeishuService,
	request: { poll: FeishuTaskPoll; id: string; input: unknown; label: string; after?: string },
	call: FeishuBoundCall,
): Promise<FeishuWaitResult> {
	const { poll, id, label, after = '' } = request;
	const input = feishuParseToolInput(poll.tool, request.input);
	let result: unknown;
	for (let attempt = 0; attempt < poll.attempts; attempt++) {
		await feishuSleep(Math.min(poll.intervalMs * 2 ** attempt, poll.maxIntervalMs), call.signal);
		try {
			result = await feishuCallTool(service, poll.tool, input, call);
		} catch (error) {
			call.signal?.throwIfAborted();
			throw feishuProgressFailure(`Feishu ${label} could not check task ${id}`, error, after);
		}
		const state = poll.state(result);
		if (state !== 'pending') return { status: state, id, result, checks: attempt + 1 };
	}
	return { status: 'unknown', id, ...(result === undefined ? {} : { result }), checks: poll.attempts };
}

/** Overrides a wait accepts: at most this many status reads, and intervals (ms) within these bounds. */
export const FEISHU_WAIT_ATTEMPTS_MAX = 1_000;
export const FEISHU_WAIT_INTERVAL_MIN = 100;
export const FEISHU_WAIT_INTERVAL_MAX = 600_000;

/**
 * Check a wait's overrides: refused (not clamped, so a caller never waits other than it asked) unless `attempts` is
 * an integer from 1 to {@link FEISHU_WAIT_ATTEMPTS_MAX} and each interval an integer from
 * {@link FEISHU_WAIT_INTERVAL_MIN} to {@link FEISHU_WAIT_INTERVAL_MAX} ms, `maxIntervalMs` not below `intervalMs`.
 * Infinity, 0 and fractions are refused, so a wait is always finite and never polls in a tight loop.
 */
export function feishuCheckWait(input: { attempts?: number; intervalMs?: number; maxIntervalMs?: number }) {
	const within = (value: number | undefined, min: number, max: number) =>
		value === undefined || (Number.isSafeInteger(value) && value >= min && value <= max);
	if (!within(input.attempts, 1, FEISHU_WAIT_ATTEMPTS_MAX))
		throw new FeishuFlowInputError(`Wait attempts must be an integer from 1 to ${FEISHU_WAIT_ATTEMPTS_MAX}`);
	for (const name of ['intervalMs', 'maxIntervalMs'] as const)
		if (!within(input[name], FEISHU_WAIT_INTERVAL_MIN, FEISHU_WAIT_INTERVAL_MAX))
			throw new FeishuFlowInputError(
				`Wait ${name} must be an integer from ${FEISHU_WAIT_INTERVAL_MIN} to ${FEISHU_WAIT_INTERVAL_MAX}`,
			);
	if (input.intervalMs !== undefined && input.maxIntervalMs !== undefined && input.maxIntervalMs < input.intervalMs)
		throw new FeishuFlowInputError('Wait maxIntervalMs must not be below intervalMs');
}

/**
 * Wait for a task of a known kind as one caller (the given `principal`, else the one `whoami` names, with the
 * requested `identity` on every check). `attempts`, `intervalMs` and `maxIntervalMs` override the kind's defaults
 * within fixed bounds (see {@link FEISHU_WAIT_ATTEMPTS_MAX}); a longer `intervalMs` raises the default ceiling with it.
 * `signal` cancels it.
 */
export async function feishuWaitTask(
	service: IFeishuService,
	input: FeishuTaskExtra & {
		kind: FeishuTaskKind;
		id: string;
		attempts?: number;
		intervalMs?: number;
		maxIntervalMs?: number;
	},
	options: Omit<FeishuFlowOptions, 'dryRun' | 'ports'> = {},
): Promise<FeishuWaitResult> {
	feishuCheckWait(input);
	const base: FeishuTaskPoll = FEISHU_TASK_POLLS[input.kind];
	const intervalMs = input.intervalMs ?? base.intervalMs;
	const poll = {
		...base,
		attempts: input.attempts ?? base.attempts,
		intervalMs,
		maxIntervalMs: input.maxIntervalMs ?? Math.max(base.maxIntervalMs, intervalMs),
	};
	if (input.kind === 'export' && !input.token)
		throw new FeishuFlowInputError('An export task is checked with the exported document token');
	const request = poll.input(input.id, input);
	const call = await feishuBindFlow(service, options);
	return feishuPollTask(service, { poll, id: input.id, input: request, label: `${input.kind} task wait` }, call);
}
