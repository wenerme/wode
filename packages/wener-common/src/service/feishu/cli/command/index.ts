import type { MaybePromise } from '@wener/utils';
import type { ServiceCliInputContext, ServiceCliOperation } from '../../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../../cli/ServiceCliInputError';
import {
	type FeishuOperationName,
	FeishuServiceContract,
	type FeishuServiceInputs,
	feishuOperationMeta,
} from '../../FeishuServiceContract';
import type { FeishuHandlerInput } from '../../handlers/types';
import type { IFeishuService } from '../../IFeishuService';
import { feishuParseInput } from '../input';
import { feishuAsRecord, type FeishuCallOptions, feishuCallTool } from '../../flows/bind';
import { feishuCollect } from '../../flows/pages';
import { feishuPreviewValue } from '../../flows/plan';
import { feishuCliError, type FeishuStepsBuilder, feishuPrepareFlow, withFeishuCliErrors } from './flow';
import { type FeishuFollow, feishuFollowUp, feishuSelectionFlags, feishuWaitOption } from './follow';
import {
	feishuConfirmOptions,
	feishuConfirmText,
	feishuDryRunOption,
	feishuGateRisk,
	feishuHighestRisk,
	type FeishuWriteRisk,
	feishuWriteRisk,
} from './gate';
import { feishuPageAllOptions, feishuPageBudget } from './pages';
import { feishuLocalPreviewInvoke } from './preview';
import { withFeishuScopeHint } from './scope';

export {
	type FeishuPlan,
	type FeishuPlanDone,
	type FeishuPlanFinalize,
	type FeishuPlanRead,
	type FeishuProduced,
	type FeishuStep,
	FeishuUnfinalizedError,
	type FeishuUnfinalizedReport,
	feishuStep,
} from '../../flows/plan';
export { type FeishuCallOutcome, feishuCallOutcome } from '../../flows/report';
export { type FeishuFollow, feishuWaitOption } from './follow';
export {
	FeishuCliIdentity,
	feishuConfirmOptions,
	feishuConfirmText,
	feishuDryRunOption,
	feishuGate,
	feishuGateRisk,
	feishuHighRiskOption,
	type FeishuWriteRisk,
	feishuYesOption,
} from './gate';
export { FEISHU_PAGE_LIMIT_DEFAULT, FEISHU_PAGE_LIMIT_MAX } from '../../flows/pages';
export { feishuPageAllOptions } from './pages';

type Invoke = (client: IFeishuService, options: FeishuCallOptions) => Promise<unknown>;
type Run<N extends FeishuOperationName> = (
	client: IFeishuService,
	input: FeishuHandlerInput<N>,
	options: FeishuCallOptions,
) => Promise<unknown>;

interface FeishuCommandBase<N extends FeishuOperationName>
	extends Omit<
		ServiceCliOperation<IFeishuService>,
		'prepare' | 'mutating' | 'supportsDryRun' | 'dryRunTools' | 'localOptions' | 'listItems' | 'optionTools'
	> {
	/** What the command does; the gate text is appended from the contract risk. */
	description: string;
	/**
	 * The tools this invocation uses, from options and arguments only: it runs before the gate, which then
	 * checks every returned tool. Defaults to the first declared tool (single step) or all (flow).
	 */
	select?(context: ServiceCliInputContext): N | readonly [N, ...N[]];
	/**
	 * An input-dependent risk between the two write levels (for example a raw GET needs only --yes, an overwrite needs
	 * --confirm-high-risk), with the rule shown in help instead of the generated gate text. It applies to the command's
	 * writes; its reads stay reads, and a command of reads only cannot declare it. Both confirmations are accepted.
	 */
	adjustRisk?: { risk(context: ServiceCliInputContext, tool: N): FeishuWriteRisk; confirmText: string };
	/** Help text for the gate when the selected mode decides which tools run (and so the risk). */
	gateText?: string;
}

/** A command backed by one tool call. */
export interface FeishuSingleCommandSpec<N extends FeishuOperationName> extends FeishuCommandBase<N> {
	/**
	 * Build the raw tool input after the gate passed. Pure checks come first; files and stdin are
	 * read last. The result is validated against the contract input schema.
	 */
	input(context: ServiceCliInputContext, tool: N): MaybePromise<FeishuServiceInputs[N]>;
	/** Custom dispatch, for example to write a download; `undefined` falls back to calling the tool. */
	run?(context: ServiceCliInputContext, tool: N): Run<N> | undefined;
	/**
	 * A list read: `--page-all` follows `hasMore`/`pageToken` (or the raw `has_more`/`page_token`/
	 * `next_page_token`) up to `--page-limit` pages and merges `itemsKey` (default `items`), which is also
	 * the list the output layer writes one per line for `--output jsonl`. Only read tools; `tools` limits it
	 * to some modes of a command with several.
	 */
	pagination?: { tools?: readonly N[]; itemsKey?: string };
	/**
	 * A list read whole in one call, with no page cursor (a calendar view): `--output jsonl` writes `itemsKey` one
	 * entry per line. Only read tools, and never with `pagination`.
	 */
	list?: { itemsKey: string };
	/** A single write that may finish asynchronously: `--wait` polls its follow-up until done. */
	follow?: FeishuFollow;
	steps?: never;
	orchestrate?: never;
}

/**
 * A command orchestrated from several single-step service operations (for example upload, then send).
 * The service keeps only the primitives; the composition lives here so every host reuses it.
 */
export interface FeishuFlowCommandSpec<N extends FeishuOperationName> extends FeishuCommandBase<N> {
	/** Read inputs (after the gate) and return the ordered steps, using only the selected tools. */
	steps: FeishuStepsBuilder<N>;
	input?: never;
	run?: never;
	pagination?: never;
	list?: never;
	follow?: never;
	orchestrate?: never;
}

/**
 * A command that drives its tools itself, for a plan no step list can hold (a multipart upload learns its block
 * count from its first call; an export follows pages, then downloads what they reference). The gate for every
 * selected tool, `--dry-run` and scope hints stay shared: `orchestrate` runs after the gate, reads its inputs, and
 * returns the invocation. In a dry run that invocation receives the local preview service and must pass
 * `dryRun: true` inputs; otherwise it must bind every call to one caller (`bindCaller`) and report partial progress
 * itself.
 *
 * Use it only when neither a single call nor a `steps` plan fits, since the shared flow's step checks, value
 * hand-offs and failure reports do not apply; every such command is listed in {@link FEISHU_ORCHESTRATED_COMMANDS}.
 */
export interface FeishuCustomCommandSpec<N extends FeishuOperationName> extends FeishuCommandBase<N> {
	orchestrate(
		context: ServiceCliInputContext,
		/** `maxPages` is the `--page-all` budget, for a command that declares `pagination`. */
		run: { tools: readonly N[]; dryRun: boolean; label: string; maxPages?: number },
	): Promise<
		((client: IFeishuService, options: FeishuCallOptions) => Promise<unknown>) & {
			readonly local?: (options: { signal?: AbortSignal }) => Promise<unknown>;
		}
	>;
	/**
	 * Options that make the invocation run in this process only (a plan of local work), through a `local` entry on the
	 * invocation `orchestrate` returns. For a command of reads, `dry-run` here is its own local plan.
	 */
	localOptions?: readonly string[];
	/**
	 * A list read that takes other reads around its pages (finding its container first, adding reactions after):
	 * `--page-all`/`--page-limit`, JSONL and the read-on hint as for a single list read, with the page budget handed to
	 * `orchestrate`, which must answer the merged shape (`items`, `pages`, `hasMore`, `pageToken`). The invocation
	 * must select one of `tools` (default all declared reads) for `--page-all` to apply.
	 */
	pagination?: { tools?: readonly N[]; itemsKey?: string };
	input?: never;
	run?: never;
	steps?: never;
	list?: never;
	follow?: never;
}

/**
 * The commands allowed to orchestrate their own tools, by `group name`. A new entry needs the reason no step plan
 * fits, next to its command.
 */
export const FEISHU_ORCHESTRATED_COMMANDS: ReadonlySet<string> = new Set([
	'drive upload',
	'docs export',
	'docs pull',
	'docs diff',
	// Follows the field pages, then the record pages, before one file write (`base-export.ts`).
	'base export',
	// List the sheets, then read each in row blocks sized by its grid, before one file write or the comparison
	// (`sheets-xlsx.ts`); a steps plan holds writes, not a run of reads.
	'sheets export',
	'sheets diff',
	// Reads around a list (`flows/message-read.ts`): the single chat with a user or the thread of a message first,
	// reactions or the user's mute settings after the pages; a steps plan holds writes, not reads with `--page-all`.
	'message list',
	'message mget',
	'message search',
	'chat list',
	// A part upload learns its block count from its first call (`drive-upload.ts`).
	'drive media upload',
	'drive media-upload',
	// Creates the export task, waits for it, downloads and writes one file; or uploads (in parts above 20 MiB), creates
	// the import task and may wait for it (`drive-transfer.ts`).
	'drive export',
	'drive import',
	// Look the node up, delete it, then (--wait) wait for an asynchronous deletion; or move a document in, then wait for
	// its task (`flows/wiki.ts`). A steps plan cannot wait; a follow-up cannot come after a lookup or tell an approval
	// from a finished move.
	'wiki node delete',
	'wiki move-docs',
]);

export type FeishuCommandSpec<N extends FeishuOperationName> =
	| FeishuSingleCommandSpec<N>
	| FeishuFlowCommandSpec<N>
	| FeishuCustomCommandSpec<N>;

const isRead = (tool: FeishuOperationName) => feishuOperationMeta(tool).risk === 'read';

/**
 * How to read on from a list that says more results remain (`hasMore`, with the cursor `pageToken`): a single page
 * continues with `--page-token` or `--page-all`, a `--page-all` run that stopped at its limit (it reports `pages`) with
 * `--page-token … --page-all` or a higher `--page-limit`. The cursor comes from Feishu and goes to stderr, so it is shown
 * only when it is a plain token (no spaces, quotes, control or escape characters); otherwise `--json` shows it.
 */
const SHOWN_PAGE_TOKEN = /^[A-Za-z0-9_\-+/=.]{1,512}$/u;

function feishuMoreResults(label: string, value: unknown): string | undefined {
	const result = feishuAsRecord(value);
	if (result.hasMore !== true) return undefined;
	const raw = typeof result.pageToken === 'string' ? result.pageToken : '';
	const token = SHOWN_PAGE_TOKEN.test(raw) ? raw : undefined;
	const cursor = token ? `--page-token ${token}` : raw ? '--page-token <pageToken from --json>' : undefined;
	if (typeof result.pages === 'number')
		return (
			`Feishu ${label} stopped at --page-limit after ${result.pages} page(s) and more results remain; read on with ` +
			`${cursor ? `${cursor} --page-all, or ` : ''}a higher --page-limit`
		);
	return (
		`Feishu ${label} printed one page and more results remain; read on with ` +
		`${cursor ? `${cursor}, or ` : ''}--page-all`
	);
}

/** Combinations that would ignore a declaration are refused when the command is defined. */
function assertSpec<N extends FeishuOperationName>(label: string, list: readonly N[], spec: FeishuCommandSpec<N>) {
	const { pagination, list: whole, follow } = spec as FeishuSingleCommandSpec<N>;
	if ((spec.steps && (pagination || whole || follow)) || (spec.orchestrate && (whole || follow)))
		throw new Error(`Feishu ${label} cannot declare pagination, a list or follow-up on a multi-step command`);
	if (whole && (pagination || !list.every(isRead)))
		throw new Error(`Feishu ${label} may only declare a whole list for reads without pagination`);
	if (spec.adjustRisk && list.every(isRead))
		throw new Error(`Feishu ${label} cannot adjust the risk of a read operation`);
	const paged = pagination?.tools ?? (pagination ? list : []);
	if (paged.some((tool) => !list.includes(tool) || !isRead(tool)))
		throw new Error(`Feishu ${label} may only page through its own read operations`);
	if (follow && (list.length !== 1 || isRead(list[0]!) || !isRead(follow.tool)))
		throw new Error(`Feishu ${label} may only follow up a single write with a read`);
}

/**
 * The single declarative Feishu command: the contract decides the confirmation flags, the read-only
 * admission, `--dry-run` and the `--as` check, all enforced for every tool an invocation uses before
 * anything is read. A dry run skips the write admission (it has no effect) but keeps the identity check.
 */
export function feishuCommand<N extends FeishuOperationName>(
	tools: N | readonly [N, ...N[]],
	spec: FeishuSingleCommandSpec<N> | FeishuFlowCommandSpec<N>,
): ServiceCliOperation<IFeishuService>;
export function feishuCommand<N extends FeishuOperationName>(
	tools: N | readonly [N, ...N[]],
	spec: FeishuCustomCommandSpec<N>,
): ServiceCliOperation<IFeishuService>;
export function feishuCommand<N extends FeishuOperationName>(
	tools: N | readonly [N, ...N[]],
	spec: FeishuCommandSpec<N>,
): ServiceCliOperation<IFeishuService> {
	const list: readonly N[] = typeof tools === 'string' ? [tools] : tools;
	const label = [spec.group, spec.name].filter(Boolean).join(' ');
	assertSpec(label, list, spec);
	const risk = feishuHighestRisk(list.map((tool) => feishuOperationMeta(tool).risk));
	const writes = list.filter((tool) => !isRead(tool));
	const previewable = writes.length > 0 && writes.every((tool) => feishuOperationMeta(tool).supportsDryRun === true);
	const {
		select,
		adjustRisk,
		gateText: modeGateText,
		description,
		pagination,
		list: whole,
		follow,
		...rest
	} = spec as FeishuSingleCommandSpec<N>;
	const { orchestrate, localOptions: ownLocal } = spec as Partial<
		Pick<FeishuCustomCommandSpec<N>, 'orchestrate' | 'localOptions'>
	>;
	if (ownLocal && !orchestrate) throw new Error(`Feishu ${label} may declare local options only when it orchestrates`);
	// A command of reads that plans local work under --dry-run handles the option itself.
	const ownDryRun = ownLocal?.includes('dry-run') === true;
	if (orchestrate && !FEISHU_ORCHESTRATED_COMMANDS.has(label))
		throw new Error(`Feishu ${label} may not orchestrate its own tools; use a single call or a steps plan`);
	const {
		input: _input,
		run: _run,
		steps: _steps,
		orchestrate: _orchestrate,
		localOptions: _localOptions,
		...command
	} = rest as typeof rest & { steps?: unknown; orchestrate?: unknown; localOptions?: unknown };
	const several = Boolean(spec.steps || orchestrate);
	const declared = spec.options ?? [];
	// A command that orchestrates its tools and declares --wait itself waits on its own terms.
	const ownWait = Boolean(orchestrate) && declared.some((option) => option.name === 'wait');
	// An adjusted risk may reach either write level, so both confirmations are accepted.
	const injected = [
		...feishuConfirmOptions(adjustRisk ? 'high-risk-write' : risk),
		...(previewable ? [feishuDryRunOption] : []),
		...(pagination ? feishuPageAllOptions : []),
		...(follow ? [feishuWaitOption] : []),
	];
	const options = [...declared, ...injected.filter((option) => !declared.some((entry) => entry.name === option.name))];
	const gateText = adjustRisk?.confirmText ?? modeGateText ?? feishuConfirmText(risk);
	const itemsKey = pagination?.itemsKey ?? 'items';
	return {
		...command,
		description: gateText ? `${description}; ${gateText}` : description,
		...(risk === 'read' ? {} : { mutating: true }),
		...(previewable
			? { supportsDryRun: true, localOptions: ['dry-run'] }
			: ownLocal
				? { localOptions: [...ownLocal] }
				: {}),
		...(pagination ? { listItems: itemsKey, moreResults: (value) => feishuMoreResults(label, value) } : {}),
		...(whole ? { listItems: whole.itemsKey } : {}),
		...(follow ? { optionTools: { wait: [follow.tool] } } : {}),
		...(options.length ? { options } : {}),
		async prepare(context) {
			let dryRun = false;
			let used: readonly N[] = [];
			const build = async (): Promise<Invoke> => {
				const selected = select ? select(context) : several ? list : list[0]!;
				used = typeof selected === 'string' ? [selected] : selected;
				if (!used.length || used.some((tool) => !list.includes(tool)))
					throw new ServiceCliInputError(`Feishu ${label} selected an undeclared operation`);
				const writing = used.some((tool) => !isRead(tool));
				dryRun = previewable && writing && context.options['dry-run'] === true;
				if (context.options['dry-run'] === true && !dryRun && !ownDryRun)
					throw new ServiceCliInputError(`--dry-run does not apply to this mode of feishu ${label}`);
				// Options this invocation would ignore are refused, never dropped silently.
				if (context.options.wait === true && context.options['page-all'] === true)
					throw new ServiceCliInputError('--wait cannot be combined with --page-all');
				if (context.options.wait === true && !follow && !ownWait)
					throw new ServiceCliInputError(`--wait does not apply to feishu ${label}`);
				const wait = follow !== undefined && context.options.wait === true;
				// Every tool the invocation may call passes the gate before any input is read; an adjusted risk applies to
				// its writes only, a read stays a read.
				for (const tool of used) {
					const meta = feishuOperationMeta(tool);
					const adjusted =
						adjustRisk && !dryRun && !isRead(tool) ? feishuWriteRisk(adjustRisk.risk(context, tool), label) : undefined;
					feishuGateRisk(
						context,
						{ risk: dryRun ? 'read' : (adjusted ?? meta.risk), identities: meta.identities },
						label,
					);
				}
				// The follow-up read is gated with the write, before any input is read.
				if (wait) feishuGateRisk(context, feishuOperationMeta(follow.tool), label);
				const pages = feishuPageBudget(context);
				const paged = pagination ? (pagination.tools ?? list.filter(isRead)) : [];
				// A paged orchestration reads other tools around its pages; one of them must be the paged list.
				const pagesApply =
					orchestrate && pagination
						? used.some((tool) => paged.includes(tool))
						: !several && used.every((tool) => paged.includes(tool));
				if (pages && !pagesApply)
					throw new ServiceCliInputError(`--page-all does not apply to this mode of feishu ${label}`);
				if (spec.steps) return feishuPrepareFlow(label, context, spec.steps, used, dryRun);
				if (orchestrate)
					return orchestrate(context, {
						tools: used,
						dryRun: dryRun || (ownDryRun && context.options['dry-run'] === true),
						label,
						...(pages ? { maxPages: pages } : {}),
					});
				if (used.length !== 1) throw new ServiceCliInputError(`Feishu ${label} selected several operations`);
				const tool = used[0]!;
				const raw = await (spec as FeishuSingleCommandSpec<N>).input(context, tool);
				const parsed = feishuParseInput(
					FeishuServiceContract[tool]['~orpc'].inputSchema!,
					dryRun ? feishuPreviewValue(raw ?? {}) : raw,
				) as FeishuHandlerInput<N>;
				const custom = dryRun ? undefined : spec.run?.(context, tool);
				if (custom && pages)
					throw new ServiceCliInputError(`Feishu ${label} cannot combine --page-all with this output`);
				if (custom && wait) throw new ServiceCliInputError(`Feishu ${label} cannot combine --wait with this output`);
				if (pages) {
					const request = { tool, input: parsed as FeishuServiceInputs[N], maxPages: pages, itemsKey, label };
					return async (client, { signal }) => {
						const { items, ...rest } = await feishuCollect(client, request, { signal });
						return { [itemsKey]: items, ...rest };
					};
				}
				if (wait && dryRun)
					return async (client, options) => ({
						...feishuAsRecord(await feishuCallTool(client, tool, parsed, options)),
						async: true,
					});
				if (wait) {
					const request = { tool, input: parsed, follow, label, selection: feishuSelectionFlags(context) };
					return (client, { signal }) => feishuFollowUp(client, request, signal);
				}
				const dispatch = custom ?? ((client, value, callOptions) => feishuCallTool(client, tool, value, callOptions));
				return (client, options) => dispatch(client, parsed, options);
			};
			let invoke: Invoke;
			try {
				invoke = await build();
			} catch (error) {
				throw feishuCliError(error);
			}
			// A typed preview never leaves this process: the same contract, handlers and preview client run locally,
			// with no runtime, credential or network. Hosts call its `local` entry (`localOptions`), with no client.
			return withFeishuCliErrors(
				dryRun
					? feishuLocalPreviewInvoke(context.identity, invoke, context.serviceConfig?.domain)
					: withFeishuScopeHint(invoke, context, { tools: used }),
			);
		},
	};
}
