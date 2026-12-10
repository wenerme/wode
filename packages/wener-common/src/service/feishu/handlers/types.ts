import type { FeishuCallOptions, FeishuDomain, FeishuOpenApiClient } from '@wener/client/feishu/server';
import type { z } from 'zod';
import type { FeishuIdentity } from '../auth';
import type { FeishuOperationName, FeishuServiceContract } from '../FeishuServiceContract';

/** Operations with special semantics, implemented by the provider itself. */
export type FeishuCustomOperation =
	| 'sendWebhook'
	| 'request'
	| 'listApi'
	| 'describeApi'
	| 'callReadApi'
	| 'callWriteApi';
export type FeishuTypedOperation = Exclude<FeishuOperationName, FeishuCustomOperation>;

type Procedure<N extends FeishuOperationName> = (typeof FeishuServiceContract)[N]['~orpc'];
/** The validated contract input a handler receives. */
export type FeishuHandlerInput<N extends FeishuOperationName> = z.output<NonNullable<Procedure<N>['inputSchema']>>;
/** What a handler returns: the contract output before its final validation. */
export type FeishuHandlerOutput<N extends FeishuOperationName> = z.input<NonNullable<Procedure<N>['outputSchema']>>;

export interface FeishuHandlerContext {
	/** Options for every upstream request: the deadline signal and the bound principal, if any. */
	call: FeishuCallOptions;
	identity: FeishuIdentity;
}

/**
 * One upstream call per operation; gating, identity, input, credentials, deadline and output are shared.
 *
 * A handler must not catch `FeishuPlannedRequest`: for a dry run the provider runs it against a preview
 * client whose first request throws that signal instead of sending. Catching every error and continuing
 * (or retrying) swallows it, and the provider then fails the preview rather than trusting the result.
 */
export type FeishuHandler<N extends FeishuOperationName> = (
	client: FeishuOpenApiClient,
	input: FeishuHandlerInput<N>,
	context: FeishuHandlerContext,
) => Promise<FeishuHandlerOutput<N>>;

export type FeishuHandlers<N extends FeishuTypedOperation> = { [K in N]: FeishuHandler<K> };

/**
 * An input rule that needs the provider's configuration or the selected identity, checked right after the schema:
 * before credentials or any request. It returns a fixed refusal message, or `undefined` to accept.
 */
export type FeishuInputCheck<N extends FeishuTypedOperation> = (
	input: FeishuHandlerInput<N>,
	provider: { domain: FeishuDomain; identity: FeishuIdentity },
) => string | undefined;

export type FeishuInputChecks = { [K in FeishuTypedOperation]?: FeishuInputCheck<K> };
