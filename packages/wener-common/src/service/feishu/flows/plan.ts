import type { MaybePromise } from '@wener/utils';
import type { z } from 'zod';
import { FeishuServiceError, FeishuServiceErrorCodes } from '../errors';
import {
	type FeishuOperationName,
	FeishuServiceContract,
	type FeishuServiceInputs,
	type FeishuServiceOutputs,
	feishuOperationMeta,
} from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import { type FeishuBoundCall, type FeishuFlowOptions, feishuBindCaller, feishuCallTool } from './bind';
import {
	type FeishuCallOutcome,
	FeishuFlowError,
	FeishuFlowInputError,
	type FeishuFlowReport,
	feishuCallOutcome,
	feishuFlowStatus,
	feishuParseFlowInput,
	feishuServiceCause,
} from './report';

/**
 * The step runner every multi-step flow shares: a plan of single-step service operations run in order as one caller,
 * each step's input validated by its contract before the first call, values handed from step to step in a checked
 * format, a preview of every request, and a report of what was applied when a step fails.
 */

/** A value a step hands on, read from its output and bounded by `format`. */
export interface FeishuProduced {
	name: string;
	format: z.ZodType<string>;
	read(output: unknown): unknown;
	/**
	 * The stand-in used before the value exists (validation and dry runs) when `<name from step N>` would not
	 * fit the input schema, for example a number. It never reaches a real request.
	 */
	placeholder?: string;
}

/**
 * One step of a multi-step flow. Steps run in order; each may hand values (for example an uploaded `image_key`) to
 * the steps after it.
 */
export interface FeishuStep<N extends FeishuOperationName = FeishuOperationName> {
	tool: N;
	/** How a failure names this step instead of its tool, for example `batch 2 of 3`. */
	label?: string;
	/** Names of values produced by earlier steps that this step reads. */
	uses?: readonly string[];
	/**
	 * The step input from the values earlier steps produced, by name. A dry run passes fixed placeholders
	 * such as `<image_key from step 1>` instead.
	 */
	input(values: Readonly<Record<string, string>>): MaybePromise<FeishuServiceInputs[N]>;
	/**
	 * Values later steps need, read from this step's output. `format` bounds what may be handed on and
	 * reported in errors; a value outside it fails the flow with a fixed message.
	 */
	produces?: FeishuProduced | readonly FeishuProduced[];
	/**
	 * A last check right before a real call (never while validating or previewing), for example a read that
	 * confirms the document still has the layout a deletion assumes. It throws a fixed message to stop the flow.
	 */
	check?(values: Readonly<Record<string, string>>): Promise<void>;
	/**
	 * A check of a real call's output before anything is read from it, for an answer that went through but cannot be
	 * used (an ambiguous block mapping, say): it throws a fixed message, which stops the flow there and reports the
	 * step as applied. Never in a preview.
	 */
	verify?(output: unknown): void;
	/** Called once with the output of a confirmed real call, to keep what later checks need (never in a preview). */
	confirmed?(output: unknown): void;
	/**
	 * Build the input only right before the real call, because building it reads content (an image's bytes): the check
	 * before the first call then covers only the values it uses, and the input is validated when it is sent.
	 */
	deferInput?: boolean;
}

/** A read made while planning, through a declared read tool and bound to the flow's caller. */
export type FeishuPlanRead = <T extends FeishuOperationName>(
	tool: T,
	input: FeishuServiceInputs[T],
) => Promise<FeishuServiceOutputs[T]>;

/**
 * Steps that depend on reads (for example a server-side conversion): `build` runs at dispatch after the
 * caller is bound and may read; a dry run uses `preview` instead and sends nothing. `progress` describes
 * what the completed steps did, for a failure after some of them.
 */
export interface FeishuPlan {
	build(read: FeishuPlanRead): Promise<readonly FeishuStep[]>;
	preview(): { steps: readonly FeishuStep[]; info?: Record<string, unknown> };
	/**
	 * What the `completed` confirmed steps did, for a failure partway. `outcome` says whether the failing step
	 * was not applied (`not-sent`/`rejected`) or may have been (`unknown`).
	 */
	progress?(completed: number, values: Readonly<Record<string, string>>, outcome: FeishuCallOutcome): string;
	/** The facts of the same moment for the report's `detail` (what a caller needs to resume or clean up). */
	detail?(
		completed: number,
		values: Readonly<Record<string, string>>,
		outcome: FeishuCallOutcome,
	): Record<string, unknown>;
	/**
	 * Local work once every step is confirmed, such as recording the new remote state in a local file. A plan with
	 * it may build (and preview) no steps when there is nothing to write; it then runs alone.
	 */
	finalize?: FeishuPlanFinalize;
	/** The flow result from the confirmed steps, in place of the last output (a library flow's own shape). */
	result?(done: FeishuPlanDone): unknown;
}

/** What the confirmed steps of a plan left. */
export interface FeishuPlanDone {
	/** How many steps ran: 0 when the plan had nothing to write. */
	steps: number;
	/** The flow's result from the steps (the last output, with what each step produced); absent without steps. */
	output?: unknown;
	/** The values the steps produced, by name (the last `revision`, say). */
	values: Readonly<Record<string, string>>;
}

/** A report that every remote step succeeded and the local step did not; `reason` says so in words. */
export type FeishuUnfinalizedReport = { reason: string } & Record<string, unknown>;

/**
 * The local step of a plan. `run` runs only once every step is confirmed: never after a failed step, in a preview,
 * or once the flow is cancelled; its answer is the flow result. When it does not complete, the remote steps still
 * succeeded, and `skipped` reports that: `run` failed (`reason` is a safe message, never upstream text), which answers
 * the report as the flow result, or the flow was cancelled first, which stops it with a {@link FeishuUnfinalizedError}
 * carrying the report.
 */
export interface FeishuPlanFinalize {
	run(done: FeishuPlanDone): Promise<unknown>;
	skipped(done: FeishuPlanDone, reason: string): FeishuUnfinalizedReport;
}

/**
 * A flow cancelled after every remote step succeeded, before its local step: `report` is the local step's own report
 * (its `reason` says what was done), and `flow` the flow report, every step `done`.
 */
export class FeishuUnfinalizedError extends FeishuServiceError {
	override name = 'FeishuUnfinalizedError';
	readonly flow: FeishuFlowReport;
	constructor(
		readonly report: FeishuUnfinalizedReport,
		/** The signal's reason. */
		readonly cancellation: unknown,
		steps: FeishuFlowReport['steps'] = [],
	) {
		super(FeishuServiceErrorCodes.OperationFailed, report.reason);
		this.flow = { status: 'done', steps, reason: report.reason };
	}
}

/** Why a local step failed, in words safe to show: service errors (and flow input refusals) carry fixed messages. */
const localReason = (error: unknown) => (error instanceof FeishuServiceError ? error.message : 'the local step failed');

/** Typed constructor for one step, so each step's input is checked against its own tool. */
export function feishuStep<N extends FeishuOperationName>(step: FeishuStep<N>): FeishuStep {
	return step;
}

/** The requests of one tool's dry-run output (`{ dryRun: true, requests }`). */
function previewRequests(output: unknown): unknown[] {
	const requests =
		output !== null && typeof output === 'object' ? (output as { requests?: unknown }).requests : undefined;
	if (!Array.isArray(requests))
		throw new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Invalid Feishu preview');
	return requests;
}

const producers = (step: FeishuStep): readonly FeishuProduced[] =>
	step.produces === undefined ? [] : 'name' in step.produces ? [step.produces as FeishuProduced] : step.produces;

/** Each planned step as the flow left it: done up to `failed`, the failing one by its outcome, the rest not sent. */
function stepReports(
	steps: readonly FeishuStep[],
	produced: readonly (Record<string, string> | undefined)[],
	failed: number,
	outcome: FeishuCallOutcome | 'applied',
): FeishuFlowReport['steps'] {
	return steps.map((step, index) => {
		const base = { tool: step.tool, ...(step.label ? { label: step.label } : {}) };
		const made = produced[index];
		if (index < failed || (index === failed && outcome === 'applied'))
			return { ...base, outcome: 'done' as const, ...(made && Object.keys(made).length ? { produced: made } : {}) };
		return { ...base, outcome: index === failed ? (outcome as FeishuCallOutcome) : ('not-sent' as const) };
	});
}

/**
 * A failed step after earlier ones succeeded: name the step, say whether it may have been applied, and report
 * what earlier steps produced (resource keys are business data with a checked format) or the plan's progress,
 * never upstream text. Service errors carry fixed messages; the cause's facts (status, platform code, scopes) stay on
 * the wrapper for classification and hints.
 */
function stepFailure(
	label: string,
	failure: {
		index: number;
		steps: readonly FeishuStep[];
		values: Readonly<Record<string, string>>;
		produced: readonly (Record<string, string> | undefined)[];
		error: unknown;
		outcome: FeishuCallOutcome;
		/** The step went through but its answer cannot be used: applied, and nothing after it is sent. */
		applied?: boolean;
	},
	plan?: FeishuPlan,
) {
	const { index, steps, values, error, outcome, applied } = failure;
	const step = steps[index]!;
	const service = feishuServiceCause(error);
	const cause = service ? `: ${service.message}` : '';
	const unknown = outcome === 'unknown';
	const head = unknown
		? `Feishu ${label} could not confirm step ${index + 1} of ${steps.length} (${step.label ?? step.tool})`
		: `Feishu ${label} failed at step ${index + 1} of ${steps.length} (${step.label ?? step.tool})`;
	const pending = unknown ? '; it may have been applied, check before rerunning' : '';
	const completed = applied ? index + 1 : index;
	let reason: string | undefined;
	let message: string;
	if (plan?.progress) {
		reason = plan.progress(completed, values, outcome);
		message = `${head}${cause}${pending}; ${reason}`;
	} else {
		const done = Object.entries(values)
			.map(([name, value]) => `${name} ${value}`)
			.join(', ');
		message = `${head}${done ? ` after earlier steps produced ${done}` : ''}${cause}${pending}`;
	}
	const detail = plan?.detail?.(completed, values, outcome);
	const report: FeishuFlowReport = {
		status: feishuFlowStatus(completed, applied ? 'applied' : outcome),
		steps: stepReports(steps, failure.produced, index, applied ? 'applied' : outcome),
		...(reason ? { reason } : {}),
		...(detail ? { detail } : {}),
	};
	return new FeishuFlowError(
		service?.code ?? FeishuServiceErrorCodes.OperationFailed,
		message,
		report,
		service?.detail,
	);
}

/**
 * The preview form of a real input, validated by the same contract: binary fields become their size
 * (`byteLength`, the upload contracts' preview form); everything else is checked as for the real write.
 */
export function feishuPreviewValue(value: object): Record<string, unknown> {
	const preview: Record<string, unknown> = {};
	for (const [key, field] of Object.entries(value)) {
		if (field instanceof Uint8Array) preview.byteLength = field.byteLength;
		else preview[key] = field;
	}
	return { ...preview, dryRun: true };
}

/** A step's input as its contract parses it. */
export const feishuParseToolInput = <T extends FeishuOperationName>(tool: T, input: unknown): FeishuServiceInputs[T] =>
	feishuParseFlowInput(FeishuServiceContract[tool]['~orpc'].inputSchema!, input) as FeishuServiceInputs[T];

/**
 * Check a plan uses only declared tools and declared values, and validate every step with placeholders before
 * the first call. Returns the placeholders and the preview-or-real inputs.
 */
async function checkSteps(
	label: string,
	steps: readonly FeishuStep[],
	used: readonly FeishuOperationName[],
	dryRun: boolean,
	/** A plan that finalizes may have nothing to write. */
	empty = false,
) {
	if ((!steps.length && !empty) || steps.some((step) => !used.includes(step.tool)))
		throw new FeishuFlowInputError(`Feishu ${label} planned an operation that was not checked`);
	const placeholders: Record<string, string> = {};
	for (const [index, step] of steps.entries()) {
		if (step.uses?.some((name) => !Object.hasOwn(placeholders, name)))
			throw new FeishuFlowInputError(`Feishu ${label} uses a value no earlier step produces`);
		for (const value of producers(step))
			placeholders[value.name] = value.placeholder ?? `<${value.name} from step ${index + 1}>`;
	}
	// Each step names the latest earlier producer of every value it uses.
	const current: Record<string, string> = {};
	const origins = steps.map((step, index) => {
		const uses = step.uses?.map((name) => current[name]!) ?? [];
		for (const value of producers(step)) current[value.name] = `${value.name} from step ${index + 1}`;
		return uses;
	});
	const parse = async (step: FeishuStep, values: Readonly<Record<string, string>>) => {
		const value = await step.input(values);
		return feishuParseToolInput(step.tool, dryRun ? feishuPreviewValue(value ?? {}) : value);
	};
	// Previews keep their inputs; a real run only validates them, holding none (an upload carries its bytes).
	const planned: unknown[] = [];
	for (const step of steps) {
		if (!dryRun && step.deferInput) continue;
		const input = await parse(step, placeholders);
		if (dryRun) planned.push(input);
	}
	return { origins, planned, parse };
}

/** The preview of each step in order; a request that depends on an earlier step names it in `uses`. */
async function previewSteps(
	service: IFeishuService,
	steps: readonly FeishuStep[],
	checked: Awaited<ReturnType<typeof checkSteps>>,
	options: FeishuBoundCall,
) {
	const requests: unknown[] = [];
	for (const [index, step] of steps.entries()) {
		const uses = checked.origins[index]!;
		for (const request of previewRequests(await feishuCallTool(service, step.tool, checked.planned[index], options)))
			requests.push(uses.length && request && typeof request === 'object' ? { ...request, uses } : request);
	}
	return requests;
}

/** What a flow's dry run answers: the request each step would send, in order, and what the plan estimated. */
export type FeishuFlowPreview = { dryRun: true; requests: unknown[] } & Record<string, unknown>;

/** A prepared plan: run it (or its preview) on a service. */
export type FeishuPreparedPlan = (
	service: IFeishuService,
	options: Pick<FeishuFlowOptions, 'signal' | 'identity' | 'principal'>,
) => Promise<unknown>;

/**
 * Prepare a plan: check it (a fixed list of steps now, a read-dependent plan right after its reads) and return the
 * run, which binds every step of a multi-step flow (and every planning read) to one caller; a dry run collects each
 * step's preview instead. Every tool a step or a planning read uses must be among `tools`, the tools the caller
 * checked (the CLI gate); a planning read must be a read.
 */
export async function feishuPreparePlan(
	label: string,
	built: readonly FeishuStep[] | FeishuPlan,
	tools: readonly FeishuOperationName[],
	dryRun: boolean,
): Promise<FeishuPreparedPlan> {
	const plan: FeishuPlan | undefined = Array.isArray(built) ? undefined : (built as FeishuPlan);
	const fixed = plan ? undefined : (built as readonly FeishuStep[]);
	if (dryRun) {
		const { steps, info } = plan ? plan.preview() : { steps: fixed!, info: undefined };
		const checked = await checkSteps(label, steps, tools, true, Boolean(plan?.finalize));
		return async (service, { signal, identity }) => ({
			dryRun: true,
			...info,
			requests: await previewSteps(service, steps, checked, {
				signal,
				...(identity === undefined ? {} : { identity }),
			}),
		});
	}
	// A fixed plan is validated before dispatch; a read-dependent plan right after its reads.
	const early = fixed ? await checkSteps(label, fixed, tools, false) : undefined;
	return async (service, options) => {
		const { signal, identity } = options;
		const call = { signal, ...(identity === undefined ? {} : { identity }) };
		const binding =
			plan || fixed!.length > 1 || options.principal !== undefined ? await feishuBindCaller(service, options) : {};
		const read: FeishuPlanRead = async (tool, input) => {
			if (!tools.includes(tool) || feishuOperationMeta(tool).risk !== 'read')
				throw new FeishuFlowInputError(`Feishu ${label} planned an operation that was not checked`);
			const parsed = feishuParseToolInput(tool, input);
			return (await feishuCallTool(service, tool, parsed, { ...call, ...binding })) as never;
		};
		const steps = fixed ?? (await plan!.build(read));
		const { parse } = early ?? (await checkSteps(label, steps, tools, false, Boolean(plan?.finalize)));
		const values: Record<string, string> = {};
		const made: (Record<string, string> | undefined)[] = [];
		const produced: { tool: FeishuOperationName; produced?: Record<string, string> }[] = [];
		let output: unknown;
		for (const [index, step] of steps.entries()) {
			let sent = false;
			try {
				const input = await parse(step, values);
				await step.check?.(values);
				sent = true;
				output = await feishuCallTool(service, step.tool, input, { ...call, ...binding });
			} catch (error) {
				signal?.throwIfAborted();
				if (index === 0 && !plan) throw error;
				const outcome = sent ? feishuCallOutcome(error) : 'not-sent';
				throw stepFailure(label, { index, steps, values, produced: made, error, outcome }, plan);
			}
			// The call went through: an answer it cannot use stops here, counted as applied.
			try {
				step.verify?.(output);
			} catch (error) {
				throw stepFailure(
					label,
					{ index, steps, values, produced: made, error, outcome: 'rejected', applied: true },
					plan,
				);
			}
			const own: Record<string, string> = {};
			for (const value of producers(step)) {
				const parsed = value.format.safeParse(value.read(output));
				if (!parsed.success)
					throw stepFailure(
						label,
						{
							index,
							steps,
							values,
							produced: made,
							error: new FeishuServiceError(
								FeishuServiceErrorCodes.OperationFailed,
								'the step returned an invalid result',
							),
							// The call succeeded but its result cannot be used: applied, with an unusable result.
							outcome: 'rejected',
							applied: true,
						},
						plan,
					);
				own[value.name] = parsed.data;
			}
			Object.assign(values, own);
			made.push(own);
			step.confirmed?.(output);
			produced.push(Object.keys(own).length ? { tool: step.tool, produced: own } : { tool: step.tool });
		}
		// A multi-step result keeps what each step produced, next to the final output.
		const result =
			steps.length > 1 && output !== null && typeof output === 'object' ? { ...output, steps: produced } : output;
		const finalize = plan?.finalize;
		const done: FeishuPlanDone = { steps: steps.length, ...(steps.length ? { output: result } : {}), values };
		if (!finalize) return plan?.result ? plan.result(done) : result;
		if (signal?.aborted) {
			// Nothing was written: a plain cancellation. Otherwise the report keeps what the steps did.
			if (!steps.length) signal.throwIfAborted();
			throw new FeishuUnfinalizedError(
				finalize.skipped(done, 'the command was cancelled'),
				signal.reason,
				stepReports(steps, made, steps.length, 'not-sent'),
			);
		}
		try {
			return await finalize.run(done);
		} catch (error) {
			return finalize.skipped(done, localReason(error));
		}
	};
}

/**
 * Run a plan on a service as one flow: the backend form of {@link feishuPreparePlan}, with the flow's declared
 * `tools`. A dry run previews it.
 */
export async function feishuRunPlan(
	service: IFeishuService,
	label: string,
	built: readonly FeishuStep[] | FeishuPlan,
	tools: readonly FeishuOperationName[],
	options: FeishuFlowOptions = {},
): Promise<unknown> {
	const run = await feishuPreparePlan(label, built, tools, options.dryRun === true);
	return run(service, options);
}
