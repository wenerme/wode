import type { MaybePromise } from '@wener/utils';
import type { ServiceCliInputContext, ServiceCliOperation } from '../../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../../client';
import { linearFollowPages } from '../../flows/pages';
import {
	type LinearOperationName,
	LinearServiceContract,
	type LinearServiceInputs,
	linearOperationMeta,
} from '../../LinearServiceContract';
import { linearParseInput } from '../input';
import { linearConfirmOptions, linearDryRunOption, linearGate } from './gate';
import { linearMoreResults, linearPageAllOptions, linearPageBudget } from './pages';
import { linearLocalPreviewInvoke } from './preview';

export {
	LINEAR_PAGE_LIMIT_DEFAULT,
	LINEAR_PAGE_LIMIT_MAX,
	type LinearCollected,
	type LinearPage,
	linearCollect,
	linearFollowPages,
	linearPages,
} from '../../flows/pages';
export {
	type LinearGateContext,
	linearConfirmOptions,
	linearConfirmText,
	linearDryRunOption,
	linearGate,
	linearGateRisk,
	linearHighestRisk,
	linearHighRiskOption,
	linearYesOption,
} from './gate';
export { linearMoreResults, linearPageAllOptions, linearPageBudget } from './pages';
export {
	linearLocalPreview,
	linearLocalPreviewInvoke,
	refusedFetch,
	refusedGetEnv,
	withLinearLocalPreview,
} from './preview';

export interface LinearSingleCommandSpec<N extends LinearOperationName>
	extends Omit<
		ServiceCliOperation<LinearServiceClient>,
		'prepare' | 'mutating' | 'supportsDryRun' | 'dryRunTools' | 'localOptions' | 'listItems' | 'moreResults'
	> {
	/**
	 * Build raw tool input after the risk gate has passed.
	 * Positional arguments and synchronous checks run before any async `@file`/stdin reads.
	 */
	input(context: ServiceCliInputContext): MaybePromise<LinearServiceInputs[N]>;
	/** Enable `--page-all` / `--page-limit`, JSONL `nodes` expansion, and exit-3 truncation hints. */
	pagination?: boolean;
}

/**
 * Declarative Linear command builder:
 * derives confirmation flags, `--dry-run` local preview, read-only admission, and Relay pagination
 * directly from `LinearServiceContract` metadata.
 */
export function linearCommand<N extends LinearOperationName>(
	tool: N,
	spec: LinearSingleCommandSpec<N>,
): ServiceCliOperation<LinearServiceClient> {
	const meta = linearOperationMeta(tool);
	const label = [spec.group, spec.name].filter(Boolean).join(' ');
	const isWrite = meta.risk !== 'read';
	const previewable = isWrite && meta.supportsDryRun === true;
	const { input: buildInput, pagination, options: declared = [], ...rest } = spec;

	const injected = [
		...linearConfirmOptions(meta.risk),
		...(previewable ? [linearDryRunOption] : []),
		...(pagination ? linearPageAllOptions : []),
	];
	const options = [...declared, ...injected.filter((entry) => !declared.some((item) => item.name === entry.name))];

	return {
		...rest,
		...(isWrite ? { mutating: true } : {}),
		...(previewable ? { supportsDryRun: true, localOptions: ['dry-run'] } : {}),
		...(pagination ? { listItems: 'nodes', moreResults: (value) => linearMoreResults(label, value) } : {}),
		...(options.length ? { options } : {}),
		async prepare(context) {
			const dryRun = previewable && context.options['dry-run'] === true;
			if (!dryRun) {
				linearGate(context, tool, label);
			}
			const maxPages = pagination ? linearPageBudget(context) : undefined;
			const raw = await buildInput(context);
			const candidate =
				dryRun && raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw, dryRun: true } : raw;
			const parsed = linearParseInput(LinearServiceContract[tool]['~orpc'].inputSchema!, candidate);

			if (dryRun) {
				return linearLocalPreviewInvoke((service, callOptions) => {
					const method = service[tool] as (arg: unknown, opts?: { signal?: AbortSignal }) => Promise<unknown>;
					return method.call(service, parsed, callOptions);
				});
			}

			if (maxPages !== undefined) {
				const base = (parsed ?? {}) as Record<string, unknown>;
				return (client, { signal }) => {
					const method = client[tool] as (arg: unknown, opts?: { signal?: AbortSignal }) => Promise<unknown>;
					return linearFollowPages(
						(after) =>
							method({ ...base, ...(after === undefined ? {} : { after }) }, { signal }) as Promise<
								Record<string, unknown>
							>,
						{
							limit: maxPages,
							label,
							startCursor: typeof base.after === 'string' && base.after.length > 0 ? base.after : undefined,
						},
						signal,
					);
				};
			}

			return (client, { signal }) => {
				const method = client[tool] as (arg: unknown, opts?: { signal?: AbortSignal }) => Promise<unknown>;
				return method(parsed, { signal });
			};
		},
	};
}
