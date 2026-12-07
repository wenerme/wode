import { parseFeishuFailureDetail } from '@wener/client/feishu/server';
import type { z } from 'zod';
import { FeishuServiceError, type FeishuServiceErrorCode, FeishuServiceErrorCodes } from '../errors';
import type { FeishuOperationName } from '../FeishuServiceContract';

/**
 * What a failed call means for the remote state: `not-sent` (refused before any request: input, configuration,
 * a switched account, or a refusal marked `dispatched: false`), `rejected` (Feishu answered with a platform code
 * below HTTP 500, so the write was not applied), or `unknown` (closed or cancelled in flight, timeout, network or
 * server failure, an unreadable or unexpected response: it may have been applied). Structured `status` and
 * `platformCode` decide; only an error that lost them crossing a transport falls back to the client's message
 * format (`parseFeishuFailureDetail`).
 */
export type FeishuCallOutcome = 'not-sent' | 'rejected' | 'unknown';
const REFUSED_BEFORE_SENDING: ReadonlySet<string> = new Set([
	FeishuServiceErrorCodes.InvalidInput,
	FeishuServiceErrorCodes.InvalidConfig,
	FeishuServiceErrorCodes.ReadOnly,
	FeishuServiceErrorCodes.PrincipalMismatch,
	FeishuServiceErrorCodes.MissingUserGrant,
	FeishuServiceErrorCodes.UnboundUserGrant,
	FeishuServiceErrorCodes.MissingAppCredential,
]);
export function feishuCallOutcome(error: unknown): FeishuCallOutcome {
	if (!(error instanceof FeishuServiceError)) return 'unknown';
	if (error.dispatched === false || REFUSED_BEFORE_SENDING.has(error.code)) return 'not-sent';
	const structured = error.status !== undefined || error.platformCode !== undefined;
	const { status, code } = structured
		? { status: error.status, code: error.platformCode }
		: parseFeishuFailureDetail(error.message);
	if (code !== undefined && code !== 0 && (status === undefined || status < 500)) return 'rejected';
	return 'unknown';
}

/**
 * Where a flow left the remote state: `done` (every step applied), `partial` (some steps applied, the failing one was
 * not), `unknown` (the failing step may have been applied: check before rerunning), `not-sent` (nothing was applied).
 */
export type FeishuFlowStatus = 'done' | 'partial' | 'unknown' | 'not-sent';

/** One planned step of a flow, as it ended: `done`, or why it did not (steps after a failure are `not-sent`). */
export interface FeishuFlowStepReport {
	tool: FeishuOperationName;
	label?: string;
	outcome: 'done' | FeishuCallOutcome;
	/** Values the step produced (resource keys of a checked format), when it is done. */
	produced?: Record<string, string>;
}

/**
 * What a flow did, for a caller that resumes or cleans up: the status, every planned step, and in words what the
 * completed steps did (`reason`, the same text the error message carries). `detail` holds a flow's own facts (the
 * upload ID and the parts sent, the image blocks left empty, the local step's report).
 */
export interface FeishuFlowReport {
	status: FeishuFlowStatus;
	steps: FeishuFlowStepReport[];
	reason?: string;
	detail?: Record<string, unknown>;
}

/** The status of a flow that stopped at a step with `outcome`, after `completed` steps applied. */
export function feishuFlowStatus(completed: number, outcome: FeishuCallOutcome | 'applied'): FeishuFlowStatus {
	if (outcome === 'unknown') return 'unknown';
	if (outcome === 'applied') return 'partial';
	return completed ? 'partial' : 'not-sent';
}

/**
 * A flow that stopped partway: the same code, message and facts as the failure that stopped it, and the report of
 * what was applied. Any failure after a step applied carries one.
 */
export class FeishuFlowError extends FeishuServiceError {
	override name = 'FeishuFlowError';
	constructor(
		code: FeishuServiceErrorCode,
		message: string,
		readonly report: FeishuFlowReport,
		detail?: FeishuServiceError['detail'],
	) {
		super(code, message, detail);
	}
}

/**
 * A flow input refused before anything was sent (a missing option, a value outside its format, a local source that
 * changed): a fixed message that names no user value. CLI hosts show it as a usage error.
 */
export class FeishuFlowInputError extends FeishuServiceError {
	override name = 'FeishuFlowInputError';
	constructor(message: string) {
		super(FeishuServiceErrorCodes.InvalidInput, message, { dispatched: false });
	}
}

/** A service error whose message may be repeated: a flow's own input refusals stand for themselves. */
export const feishuServiceCause = (error: unknown): FeishuServiceError | undefined =>
	error instanceof FeishuServiceError && !(error instanceof FeishuFlowInputError) ? error : undefined;

/**
 * A failure after progress: a fixed message with the code and fixed text of a service error, never upstream text. The
 * cause's facts (status, platform code, scopes) stay on the wrapper, so callers can still classify it. With a
 * `report`, it is a {@link FeishuFlowError}.
 */
export function feishuProgressFailure(
	message: string,
	error?: unknown,
	after = '',
	report?: FeishuFlowReport,
): FeishuServiceError {
	const cause = feishuServiceCause(error);
	const text = `${message}${cause ? `: ${cause.message}` : ''}${after}`;
	const code = cause?.code ?? FeishuServiceErrorCodes.OperationFailed;
	if (report) return new FeishuFlowError(code, text, { ...report, reason: report.reason ?? text }, cause?.detail);
	return new FeishuServiceError(code, text, cause?.detail);
}

/** Error messages carry only the field path and the schema message, never the input value. */
export function feishuParseFlowInput<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
	const result = schema.safeParse(value);
	if (result.success) return result.data;
	const issue = result.error.issues[0];
	throw new FeishuFlowInputError(`Invalid ${issue?.path.join('.') || 'input'}: ${issue?.message ?? 'invalid value'}`);
}
