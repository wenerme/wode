import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import type { LinearServiceClient } from '../client';
import { createIssueFriendly, updateIssueFriendly } from '../flows/issue';
import { parseLinearIssueRef, splitLinearLabelInputs } from '../flows/resolve';
import { LinearServiceContract } from '../LinearServiceContract';
import { linearConfirmOptions, linearDryRunOption, linearGate, linearLocalPreviewInvoke } from './command';
import { linearParseInput, linearReadText } from './input';
import { linearCliTable } from './output';
import {
	linearCliAssertNoClearConflict,
	linearCliReadInteger,
	linearCliReadOptionalString,
	linearCliReadStringArray,
	linearCliTeamWithDefault,
} from './spec-runtime';

function parseIssueRefForCli(raw: string, label: string): string {
	try {
		return parseLinearIssueRef(raw).value;
	} catch (error) {
		throw new ServiceCliInputError(error instanceof Error ? error.message : `Invalid ${label}`);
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

const CREATE_OPTIONS: readonly ServiceCliOption[] = [
	{ name: 'team', description: 'Team ID, key, or name' },
	{ name: 'description', description: 'Issue description or @file' },
	{ name: 'state', description: 'Workflow state ID or name' },
	{ name: 'assignee', description: 'Assignee ID, @me, email, or name' },
	{ name: 'project', description: 'Project ID, slugId, or name' },
	{ name: 'parent', description: 'Parent issue ID, identifier, or Linear URL' },
	{ name: 'cycle', description: 'Cycle ID' },
	{ name: 'milestone', description: 'Project milestone ID' },
	{ name: 'priority', description: 'Priority 0..4' },
	{ name: 'estimate', description: 'Complexity estimate (non-negative integer)' },
	{ name: 'due-date', description: 'Due date YYYY-MM-DD' },
	{ name: 'label', description: 'Label ID or name; repeatable or comma-separated', repeatable: true },
	...linearConfirmOptions('write'),
	linearDryRunOption,
];

const UPDATE_OPTIONS: readonly ServiceCliOption[] = [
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
	...linearConfirmOptions('write'),
	linearDryRunOption,
];

/**
 * Friendly `issue create` CLI command backed by `flows/issue.ts#createIssueFriendly`.
 * Enforces the write gate and all local validation before reading `@file`/stdin or touching the network.
 */
export const linearIssueCreateCliCommand: ServiceCliOperation<LinearServiceClient> = {
	group: 'issue',
	name: 'create',
	description: 'Create an issue',
	argument: 'title',
	mutating: true,
	supportsDryRun: true,
	localOptions: ['dry-run'],
	options: CREATE_OPTIONS,
	table: linearCliTable('issue'),
	async prepare(context) {
		const dryRun = context.options['dry-run'] === true;
		if (!dryRun) {
			linearGate(context, 'createIssue', 'issue create');
		}
		const title = context.args[0];
		const teamId = linearCliTeamWithDefault(context, 'team');
		const rawDescription = linearCliReadOptionalString(context.options, 'description');
		const stateId = linearCliReadOptionalString(context.options, 'state');
		const assigneeId = linearCliReadOptionalString(context.options, 'assignee');
		const projectId = linearCliReadOptionalString(context.options, 'project');
		const rawParent = linearCliReadOptionalString(context.options, 'parent');
		const parentId = rawParent !== undefined ? parseIssueRefForCli(rawParent, 'parent issue') : undefined;
		const cycleId = linearCliReadOptionalString(context.options, 'cycle');
		const projectMilestoneId = linearCliReadOptionalString(context.options, 'milestone');
		const priority = linearCliReadInteger(context.options, 'priority', 0, 4);
		const estimate = linearCliReadInteger(context.options, 'estimate', 0, Number.MAX_SAFE_INTEGER);
		const dueDate = linearCliReadOptionalString(context.options, 'due-date');
		const labelIds = normalizeLabelOption(linearCliReadStringArray(context.options, 'label'));

		const syncFields = {
			title,
			teamId,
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
		};
		// Preflight schema validation before reading any local `@file` / stdin.
		linearParseInput(LinearServiceContract.createIssue['~orpc'].inputSchema!, {
			...syncFields,
			description: rawDescription === undefined ? undefined : '',
			...(dryRun ? { dryRun: true } : {}),
		});

		const description =
			rawDescription === undefined
				? undefined
				: await linearReadText(context, rawDescription, 'Linear issue description');

		const parsed = linearParseInput(LinearServiceContract.createIssue['~orpc'].inputSchema!, {
			...syncFields,
			description,
			...(dryRun ? { dryRun: true } : {}),
		});

		if (dryRun) {
			return linearLocalPreviewInvoke((service, callOptions) =>
				createIssueFriendly(service, { ...parsed, dryRun: true }, callOptions),
			);
		}
		return (client, { signal }) => createIssueFriendly(client, parsed, { signal });
	},
};

/**
 * Friendly `issue update` CLI command backed by `flows/issue.ts#updateIssueFriendly`.
 * Enforces the write gate, clear-flag conflicts, and all local validation before reading `@file`/stdin.
 */
export const linearIssueUpdateCliCommand: ServiceCliOperation<LinearServiceClient> = {
	group: 'issue',
	name: 'update',
	description: 'Update an issue',
	argument: 'id',
	mutating: true,
	supportsDryRun: true,
	localOptions: ['dry-run'],
	options: UPDATE_OPTIONS,
	table: linearCliTable('issue'),
	async prepare(context) {
		const dryRun = context.options['dry-run'] === true;
		if (!dryRun) {
			linearGate(context, 'updateIssue', 'issue update');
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

		const rawId = context.args[0];
		const id = typeof rawId === 'string' && rawId.trim().length > 0 ? parseIssueRefForCli(rawId, 'issue ID') : rawId;
		const rawDescription = linearCliReadOptionalString(context.options, 'description');
		const stateId = linearCliReadOptionalString(context.options, 'state');
		const assigneeId = context.options['clear-assignee']
			? null
			: linearCliReadOptionalString(context.options, 'assignee');
		const projectId = context.options['clear-project'] ? null : linearCliReadOptionalString(context.options, 'project');
		const rawParent = context.options['clear-parent'] ? null : linearCliReadOptionalString(context.options, 'parent');
		const parentId = typeof rawParent === 'string' ? parseIssueRefForCli(rawParent, 'parent issue') : rawParent;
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

		const syncFields = {
			id,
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
		// Preflight schema validation (including "requires at least one change") before reading any local `@file`.
		linearParseInput(LinearServiceContract.updateIssue['~orpc'].inputSchema!, {
			...syncFields,
			description: rawDescription === undefined ? undefined : '',
			...(dryRun ? { dryRun: true } : {}),
		});

		const description =
			rawDescription === undefined
				? undefined
				: await linearReadText(context, rawDescription, 'Linear issue description');

		const parsed = linearParseInput(LinearServiceContract.updateIssue['~orpc'].inputSchema!, {
			...syncFields,
			description,
			...(dryRun ? { dryRun: true } : {}),
		});

		if (dryRun) {
			return linearLocalPreviewInvoke((service, callOptions) =>
				updateIssueFriendly(service, { ...parsed, dryRun: true }, callOptions),
			);
		}
		return (client, { signal }) => updateIssueFriendly(client, parsed, { signal });
	},
};
