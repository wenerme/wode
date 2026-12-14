import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import type { LinearServiceClient } from '../client';
import {
	batchArchiveIssues,
	batchUpdateIssues,
	LINEAR_BATCH_MAX_IDS,
	normalizeLinearBatchIds,
} from '../flows/issue-batch';
import { parseLinearIssueRef, splitLinearLabelInputs } from '../flows/resolve';
import { LinearServiceContract } from '../LinearServiceContract';
import { linearConfirmOptions, linearDryRunOption, linearGateRisk, linearLocalPreviewInvoke } from './command';
import { linearParseInput, linearReadText } from './input';
import { linearCliTable } from './output';
import {
	linearCliAssertNoClearConflict,
	linearCliReadInteger,
	linearCliReadOptionalString,
	linearCliReadStringArray,
} from './spec-runtime';

function collectBatchIds(args: readonly string[], optionValues: string[] | undefined): string[] {
	if (args.length > 0 && optionValues && optionValues.length > 0) {
		throw new ServiceCliInputError('Provide issue IDs either as positional arguments or via --ids, not both');
	}
	const combined = optionValues?.length ? optionValues : [...args];
	try {
		return normalizeLinearBatchIds(combined);
	} catch (error) {
		throw new ServiceCliInputError(error instanceof Error ? error.message : 'Invalid batch issue IDs');
	}
}

function normalizeLabelOption(values: string[] | undefined): string[] | undefined {
	if (values === undefined) return undefined;
	const rawTokens: string[] = [];
	for (const entry of values) {
		for (const part of entry.split(',')) {
			const trimmed = part.trim();
			if (trimmed) rawTokens.push(trimmed);
		}
	}
	if (rawTokens.length === 0) {
		throw new ServiceCliInputError('--label must contain at least one non-empty value');
	}
	if (rawTokens.length > 100) {
		throw new ServiceCliInputError('--label accepts at most 100 values');
	}
	return splitLinearLabelInputs(rawTokens);
}

function batchExitCode(value: unknown): number | undefined {
	if (value !== null && typeof value === 'object') {
		if ((value as { dryRun?: unknown }).dryRun === true) return undefined;
		const failed = (value as { failed?: unknown }).failed;
		if (Array.isArray(failed)) return failed.length > 0 ? 1 : 0;
	}
	return undefined;
}

const BATCH_UPDATE_OPTIONS: readonly ServiceCliOption[] = [
	{
		name: 'ids',
		description: `Issue IDs or identifiers (repeatable or comma-separated, max ${LINEAR_BATCH_MAX_IDS})`,
		repeatable: true,
	},
	{ name: 'description', description: 'Issue description or @file' },
	{ name: 'state', description: 'Workflow state ID or name' },
	{ name: 'assignee', description: 'Assignee ID, @me, email, or name' },
	{ name: 'clear-assignee', description: 'Clear assignee', type: 'boolean' },
	{ name: 'project', description: 'Project ID, slugId, or name' },
	{ name: 'clear-project', description: 'Clear project', type: 'boolean' },
	{ name: 'parent', description: 'Parent issue ID, identifier, or Linear URL' },
	{ name: 'clear-parent', description: 'Clear parent issue', type: 'boolean' },
	{ name: 'cycle', description: 'Cycle ID' },
	{ name: 'clear-cycle', description: 'Clear cycle', type: 'boolean' },
	{ name: 'milestone', description: 'Project milestone ID' },
	{ name: 'clear-milestone', description: 'Clear project milestone', type: 'boolean' },
	{ name: 'priority', description: 'Priority 0..4' },
	{ name: 'estimate', description: 'Complexity estimate (non-negative integer)' },
	{ name: 'clear-estimate', description: 'Clear estimate', type: 'boolean' },
	{ name: 'due-date', description: 'Due date YYYY-MM-DD' },
	{ name: 'clear-due-date', description: 'Clear due date', type: 'boolean' },
	{ name: 'label', description: 'Label ID or name; repeatable or comma-separated', repeatable: true },
	{ name: 'title', description: 'Issue title' },
	...linearConfirmOptions('high-risk-write'),
	linearDryRunOption,
];

const BATCH_ARCHIVE_OPTIONS: readonly ServiceCliOption[] = [
	{
		name: 'ids',
		description: `Issue IDs or identifiers (repeatable or comma-separated, max ${LINEAR_BATCH_MAX_IDS})`,
		repeatable: true,
	},
	{ name: 'trash', description: 'Move issues to trash instead of archiving', type: 'boolean' },
	...linearConfirmOptions('high-risk-write'),
	linearDryRunOption,
];

/**
 * High-risk batch issue update command backed by `flows/issue-batch.ts#batchUpdateIssues`.
 * Requires `readOnly: false`, `--yes`, and `--confirm-high-risk`; returns exit code 1 on partial failures.
 */
export const linearIssueBatchUpdateCliCommand: ServiceCliOperation<LinearServiceClient> = {
	group: 'issue',
	name: 'batch-update',
	description: `Update up to ${LINEAR_BATCH_MAX_IDS} issues in one batch (high-risk write)`,
	arguments: '[ids...]',
	variadic: true,
	examples: [
		{
			command: 'woctl linear issue batch-update ENG-1 ENG-2 --state "In Progress" --yes --confirm-high-risk',
			description: 'Move multiple issues to a target state.',
		},
		{
			command: 'woctl linear issue batch-update --ids ENG-1,ENG-2 --priority 2 --dry-run --json',
			description: 'Preview a batch update locally without network calls.',
		},
	],
	mutating: true,
	supportsDryRun: true,
	localOptions: ['dry-run'],
	options: BATCH_UPDATE_OPTIONS,
	table: linearCliTable('batchResult'),
	exitCode: batchExitCode,
	async prepare(context) {
		const dryRun = context.options['dry-run'] === true;
		if (!dryRun) {
			linearGateRisk(context, { risk: 'high-risk-write' }, 'issue batch-update');
		}
		for (const [clearOpt, targetOpt] of [
			['clear-assignee', 'assignee'],
			['clear-project', 'project'],
			['clear-parent', 'parent'],
			['clear-cycle', 'cycle'],
			['clear-milestone', 'milestone'],
			['clear-estimate', 'estimate'],
			['clear-due-date', 'due-date'],
		] as const) {
			linearCliAssertNoClearConflict(context.options, clearOpt, targetOpt);
		}

		const ids = collectBatchIds(context.args, linearCliReadStringArray(context.options, 'ids'));
		const rawDescription = linearCliReadOptionalString(context.options, 'description');
		const stateId = linearCliReadOptionalString(context.options, 'state');
		const assigneeId = context.options['clear-assignee']
			? null
			: linearCliReadOptionalString(context.options, 'assignee');
		const projectId = context.options['clear-project'] ? null : linearCliReadOptionalString(context.options, 'project');
		const rawParent = context.options['clear-parent'] ? null : linearCliReadOptionalString(context.options, 'parent');
		let parentId: string | null | undefined;
		if (typeof rawParent === 'string') {
			try {
				parentId = parseLinearIssueRef(rawParent).value;
			} catch (error) {
				throw new ServiceCliInputError(error instanceof Error ? error.message : 'Invalid parent issue reference');
			}
		} else {
			parentId = rawParent;
		}
		const cycleId = context.options['clear-cycle'] ? null : linearCliReadOptionalString(context.options, 'cycle');
		const projectMilestoneId = context.options['clear-milestone']
			? null
			: linearCliReadOptionalString(context.options, 'milestone');
		const priority = linearCliReadInteger(context.options, 'priority', 0, 4);
		const estimate = context.options['clear-estimate']
			? null
			: linearCliReadInteger(context.options, 'estimate', 0, Number.MAX_SAFE_INTEGER);
		const dueDate = context.options['clear-due-date'] ? null : linearCliReadOptionalString(context.options, 'due-date');
		const labelIds = normalizeLabelOption(linearCliReadStringArray(context.options, 'label'));
		const title = linearCliReadOptionalString(context.options, 'title');

		const syncChanges = {
			stateId,
			assigneeId,
			projectId,
			parentId,
			cycleId,
			projectMilestoneId,
			priority,
			estimate,
			dueDate,
			labelIds,
			title,
		};
		// Preflight schema validation before reading any local `@file` / stdin.
		linearParseInput(LinearServiceContract.updateIssue['~orpc'].inputSchema!, {
			id: ids[0],
			...syncChanges,
			description: rawDescription === undefined ? undefined : '',
			...(dryRun ? { dryRun: true } : {}),
		});

		const description =
			rawDescription === undefined
				? undefined
				: await linearReadText(context, rawDescription, 'Linear issue description');

		const validated = linearParseInput(LinearServiceContract.updateIssue['~orpc'].inputSchema!, {
			id: ids[0],
			...syncChanges,
			description,
			...(dryRun ? { dryRun: true } : {}),
		});
		const { id: _id, dryRun: _dryRun, ...changes } = validated;

		if (dryRun) {
			return linearLocalPreviewInvoke((service, callOptions) =>
				batchUpdateIssues(service, { ids, ...changes, dryRun: true }, callOptions),
			);
		}
		return (client, { signal }) => batchUpdateIssues(client, { ids, ...changes }, { signal });
	},
};

/**
 * High-risk batch issue archive command backed by `flows/issue-batch.ts#batchArchiveIssues`.
 * Requires `readOnly: false`, `--yes`, and `--confirm-high-risk`; returns exit code 1 on partial failures.
 */
export const linearIssueBatchArchiveCliCommand: ServiceCliOperation<LinearServiceClient> = {
	group: 'issue',
	name: 'batch-archive',
	description: `Archive up to ${LINEAR_BATCH_MAX_IDS} issues in one batch (high-risk write)`,
	arguments: '[ids...]',
	variadic: true,
	examples: [
		{
			command: 'woctl linear issue batch-archive ENG-1 ENG-2 --yes --confirm-high-risk',
			description: 'Archive multiple issues.',
		},
		{
			command: 'woctl linear issue batch-archive --ids ENG-1,ENG-2 --trash --dry-run --json',
			description: 'Preview a batch archive locally without network calls.',
		},
	],
	mutating: true,
	supportsDryRun: true,
	localOptions: ['dry-run'],
	options: BATCH_ARCHIVE_OPTIONS,
	table: linearCliTable('batchResult'),
	exitCode: batchExitCode,
	prepare(context) {
		const dryRun = context.options['dry-run'] === true;
		if (!dryRun) {
			linearGateRisk(context, { risk: 'high-risk-write' }, 'issue batch-archive');
		}
		const ids = collectBatchIds(context.args, linearCliReadStringArray(context.options, 'ids'));
		const trash = context.options.trash === true ? true : undefined;

		if (dryRun) {
			return linearLocalPreviewInvoke((service, callOptions) =>
				batchArchiveIssues(service, { ids, ...(trash ? { trash } : {}), dryRun: true }, callOptions),
			);
		}
		return (client, { signal }) => batchArchiveIssues(client, { ids, ...(trash ? { trash } : {}) }, { signal });
	},
};
