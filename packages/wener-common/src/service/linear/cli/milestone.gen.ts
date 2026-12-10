// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearMilestoneMethodInputs } from '../schema/milestone.gen';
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
	LinearMilestoneMethodInputs,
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

export const linearMilestoneGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	listMilestones: linearCommand("listMilestones" as never, {
		group: "milestone",
		name: "list",
		aliases: ["ls"],
		description: "List milestones of a project",
		argument: "project",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("milestones"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _arg_projectId = context.args[0];
			return { ..._page, projectId: _arg_projectId } as never;
		},
	}),
	getMilestone: linearCommand("getMilestone" as never, {
		group: "milestone",
		name: "get",
		aliases: ["view"],
		description: "Get one project milestone",
		argument: "id",
		table: linearCliTable("milestone"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	createMilestone: linearCommand("createMilestone" as never, {
		group: "milestone",
		name: "create",
		description: "Create a project milestone",
		argument: "name",
		options: [
			{ name: "project", description: "Project ID" },
			{ name: "description", description: "Milestone description or @file" },
			{ name: "target-date", description: "Planned target date YYYY-MM-DD" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("milestone"),
		async input(context) {
			const _arg_name = context.args[0];
			const _opt_projectId = linearCliReadRequiredString(context.options, "project");
			const _raw_description = linearCliReadOptionalString(context.options, "description");
			const _opt_targetDate = linearCliReadOptionalString(context.options, "target-date");
			linearParseInput(LinearMilestoneMethodInputs.createMilestone, { name: _arg_name, projectId: _opt_projectId, targetDate: _opt_targetDate, description: _raw_description === undefined ? undefined : '' });
			const _val_description = _raw_description === undefined ? undefined : await linearReadText(context, _raw_description, "Linear milestone description");
			return { name: _arg_name, projectId: _opt_projectId, targetDate: _opt_targetDate, description: _val_description } as never;
		},
	}),
	updateMilestone: linearCommand("updateMilestone" as never, {
		group: "milestone",
		name: "update",
		description: "Update a project milestone",
		argument: "id",
		options: [
			{ name: "name", description: "Milestone name" },
			{ name: "description", description: "Milestone description or @file" },
			{ name: "target-date", description: "Planned target date YYYY-MM-DD" },
			{ name: "clear-target-date", description: "Clear target date", type: 'boolean' },
			{ name: "project", description: "Move milestone to project ID" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("milestone"),
		async input(context) {
			linearCliAssertNoClearConflict(context.options, "clear-target-date", "target-date");
			const _arg_id = context.args[0];
			const _opt_name = linearCliReadOptionalString(context.options, "name");
			const _raw_description = linearCliReadOptionalString(context.options, "description");
			const _opt_targetDate = context.options["clear-target-date"] ? null : linearCliReadOptionalString(context.options, "target-date");
			const _opt_projectId = linearCliReadOptionalString(context.options, "project");
			linearParseInput(LinearMilestoneMethodInputs.updateMilestone, { id: _arg_id, name: _opt_name, targetDate: _opt_targetDate, projectId: _opt_projectId, description: _raw_description === undefined ? undefined : '' });
			const _val_description = _raw_description === undefined ? undefined : await linearReadText(context, _raw_description, "Linear milestone description");
			return { id: _arg_id, name: _opt_name, targetDate: _opt_targetDate, projectId: _opt_projectId, description: _val_description } as never;
		},
	}),
	deleteMilestone: linearCommand("deleteMilestone" as never, {
		group: "milestone",
		name: "delete",
		description: "Delete a project milestone",
		argument: "id",
		table: linearCliTable("deleteResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
};

export const linearMilestoneCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearMilestoneGeneratedCommands.listMilestones!,
	linearMilestoneGeneratedCommands.getMilestone!,
	linearMilestoneGeneratedCommands.createMilestone!,
	linearMilestoneGeneratedCommands.updateMilestone!,
	linearMilestoneGeneratedCommands.deleteMilestone!,
];
