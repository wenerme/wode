import type { MaybePromise } from '@wener/utils';
import { CliUsageError } from '../../../../cli/CliCommand';
import type { ServiceCliInputContext, ServiceCliInvoke } from '../../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../../cli/ServiceCliInputError';
import type { FeishuOperationName } from '../../FeishuServiceContract';
import type { IFeishuService } from '../../IFeishuService';
import { type FeishuPlan, type FeishuStep, feishuPreparePlan } from '../../flows/plan';
import { FeishuFlowInputError } from '../../flows/report';

/**
 * The CLI side of the shared flows (`../../flows`): CLI options become a plan (`FeishuStepsBuilder`), the flow layer
 * checks and runs it, and the errors a flow refuses its input with are shown as CLI usage errors (the same fixed
 * message, exit status 2), as the command reported them before the flows moved out of the CLI.
 */

export type FeishuStepsBuilder<N extends FeishuOperationName> = (
	context: ServiceCliInputContext,
	tools: readonly N[],
) => MaybePromise<readonly FeishuStep[] | FeishuPlan>;

/** A flow's input refusal as the CLI shows it: a usage error with the same fixed message; anything else as is. */
export function feishuCliError(error: unknown): unknown {
	return error instanceof FeishuFlowInputError ? new ServiceCliInputError(error.message) : error;
}

/** A host usage error (a refused file write, say) handed into a flow, which shows its fixed message. */
export function feishuFlowError(error: unknown): unknown {
	return error instanceof CliUsageError ? new FeishuFlowInputError(error.message) : error;
}

/** An invocation whose flow input refusals reach the host as CLI usage errors. */
export function withFeishuCliErrors(invoke: ServiceCliInvoke<IFeishuService>): ServiceCliInvoke<IFeishuService> {
	const mapped = async (client: IFeishuService, options: { signal?: AbortSignal }) => {
		try {
			return await invoke(client, options);
		} catch (error) {
			throw feishuCliError(error);
		}
	};
	const local = invoke.local;
	return Object.assign(
		mapped,
		local
			? {
					local: async (options: { signal?: AbortSignal }) => {
						try {
							return await local(options);
						} catch (error) {
							throw feishuCliError(error);
						}
					},
				}
			: {},
	);
}

/**
 * Prepare a flow after the gate: read the inputs into a plan, and check it through the flow layer. A local step that
 * fails with a host usage error reports its message, as a flow input refusal does.
 */
export async function feishuPrepareFlow<N extends FeishuOperationName>(
	label: string,
	context: ServiceCliInputContext,
	build: FeishuStepsBuilder<N>,
	used: readonly N[],
	dryRun: boolean,
) {
	const built = await build(context, used);
	const plan = Array.isArray(built) ? undefined : (built as FeishuPlan);
	const finalize = plan?.finalize;
	const checked: readonly FeishuStep[] | FeishuPlan =
		plan && finalize
			? {
					...plan,
					finalize: {
						...finalize,
						run: async (done) => {
							try {
								return await finalize.run(done);
							} catch (error) {
								throw feishuFlowError(error);
							}
						},
					},
				}
			: built;
	return feishuPreparePlan(label, checked, used, dryRun);
}
