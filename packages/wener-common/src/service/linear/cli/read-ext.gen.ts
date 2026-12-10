// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearReadExtMethodInputs } from '../schema/read-ext.gen';
import { linearCommand } from './command';
import { linearParseInput, linearReadText } from './input';
import { linearCliTable } from './output';
import {
	linearCliAssertNoClearConflict,
	linearCliJsonObject,
	linearCliPageInput,
	linearCliReadInteger,
	linearCliReadNumber,
	linearCliReadOptionalBoolean,
	linearCliReadOptionalString,
	linearCliReadRequiredString,
	linearCliReadStringArray,
	linearCliTeamWithDefault,
} from './spec-runtime';

// Keep generated helper references live even when a domain omits some parsers.
void [
	LinearReadExtMethodInputs,
	linearParseInput,
	linearReadText,
	linearCliAssertNoClearConflict,
	linearCliJsonObject,
	linearCliPageInput,
	linearCliReadInteger,
	linearCliReadNumber,
	linearCliReadOptionalBoolean,
	linearCliReadOptionalString,
	linearCliReadRequiredString,
	linearCliReadStringArray,
	linearCliTeamWithDefault,
];

export const linearReadExtGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	searchIssues: linearCommand("searchIssues" as never, {
		group: "issue",
		name: "search",
		description: "Search issues across teams by text",
		argument: "query",
		examples: [
			{ command: "woctl linear issue search \"oauth timeout\" --limit 20", description: "Search issues by full text." },
		],
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "team", description: "Team ID to boost results" },
			{ name: "include-comments", description: "Search inside issue comments", type: 'boolean' },
			{ name: "filter", description: "Linear IssueFilter JSON or @file" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("issues"),
		async input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _arg_term = context.args[0];
			const _opt_teamId = linearCliReadOptionalString(context.options, "team");
			const _opt_includeComments = context.options["include-comments"] === true;
			const _raw_filter = linearCliReadOptionalString(context.options, "filter");
			linearParseInput(LinearReadExtMethodInputs.searchIssues, { ..._page, term: _arg_term, teamId: _opt_teamId, includeComments: _opt_includeComments });
			const _val_filter = _raw_filter === undefined ? undefined : await linearCliJsonObject(context, _raw_filter, "Linear issue filter");
			return { ..._page, term: _arg_term, teamId: _opt_teamId, includeComments: _opt_includeComments, filter: _val_filter } as never;
		},
	}),
	listMyIssues: linearCommand("listMyIssues" as never, {
		group: "issue",
		name: "mine",
		description: "List issues assigned to the authenticated viewer",
		examples: [
			{ command: "woctl linear issue mine --limit 20", description: "List open issues assigned to you." },
		],
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "team", description: "Team ID" },
			{ name: "state", description: "Workflow state ID" },
			{ name: "project", description: "Project ID" },
			{ name: "label", description: "Label ID" },
			{ name: "cycle", description: "Cycle ID" },
			{ name: "priority", description: "Priority 0..4" },
			{ name: "all-states", description: "Include completed and canceled issues", type: 'boolean' },
			{ name: "filter", description: "Linear IssueFilter JSON or @file" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("issues"),
		async input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _opt_teamId = linearCliReadOptionalString(context.options, "team");
			const _opt_stateId = linearCliReadOptionalString(context.options, "state");
			const _opt_projectId = linearCliReadOptionalString(context.options, "project");
			const _opt_labelId = linearCliReadOptionalString(context.options, "label");
			const _opt_cycleId = linearCliReadOptionalString(context.options, "cycle");
			const _opt_priority = linearCliReadInteger(context.options, "priority", 0, 4);
			const _opt_includeCompleted = context.options["all-states"] === true;
			const _raw_filter = linearCliReadOptionalString(context.options, "filter");
			linearParseInput(LinearReadExtMethodInputs.listMyIssues, { ..._page, teamId: _opt_teamId, stateId: _opt_stateId, projectId: _opt_projectId, labelId: _opt_labelId, cycleId: _opt_cycleId, priority: _opt_priority, includeCompleted: _opt_includeCompleted });
			const _val_filter = _raw_filter === undefined ? undefined : await linearCliJsonObject(context, _raw_filter, "Linear issue filter");
			return { ..._page, teamId: _opt_teamId, stateId: _opt_stateId, projectId: _opt_projectId, labelId: _opt_labelId, cycleId: _opt_cycleId, priority: _opt_priority, includeCompleted: _opt_includeCompleted, filter: _val_filter } as never;
		},
	}),
	getTeam: linearCommand("getTeam" as never, {
		group: "team",
		name: "get",
		description: "Get one team",
		argument: "id",
		table: linearCliTable("team"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	listTeamMembers: linearCommand("listTeamMembers" as never, {
		group: "team",
		name: "members",
		description: "List members of a team",
		argument: "team",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "query", description: "Filter by name or email" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("users"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _arg_teamId = context.args[0];
			const _opt_query = linearCliReadOptionalString(context.options, "query");
			return { ..._page, teamId: _arg_teamId, query: _opt_query } as never;
		},
	}),
	getUser: linearCommand("getUser" as never, {
		group: "user",
		name: "get",
		description: "Get one user",
		argument: "id",
		table: linearCliTable("user"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	getProject: linearCommand("getProject" as never, {
		group: "project",
		name: "get",
		aliases: ["view"],
		description: "Get one project",
		argument: "id",
		table: linearCliTable("project"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	listLabels: linearCommand("listLabels" as never, {
		group: "label",
		name: "list",
		aliases: ["ls"],
		description: "List issue labels",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "team", description: "Team ID" },
			{ name: "query", description: "Filter by label name" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("labels"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _opt_teamId = linearCliReadOptionalString(context.options, "team");
			const _opt_query = linearCliReadOptionalString(context.options, "query");
			return { ..._page, teamId: _opt_teamId, query: _opt_query } as never;
		},
	}),
	listIssueRelations: linearCommand("listIssueRelations" as never, {
		group: "issue relation",
		name: "list",
		aliases: ["ls"],
		description: "List issue relations",
		argument: "id",
		options: [
			{ name: "limit", description: "Result limit, max 100" },
			{ name: "after", description: "Relay cursor" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("relations"),
		input(context) {
			const _arg_issueId = context.args[0];
			const _opt_first = linearCliReadInteger(context.options, "limit", 1, 100);
			const _opt_after = linearCliReadOptionalString(context.options, "after");
			return { issueId: _arg_issueId, first: _opt_first, after: _opt_after } as never;
		},
	}),
	listIssueAttachments: linearCommand("listIssueAttachments" as never, {
		group: "attachment",
		name: "list",
		aliases: ["ls"],
		description: "List issue attachments",
		argument: "issue",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("attachments"),
		input(context) {
			const _page = linearCliPageInput(context.options, false);
			const _arg_issueId = context.args[0];
			return { ..._page, issueId: _arg_issueId } as never;
		},
	}),
	listIssueChildren: linearCommand("listIssueChildren" as never, {
		group: "issue",
		name: "children",
		description: "List sub-issues of an issue",
		argument: "id",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("issues"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _arg_issueId = context.args[0];
			return { ..._page, issueId: _arg_issueId } as never;
		},
	}),
};

export const linearReadExtCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearReadExtGeneratedCommands.searchIssues!,
	linearReadExtGeneratedCommands.listMyIssues!,
	linearReadExtGeneratedCommands.getTeam!,
	linearReadExtGeneratedCommands.listTeamMembers!,
	linearReadExtGeneratedCommands.getUser!,
	linearReadExtGeneratedCommands.getProject!,
	linearReadExtGeneratedCommands.listLabels!,
	linearReadExtGeneratedCommands.listIssueRelations!,
	linearReadExtGeneratedCommands.listIssueAttachments!,
	linearReadExtGeneratedCommands.listIssueChildren!,
];
