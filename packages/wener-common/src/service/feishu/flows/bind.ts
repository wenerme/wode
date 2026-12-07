import type { FeishuOperationName, FeishuServiceClientContext } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import type { FeishuByteSource } from './bytes';

/** One progress event of a flow, for people (stderr on a terminal host); never part of the result. */
export interface FeishuFlowProgress {
	/** A fixed message, safe to show; it names no user content. */
	message: string;
	/** How far the flow is, where it counts (`done` of `total` parts or files). */
	done?: number;
	total?: number;
}

/** Host capabilities a flow may use; each is optional, and a flow that needs a missing one refuses. */
export interface FeishuFlowPorts {
	/** Open the bytes a flow input names by reference (a Markdown image path, say), measured, with no content read. */
	source?(ref: string, options?: { signal?: AbortSignal }): Promise<FeishuByteSource>;
	progress?(event: FeishuFlowProgress): void;
}

/**
 * Options every flow takes. Without `principal`, the first call of a multi-step flow asks `whoami` and binds every
 * later call to that caller, so a grant switched in between is refused before sending; with it, every call is bound to
 * the given caller (a multi-account backend). `identity` is the requested identity for a service that does not
 * already carry one (a local preview service does not). `dryRun` previews: every write goes as a `dryRun: true`
 * request, which the service answers with the masked request it would send, and nothing changes.
 */
export interface FeishuFlowOptions {
	signal?: AbortSignal;
	identity?: string;
	principal?: string;
	dryRun?: boolean;
	ports?: FeishuFlowPorts;
}

/** The call options a flow threads through its calls; `context.principal` binds them to one caller. */
export type FeishuCallOptions = { signal?: AbortSignal; identity?: string };
/**
 * The caller every call of a flow is bound to, with the identity it was asked for (a service that does not carry one
 * of its own, an in-process provider, needs it on every call, or its default identity would answer for another caller).
 * Spread it into call options (`{ signal, ...binding }`), or its `context` into flow options (`{ signal, ...binding.context }`).
 */
export type FeishuBinding = {
	context?: { principal: string; identity?: FeishuServiceClientContext['identity'] };
};
export type FeishuBoundCall = FeishuCallOptions & FeishuBinding;

/** Dispatch one tool by name through the typed client, with the identity and principal in its call context. */
export const feishuCallTool = (
	service: IFeishuService,
	tool: FeishuOperationName,
	input: unknown,
	options: FeishuBoundCall,
) => {
	const { identity, context, ...rest } = options;
	const merged = identity === undefined ? context : { ...context, identity };
	return (service[tool] as (value: unknown, options: object) => Promise<unknown>)(
		input,
		merged ? { ...rest, context: merged } : rest,
	);
};

/**
 * Fix the caller once and bind every later call to it, so a grant switched in between is refused before sending (S1
 * principal binding). A runtime without binding fails the call closed. An explicit `principal` is used as given. The
 * requested `identity` stays in the binding, so every bound call asks for the same identity as the `whoami` did.
 */
export async function feishuBindCaller(
	service: IFeishuService,
	options: { signal?: AbortSignal; identity?: string; principal?: string } = {},
): Promise<Required<FeishuBinding>> {
	const { signal, identity } = options;
	const asked = identity === undefined ? {} : { identity: identity as FeishuServiceClientContext['identity'] };
	if (options.principal !== undefined) return { context: { principal: options.principal, ...asked } };
	const whoami = await service.whoami(
		{},
		identity === undefined ? { signal } : { signal, context: { identity: identity as never } },
	);
	return { context: { principal: whoami.principal, ...asked } };
}

/** The bound call options of a flow: its signal and identity, and the caller every call is bound to. */
export async function feishuBindFlow(
	service: IFeishuService,
	options: FeishuFlowOptions,
): Promise<Required<Pick<FeishuBoundCall, 'context'>> & FeishuBoundCall> {
	const { signal, identity } = options;
	return {
		signal,
		...(identity === undefined ? {} : { identity }),
		...(await feishuBindCaller(service, options)),
	};
}

export const feishuAsRecord = (value: unknown): Record<string, unknown> =>
	value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** Resolve after `ms`, or reject as soon as `signal` aborts. */
export function feishuSleep(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) return reject(signal.reason);
		const timer = setTimeout(() => {
			signal?.removeEventListener('abort', onAbort);
			resolve();
		}, ms);
		const onAbort = () => {
			clearTimeout(timer);
			reject(signal!.reason);
		};
		signal?.addEventListener('abort', onAbort, { once: true });
	});
}
