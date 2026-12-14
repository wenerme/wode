// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearIssueMethodInputs } from '../schema/issue.gen';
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
	LinearIssueMethodInputs,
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

export const linearIssueGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	listIssue: linearCommand("listIssue" as never, {
		group: "issue",
		name: "list",
		aliases: ["ls"],
		description: "List issues",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "team", description: "Team ID" },
			{ name: "query", description: "Filter by name or text" },
			{ name: "assignee", description: "Assignee ID" },
			{ name: "project", description: "Project ID" },
			{ name: "state", description: "Workflow state ID" },
			{ name: "updated-after", description: "Only issues updated after ISO timestamp" },
			{ name: "filter", description: "Linear IssueFilter JSON or @file" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("issues"),
		async input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _opt_teamId = linearCliReadOptionalString(context.options, "team");
			const _opt_query = linearCliReadOptionalString(context.options, "query");
			const _opt_assigneeId = linearCliReadOptionalString(context.options, "assignee");
			const _opt_projectId = linearCliReadOptionalString(context.options, "project");
			const _opt_stateId = linearCliReadOptionalString(context.options, "state");
			const _opt_updatedAfter = linearCliReadOptionalString(context.options, "updated-after");
			const _raw_filter = linearCliReadOptionalString(context.options, "filter");
			linearParseInput(LinearIssueMethodInputs.listIssue, { ..._page, teamId: _opt_teamId, query: _opt_query, assigneeId: _opt_assigneeId, projectId: _opt_projectId, stateId: _opt_stateId, updatedAfter: _opt_updatedAfter });
			const _val_filter = _raw_filter === undefined ? undefined : await linearCliJsonObject(context, _raw_filter, "Linear issue filter");
			return { ..._page, teamId: _opt_teamId, query: _opt_query, assigneeId: _opt_assigneeId, projectId: _opt_projectId, stateId: _opt_stateId, updatedAfter: _opt_updatedAfter, filter: _val_filter } as never;
		},
	}),
	getIssue: linearCommand("getIssue" as never, {
		group: "issue",
		name: "get",
		description: "Get one issue",
		argument: "id",
		table: linearCliTable("issue"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	createIssue: linearCommand("createIssue" as never, {
		group: "issue",
		name: "create",
		description: "Create an issue",
		argument: "title",
		options: [
			{ name: "team", description: "Team ID, key, or name" },
			{ name: "description", description: "Issue description or @file" },
			{ name: "state", description: "Workflow state ID or name" },
			{ name: "assignee", description: "Assignee ID, @me, email, or name" },
			{ name: "project", description: "Project ID, slugId, or name" },
			{ name: "parent", description: "Parent issue ID, identifier, or Linear URL" },
			{ name: "cycle", description: "Cycle ID" },
			{ name: "milestone", description: "Project milestone ID" },
			{ name: "priority", description: "Priority 0..4" },
			{ name: "estimate", description: "Complexity estimate (non-negative integer)" },
			{ name: "due-date", description: "Due date YYYY-MM-DD" },
			{ name: "label", description: "Label ID or name; repeatable or comma-separated", repeatable: true },
		] as readonly ServiceCliOption[],
		table: linearCliTable("issue"),
		async input(context) {
			const _arg_title = context.args[0];
			const _opt_teamId = linearCliTeamWithDefault(context, "team");
			const _raw_description = linearCliReadOptionalString(context.options, "description");
			const _opt_stateId = linearCliReadOptionalString(context.options, "state");
			const _opt_assigneeId = linearCliReadOptionalString(context.options, "assignee");
			const _opt_projectId = linearCliReadOptionalString(context.options, "project");
			const _opt_parentId = linearCliReadOptionalString(context.options, "parent");
			const _opt_cycleId = linearCliReadOptionalString(context.options, "cycle");
			const _opt_projectMilestoneId = linearCliReadOptionalString(context.options, "milestone");
			const _opt_priority = linearCliReadInteger(context.options, "priority", 0, 4);
			const _opt_estimate = linearCliReadInteger(context.options, "estimate", 0, 9007199254740991);
			const _opt_dueDate = linearCliReadOptionalString(context.options, "due-date");
			const _opt_labelIds = linearCliReadStringArray(context.options, "label");
			linearParseInput(LinearIssueMethodInputs.createIssue, { title: _arg_title, teamId: _opt_teamId, stateId: _opt_stateId, assigneeId: _opt_assigneeId, projectId: _opt_projectId, parentId: _opt_parentId, cycleId: _opt_cycleId, projectMilestoneId: _opt_projectMilestoneId, priority: _opt_priority, estimate: _opt_estimate, dueDate: _opt_dueDate, labelIds: _opt_labelIds, description: _raw_description === undefined ? undefined : '' });
			const _val_description = _raw_description === undefined ? undefined : await linearReadText(context, _raw_description, "Linear issue description");
			return { title: _arg_title, teamId: _opt_teamId, stateId: _opt_stateId, assigneeId: _opt_assigneeId, projectId: _opt_projectId, parentId: _opt_parentId, cycleId: _opt_cycleId, projectMilestoneId: _opt_projectMilestoneId, priority: _opt_priority, estimate: _opt_estimate, dueDate: _opt_dueDate, labelIds: _opt_labelIds, description: _val_description } as never;
		},
	}),
	updateIssue: linearCommand("updateIssue" as never, {
		group: "issue",
		name: "update",
		description: "Update an issue",
		argument: "id",
		options: [
			{ name: "description", description: "Issue description or @file" },
			{ name: "state", description: "Workflow state ID or name" },
			{ name: "assignee", description: "Assignee ID, @me, email, or name" },
			{ name: "clear-assignee", description: "Clear assignee", type: 'boolean' },
			{ name: "project", description: "Project ID, slugId, or name" },
			{ name: "clear-project", description: "Clear project", type: 'boolean' },
			{ name: "parent", description: "Parent issue ID, identifier, or Linear URL" },
			{ name: "clear-parent", description: "Clear parent issue", type: 'boolean' },
			{ name: "cycle", description: "Cycle ID" },
			{ name: "clear-cycle", description: "Clear cycle", type: 'boolean' },
			{ name: "milestone", description: "Project milestone ID" },
			{ name: "clear-milestone", description: "Clear project milestone", type: 'boolean' },
			{ name: "priority", description: "Priority 0..4" },
			{ name: "estimate", description: "Complexity estimate (non-negative integer)" },
			{ name: "due-date", description: "Due date YYYY-MM-DD" },
			{ name: "clear-due-date", description: "Clear due date", type: 'boolean' },
			{ name: "label", description: "Label ID or name; repeatable or comma-separated", repeatable: true },
			{ name: "title", description: "Issue title" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("issue"),
		async input(context) {
			linearCliAssertNoClearConflict(context.options, "clear-assignee", "assignee");
			linearCliAssertNoClearConflict(context.options, "clear-project", "project");
			linearCliAssertNoClearConflict(context.options, "clear-parent", "parent");
			linearCliAssertNoClearConflict(context.options, "clear-cycle", "cycle");
			linearCliAssertNoClearConflict(context.options, "clear-milestone", "milestone");
			linearCliAssertNoClearConflict(context.options, "clear-due-date", "due-date");
			const _arg_id = context.args[0];
			const _raw_description = linearCliReadOptionalString(context.options, "description");
			const _opt_stateId = linearCliReadOptionalString(context.options, "state");
			const _opt_assigneeId = context.options["clear-assignee"] ? null : linearCliReadOptionalString(context.options, "assignee");
			const _opt_projectId = context.options["clear-project"] ? null : linearCliReadOptionalString(context.options, "project");
			const _opt_parentId = context.options["clear-parent"] ? null : linearCliReadOptionalString(context.options, "parent");
			const _opt_cycleId = context.options["clear-cycle"] ? null : linearCliReadOptionalString(context.options, "cycle");
			const _opt_projectMilestoneId = context.options["clear-milestone"] ? null : linearCliReadOptionalString(context.options, "milestone");
			const _opt_priority = linearCliReadInteger(context.options, "priority", 0, 4);
			const _opt_estimate = linearCliReadInteger(context.options, "estimate", 0, 9007199254740991);
			const _opt_dueDate = context.options["clear-due-date"] ? null : linearCliReadOptionalString(context.options, "due-date");
			const _opt_labelIds = linearCliReadStringArray(context.options, "label");
			const _opt_title = linearCliReadOptionalString(context.options, "title");
			linearParseInput(LinearIssueMethodInputs.updateIssue, { id: _arg_id, stateId: _opt_stateId, assigneeId: _opt_assigneeId, projectId: _opt_projectId, parentId: _opt_parentId, cycleId: _opt_cycleId, projectMilestoneId: _opt_projectMilestoneId, priority: _opt_priority, estimate: _opt_estimate, dueDate: _opt_dueDate, labelIds: _opt_labelIds, title: _opt_title, description: _raw_description === undefined ? undefined : '' });
			const _val_description = _raw_description === undefined ? undefined : await linearReadText(context, _raw_description, "Linear issue description");
			return { id: _arg_id, stateId: _opt_stateId, assigneeId: _opt_assigneeId, projectId: _opt_projectId, parentId: _opt_parentId, cycleId: _opt_cycleId, projectMilestoneId: _opt_projectMilestoneId, priority: _opt_priority, estimate: _opt_estimate, dueDate: _opt_dueDate, labelIds: _opt_labelIds, title: _opt_title, description: _val_description } as never;
		},
	}),
};

export const linearIssueCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearIssueGeneratedCommands.listIssue!,
	linearIssueGeneratedCommands.getIssue!,
	linearIssueGeneratedCommands.createIssue!,
	linearIssueGeneratedCommands.updateIssue!,
];
