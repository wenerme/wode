// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearProjectMethodInputs } from '../schema/project.gen';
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
	LinearProjectMethodInputs,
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

export const linearProjectGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	createProject: linearCommand("createProject" as never, {
		group: "project",
		name: "create",
		description: "Create a project",
		argument: "name",
		options: [
			{ name: "team", description: "Team ID; repeatable", repeatable: true },
			{ name: "description", description: "Project description or @file" },
			{ name: "content", description: "Project markdown content or @file" },
			{ name: "status", description: "Project status ID" },
			{ name: "lead", description: "Project lead user ID" },
			{ name: "member", description: "Member user ID; repeatable", repeatable: true },
			{ name: "label", description: "Project label ID; repeatable", repeatable: true },
			{ name: "priority", description: "Priority 0..4" },
			{ name: "start-date", description: "Planned start date YYYY-MM-DD" },
			{ name: "target-date", description: "Planned target date YYYY-MM-DD" },
			{ name: "color", description: "HEX color" },
			{ name: "icon", description: "Project icon name" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("project"),
		async input(context) {
			const _arg_name = context.args[0];
			const _opt_teamIds = linearCliReadStringArray(context.options, "team");
			const _raw_description = linearCliReadOptionalString(context.options, "description");
			const _raw_content = linearCliReadOptionalString(context.options, "content");
			const _opt_statusId = linearCliReadOptionalString(context.options, "status");
			const _opt_leadId = linearCliReadOptionalString(context.options, "lead");
			const _opt_memberIds = linearCliReadStringArray(context.options, "member");
			const _opt_labelIds = linearCliReadStringArray(context.options, "label");
			const _opt_priority = linearCliReadInteger(context.options, "priority", 0, 4);
			const _opt_startDate = linearCliReadOptionalString(context.options, "start-date");
			const _opt_targetDate = linearCliReadOptionalString(context.options, "target-date");
			const _opt_color = linearCliReadOptionalString(context.options, "color");
			const _opt_icon = linearCliReadOptionalString(context.options, "icon");
			linearParseInput(LinearProjectMethodInputs.createProject, { name: _arg_name, teamIds: _opt_teamIds, statusId: _opt_statusId, leadId: _opt_leadId, memberIds: _opt_memberIds, labelIds: _opt_labelIds, priority: _opt_priority, startDate: _opt_startDate, targetDate: _opt_targetDate, color: _opt_color, icon: _opt_icon, description: _raw_description === undefined ? undefined : '', content: _raw_content === undefined ? undefined : '' });
			const _val_description = _raw_description === undefined ? undefined : await linearReadText(context, _raw_description, "Linear project description");
			const _val_content = _raw_content === undefined ? undefined : await linearReadText(context, _raw_content, "Linear project content");
			return { name: _arg_name, teamIds: _opt_teamIds, statusId: _opt_statusId, leadId: _opt_leadId, memberIds: _opt_memberIds, labelIds: _opt_labelIds, priority: _opt_priority, startDate: _opt_startDate, targetDate: _opt_targetDate, color: _opt_color, icon: _opt_icon, description: _val_description, content: _val_content } as never;
		},
	}),
	updateProject: linearCommand("updateProject" as never, {
		group: "project",
		name: "update",
		description: "Update a project",
		argument: "id",
		options: [
			{ name: "name", description: "Project name" },
			{ name: "description", description: "Project description or @file" },
			{ name: "content", description: "Project markdown content or @file" },
			{ name: "status", description: "Project status ID" },
			{ name: "team", description: "Team ID; repeatable", repeatable: true },
			{ name: "lead", description: "Project lead user ID" },
			{ name: "clear-lead", description: "Clear project lead", type: 'boolean' },
			{ name: "member", description: "Member user ID; repeatable", repeatable: true },
			{ name: "label", description: "Project label ID; repeatable", repeatable: true },
			{ name: "priority", description: "Priority 0..4" },
			{ name: "start-date", description: "Planned start date YYYY-MM-DD" },
			{ name: "clear-start-date", description: "Clear start date", type: 'boolean' },
			{ name: "target-date", description: "Planned target date YYYY-MM-DD" },
			{ name: "clear-target-date", description: "Clear target date", type: 'boolean' },
			{ name: "color", description: "HEX color" },
			{ name: "icon", description: "Project icon name" },
			{ name: "clear-icon", description: "Clear project icon", type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("project"),
		async input(context) {
			linearCliAssertNoClearConflict(context.options, "clear-lead", "lead");
			linearCliAssertNoClearConflict(context.options, "clear-start-date", "start-date");
			linearCliAssertNoClearConflict(context.options, "clear-target-date", "target-date");
			linearCliAssertNoClearConflict(context.options, "clear-icon", "icon");
			const _arg_id = context.args[0];
			const _opt_name = linearCliReadOptionalString(context.options, "name");
			const _raw_description = linearCliReadOptionalString(context.options, "description");
			const _raw_content = linearCliReadOptionalString(context.options, "content");
			const _opt_statusId = linearCliReadOptionalString(context.options, "status");
			const _opt_teamIds = linearCliReadStringArray(context.options, "team");
			const _opt_leadId = context.options["clear-lead"] ? null : linearCliReadOptionalString(context.options, "lead");
			const _opt_memberIds = linearCliReadStringArray(context.options, "member");
			const _opt_labelIds = linearCliReadStringArray(context.options, "label");
			const _opt_priority = linearCliReadInteger(context.options, "priority", 0, 4);
			const _opt_startDate = context.options["clear-start-date"] ? null : linearCliReadOptionalString(context.options, "start-date");
			const _opt_targetDate = context.options["clear-target-date"] ? null : linearCliReadOptionalString(context.options, "target-date");
			const _opt_color = linearCliReadOptionalString(context.options, "color");
			const _opt_icon = context.options["clear-icon"] ? null : linearCliReadOptionalString(context.options, "icon");
			linearParseInput(LinearProjectMethodInputs.updateProject, { id: _arg_id, name: _opt_name, statusId: _opt_statusId, teamIds: _opt_teamIds, leadId: _opt_leadId, memberIds: _opt_memberIds, labelIds: _opt_labelIds, priority: _opt_priority, startDate: _opt_startDate, targetDate: _opt_targetDate, color: _opt_color, icon: _opt_icon, description: _raw_description === undefined ? undefined : '', content: _raw_content === undefined ? undefined : '' });
			const _val_description = _raw_description === undefined ? undefined : await linearReadText(context, _raw_description, "Linear project description");
			const _val_content = _raw_content === undefined ? undefined : await linearReadText(context, _raw_content, "Linear project content");
			return { id: _arg_id, name: _opt_name, statusId: _opt_statusId, teamIds: _opt_teamIds, leadId: _opt_leadId, memberIds: _opt_memberIds, labelIds: _opt_labelIds, priority: _opt_priority, startDate: _opt_startDate, targetDate: _opt_targetDate, color: _opt_color, icon: _opt_icon, description: _val_description, content: _val_content } as never;
		},
	}),
	archiveProject: linearCommand("archiveProject" as never, {
		group: "project",
		name: "archive",
		description: "Archive a project",
		argument: "id",
		options: [
			{ name: "trash", description: "Move project to trash", type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("entityArchiveResult"),
		input(context) {
			const _arg_id = context.args[0];
			const _opt_trash = context.options["trash"] === true;
			return { id: _arg_id, trash: _opt_trash } as never;
		},
	}),
	unarchiveProject: linearCommand("unarchiveProject" as never, {
		group: "project",
		name: "unarchive",
		description: "Unarchive a project",
		argument: "id",
		table: linearCliTable("entityArchiveResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	deleteProject: linearCommand("deleteProject" as never, {
		group: "project",
		name: "delete",
		description: "Delete a project",
		argument: "id",
		table: linearCliTable("entityArchiveResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	searchProjects: linearCommand("searchProjects" as never, {
		group: "project",
		name: "search",
		description: "Search projects by text",
		argument: "query",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "team", description: "Team ID to boost results" },
			{ name: "include-comments", description: "Search inside project comments", type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("projects"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _arg_term = context.args[0];
			const _opt_teamId = linearCliReadOptionalString(context.options, "team");
			const _opt_includeComments = context.options["include-comments"] === true;
			return { ..._page, term: _arg_term, teamId: _opt_teamId, includeComments: _opt_includeComments } as never;
		},
	}),
	listProjectStatuses: linearCommand("listProjectStatuses" as never, {
		group: "project status",
		name: "list",
		aliases: ["ls"],
		description: "List project statuses",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("projectStatuses"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			return { ..._page } as never;
		},
	}),
	listProjectLabels: linearCommand("listProjectLabels" as never, {
		group: "project label",
		name: "list",
		aliases: ["ls"],
		description: "List project labels",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "query", description: "Filter by label name" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("projectLabels"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _opt_query = linearCliReadOptionalString(context.options, "query");
			return { ..._page, query: _opt_query } as never;
		},
	}),
};

export const linearProjectCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearProjectGeneratedCommands.createProject!,
	linearProjectGeneratedCommands.updateProject!,
	linearProjectGeneratedCommands.archiveProject!,
	linearProjectGeneratedCommands.unarchiveProject!,
	linearProjectGeneratedCommands.deleteProject!,
	linearProjectGeneratedCommands.searchProjects!,
	linearProjectGeneratedCommands.listProjectStatuses!,
	linearProjectGeneratedCommands.listProjectLabels!,
];
