import { type ServiceCliOption, type ServiceCliOperation, serviceCliString } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import type { LinearServiceClient } from '../client';
import { getLinearIssueDetail, resolveLinearTeamIdReadOnly } from '../flows/issue-read';
import { linearFollowPages } from '../flows/pages';
import { LinearMethodInputs } from '../LinearServiceContract';
import { linearCommand, linearGate, linearMoreResults, linearPageAllOptions, linearPageBudget } from './command';
import { linearParseInput } from './input';
import { linearCliTable } from './output';
import { linearReadExtCliCommands, linearReadExtGeneratedCommands } from './read-ext.gen';
import {
	linearCliJsonObject,
	linearCliPageInput,
	linearCliReadInteger,
	linearCliReadOptionalString,
} from './spec-runtime';

/** Safe token patterns echoed to stderr without allowing terminal escape injection. */
const SHOWN_CURSOR = /^[A-Za-z0-9_\-+/=.:]{1,512}$/u;
const SHOWN_ISSUE_REF = /^[A-Za-z0-9_\-:.]{1,128}$/u;

function asRecord(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function readConnectionPagination(value: unknown): { hasNextPage: boolean; cursorHint?: string } {
	const pageInfo = asRecord(asRecord(value).pageInfo);
	if (pageInfo.hasNextPage !== true) return { hasNextPage: false };
	const raw = typeof pageInfo.endCursor === 'string' ? pageInfo.endCursor : '';
	if (!raw) return { hasNextPage: true };
	const cursorHint = SHOWN_CURSOR.test(raw) ? `--after ${raw}` : '--after <endCursor from --json>';
	return { hasNextPage: true, cursorHint };
}

/**
 * Truncation notice for `issue relation list`, inspecting both `relations.pageInfo.hasNextPage`
 * and `inverseRelations.pageInfo.hasNextPage`.
 */
export function linearIssueRelationsMoreResults(value: unknown): string | undefined {
	const result = asRecord(value);
	const truncated: Array<{ name: 'relations' | 'inverseRelations'; cursorHint?: string }> = [];
	for (const key of ['relations', 'inverseRelations'] as const) {
		const info = readConnectionPagination(result[key]);
		if (info.hasNextPage) truncated.push({ name: key, cursorHint: info.cursorHint });
	}
	if (!truncated.length) return undefined;
	const names = truncated.map((entry) => entry.name).join(', ');
	const hints = truncated
		.filter((entry) => entry.cursorHint)
		.map((entry) => (truncated.length > 1 ? `${entry.name}: ${entry.cursorHint}` : entry.cursorHint!))
		.join('; ');
	return hints
		? `Linear issue relation list printed one page and more results remain (${names}); read on with ${hints}`
		: `Linear issue relation list printed one page and more results remain (${names}); read on with --after <endCursor from --json>`;
}

/**
 * Truncation notice for `issue get --with-*`, inspecting expanded comments, relations,
 * inverseRelations, attachments, and children connections.
 */
export function linearIssueDetailMoreResults(value: unknown): string | undefined {
	const result = asRecord(value);
	const rawRef =
		typeof result.identifier === 'string' ? result.identifier : typeof result.id === 'string' ? result.id : '';
	const ref = SHOWN_ISSUE_REF.test(rawRef) ? rawRef : '<issue>';
	const truncatedNames: string[] = [];
	const commands: string[] = [];
	const seenCommands = new Set<string>();
	const addCommand = (cmd: string) => {
		if (!seenCommands.has(cmd)) {
			seenCommands.add(cmd);
			commands.push(cmd);
		}
	};

	const checks: ReadonlyArray<{
		key: 'comments' | 'relations' | 'inverseRelations' | 'attachments' | 'children';
		command: (cursorHint?: string) => string;
	}> = [
		{
			key: 'comments',
			command: (cursorHint) => `woctl linear comment list ${ref}${cursorHint ? ` ${cursorHint}` : ''} --page-all`,
		},
		{
			key: 'relations',
			command: (cursorHint) => `woctl linear issue relation list ${ref}${cursorHint ? ` ${cursorHint}` : ''}`,
		},
		{
			key: 'inverseRelations',
			command: (cursorHint) => `woctl linear issue relation list ${ref}${cursorHint ? ` ${cursorHint}` : ''}`,
		},
		{
			key: 'attachments',
			command: (cursorHint) => `woctl linear attachment list ${ref}${cursorHint ? ` ${cursorHint}` : ''} --page-all`,
		},
		{
			key: 'children',
			command: (cursorHint) => `woctl linear issue children ${ref}${cursorHint ? ` ${cursorHint}` : ''} --page-all`,
		},
	];

	for (const check of checks) {
		const info = readConnectionPagination(result[check.key]);
		if (info.hasNextPage) {
			truncatedNames.push(check.key);
			addCommand(check.command(info.cursorHint));
		}
	}
	if (!truncatedNames.length) return undefined;
	return `Linear issue get truncated expanded sub-resources (${truncatedNames.join(', ')}); fetch remaining pages with: ${commands.join('; ')}`;
}

/**
 * Thin CLI wrappers for read-composition flows (`state list` global/key lookup, `issue list` extended filters,
 * and `issue get --with-*` detail expansion), keeping generated single-step commands untouched.
 */

export const linearStateListCliCommand: ServiceCliOperation<LinearServiceClient> = {
	group: 'state',
	name: 'list',
	aliases: ['ls'],
	description: 'List workflow states (global when --team is omitted, or by team ID/key)',
	listItems: 'nodes',
	moreResults: (value) => linearMoreResults('state list', value),
	options: [
		{ name: 'limit', description: 'Result limit, max 100', default: '50' },
		{ name: 'after', description: 'Relay cursor' },
		{ name: 'team', description: 'Team ID or uppercase key (defaults to defaultTeam or all teams)' },
		...linearPageAllOptions,
	] as readonly ServiceCliOption[],
	table: linearCliTable('states'),
	prepare(context) {
		linearGate(context, 'listIssueState', 'state list');
		const maxPages = linearPageBudget(context);
		const page = linearCliPageInput(context.options, false);
		const explicitTeam = serviceCliString(context.options, 'team');
		if (explicitTeam !== undefined && !explicitTeam.trim()) {
			throw new ServiceCliInputError('--team is required');
		}
		const fallbackTeam =
			typeof context.serviceConfig?.defaultTeam === 'string' ? context.serviceConfig.defaultTeam.trim() : '';
		const teamRef = explicitTeam?.trim() || fallbackTeam || undefined;

		if (!teamRef) {
			const parsed = linearParseInput(LinearMethodInputs.listWorkflowStates, {
				...page,
				includeArchived: false,
			});
			if (maxPages !== undefined) {
				return (client, { signal }) =>
					linearFollowPages(
						(after) =>
							client.listWorkflowStates(
								{ ...parsed, ...(after === undefined ? {} : { after }) },
								{ signal },
							) as Promise<Record<string, unknown>>,
						{ limit: maxPages, label: 'state list', startCursor: parsed.after },
						signal,
					);
			}
			return (client, { signal }) => client.listWorkflowStates(parsed, { signal });
		}

		// Validate page bounds and teamRef shape synchronously before any network call.
		const preflight = linearParseInput(LinearMethodInputs.listIssueState, { ...page, teamId: teamRef });
		if (maxPages !== undefined) {
			return async (client, { signal }) => {
				const teamId = await resolveLinearTeamIdReadOnly(client, teamRef, { signal });
				return linearFollowPages(
					(after) =>
						client.listIssueState(
							{ ...preflight, teamId, ...(after === undefined ? {} : { after }) },
							{ signal },
						) as Promise<Record<string, unknown>>,
					{ limit: maxPages, label: 'state list', startCursor: preflight.after },
					signal,
				);
			};
		}
		return async (client, { signal }) => {
			const teamId = await resolveLinearTeamIdReadOnly(client, teamRef, { signal });
			return client.listIssueState({ ...preflight, teamId }, { signal });
		};
	},
};

export const linearIssueListCliCommand: ServiceCliOperation<LinearServiceClient> = linearCommand('listIssue', {
	group: 'issue',
	name: 'list',
	aliases: ['ls'],
	description: 'List issues',
	pagination: true,
	options: [
		{ name: 'limit', description: 'Result limit, max 100', default: '50' },
		{ name: 'after', description: 'Relay cursor' },
		{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
		{ name: 'team', description: 'Team ID' },
		{ name: 'query', description: 'Filter by name or text' },
		{ name: 'search', description: 'Filter by text (alias for --query)' },
		{ name: 'assignee', description: 'Assignee ID' },
		{ name: 'project', description: 'Project ID' },
		{ name: 'state', description: 'Workflow state ID' },
		{ name: 'label', description: 'Label ID' },
		{ name: 'cycle', description: 'Cycle ID' },
		{ name: 'priority', description: 'Priority 0..4' },
		{ name: 'updated-after', description: 'Only issues updated after ISO timestamp' },
		{ name: 'filter', description: 'Linear IssueFilter JSON or @file' },
	] as readonly ServiceCliOption[],
	table: linearCliTable('issues'),
	async input(context) {
		const page = linearCliPageInput(context.options, true);
		const rawQuery = linearCliReadOptionalString(context.options, 'query');
		const rawSearch = linearCliReadOptionalString(context.options, 'search');
		if (rawQuery !== undefined && rawSearch !== undefined) {
			throw new ServiceCliInputError('--search cannot be combined with --query');
		}
		const query = rawQuery ?? rawSearch;
		const teamId = linearCliReadOptionalString(context.options, 'team');
		const assigneeId = linearCliReadOptionalString(context.options, 'assignee');
		const projectId = linearCliReadOptionalString(context.options, 'project');
		const stateId = linearCliReadOptionalString(context.options, 'state');
		const labelId = linearCliReadOptionalString(context.options, 'label');
		const cycleId = linearCliReadOptionalString(context.options, 'cycle');
		const priority = linearCliReadInteger(context.options, 'priority', 0, 4);
		const updatedAfter = linearCliReadOptionalString(context.options, 'updated-after');
		const rawFilter = linearCliReadOptionalString(context.options, 'filter');
		linearParseInput(LinearMethodInputs.listIssue, {
			...page,
			teamId,
			query,
			assigneeId,
			projectId,
			stateId,
			labelId,
			cycleId,
			priority,
			updatedAfter,
		});
		const filter =
			rawFilter === undefined ? undefined : await linearCliJsonObject(context, rawFilter, 'Linear issue filter');
		return {
			...page,
			teamId,
			query,
			assigneeId,
			projectId,
			stateId,
			labelId,
			cycleId,
			priority,
			updatedAfter,
			filter,
		} as never;
	},
});

export const linearIssueGetCliCommand: ServiceCliOperation<LinearServiceClient> = {
	group: 'issue',
	name: 'get',
	aliases: ['view'],
	description: 'Get one issue with optional expanded relations, comments, attachments, or sub-issues',
	argument: 'id',
	options: [
		{ name: 'with-comments', description: 'Include issue comments', type: 'boolean' },
		{ name: 'with-relations', description: 'Include issue relations and inverse relations', type: 'boolean' },
		{ name: 'with-attachments', description: 'Include issue attachments', type: 'boolean' },
		{ name: 'with-children', description: 'Include sub-issues (children)', type: 'boolean' },
	] as readonly ServiceCliOption[],
	table: linearCliTable('issue'),
	moreResults: (value) => linearIssueDetailMoreResults(value),
	prepare(context) {
		linearGate(context, 'getIssue', 'issue get');
		const parsed = linearParseInput(LinearMethodInputs.getIssue, { id: context.args[0] });
		const withComments = context.options['with-comments'] === true;
		const withRelations = context.options['with-relations'] === true;
		const withAttachments = context.options['with-attachments'] === true;
		const withChildren = context.options['with-children'] === true;
		if (!withComments && !withRelations && !withAttachments && !withChildren) {
			return (client, { signal }) => client.getIssue(parsed, { signal });
		}
		return (client, { signal }) =>
			getLinearIssueDetail(
				client,
				{
					id: parsed.id,
					withComments,
					withRelations,
					withAttachments,
					withChildren,
				},
				{ signal },
			);
	},
};

export const linearIssueRelationListCliCommand: ServiceCliOperation<LinearServiceClient> = {
	...linearReadExtGeneratedCommands.listIssueRelations!,
	moreResults: (value) => linearIssueRelationsMoreResults(value),
};

const ENHANCED_OVERRIDES = new Map<string, ServiceCliOperation<LinearServiceClient>>([
	['state list', linearStateListCliCommand],
	['issue list', linearIssueListCliCommand],
	['issue get', linearIssueGetCliCommand],
	['issue relation list', linearIssueRelationListCliCommand],
]);

/** Replace selected base commands with their read-composition wrappers while preserving declaration order. */
export function applyLinearReadEnhancements(
	commands: readonly ServiceCliOperation<LinearServiceClient>[],
): readonly ServiceCliOperation<LinearServiceClient>[] {
	const apply = (cmd: ServiceCliOperation<LinearServiceClient>) => {
		const key = `${'group' in cmd && cmd.group ? `${cmd.group} ` : ''}${cmd.name}`;
		return ENHANCED_OVERRIDES.get(key) ?? cmd;
	};
	return [...commands.map(apply), ...linearReadExtCliCommands.map(apply)];
}
