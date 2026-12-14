// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearGovernanceMethodInputs } from '../schema/governance.gen';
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
	LinearGovernanceMethodInputs,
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

export const linearGovernanceGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	createTeam: linearCommand("createTeam" as never, {
		group: "team",
		name: "create",
		description: "Create a team",
		argument: "name",
		examples: [
			{ command: "woctl linear team create \"Platform\" --key PLT --yes --confirm-high-risk", description: "Create a new Linear team." },
		],
		options: [
			{ name: "key", description: "Short team key (e.g. ENG)" },
			{ name: "description", description: "Team description or @file" },
			{ name: "icon", description: "Team icon name" },
			{ name: "color", description: "Team hex color" },
			{ name: "timezone", description: "Team timezone (e.g. UTC)" },
			{ name: "private", description: "Whether the team is private (true or false)" },
			{ name: "copy-from", description: "Copy settings from team ID" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("team"),
		async input(context) {
			const _arg_name = context.args[0];
			const _opt_key = linearCliReadOptionalString(context.options, "key");
			const _raw_description = linearCliReadOptionalString(context.options, "description");
			const _opt_icon = linearCliReadOptionalString(context.options, "icon");
			const _opt_color = linearCliReadOptionalString(context.options, "color");
			const _opt_timezone = linearCliReadOptionalString(context.options, "timezone");
			const _opt_private = linearCliReadOptionalBoolean(context.options, "private");
			const _opt_copySettingsFromTeamId = linearCliReadOptionalString(context.options, "copy-from");
			linearParseInput(LinearGovernanceMethodInputs.createTeam, { name: _arg_name, key: _opt_key, icon: _opt_icon, color: _opt_color, timezone: _opt_timezone, private: _opt_private, copySettingsFromTeamId: _opt_copySettingsFromTeamId, description: _raw_description === undefined ? undefined : '' });
			const _val_description = _raw_description === undefined ? undefined : await linearReadText(context, _raw_description, "Linear team description");
			return { name: _arg_name, key: _opt_key, icon: _opt_icon, color: _opt_color, timezone: _opt_timezone, private: _opt_private, copySettingsFromTeamId: _opt_copySettingsFromTeamId, description: _val_description } as never;
		},
	}),
	updateTeam: linearCommand("updateTeam" as never, {
		group: "team",
		name: "update",
		description: "Update a team",
		argument: "id",
		options: [
			{ name: "name", description: "Team name" },
			{ name: "key", description: "Short team key" },
			{ name: "description", description: "Team description or @file" },
			{ name: "icon", description: "Team icon name" },
			{ name: "clear-icon", description: "Clear team icon", type: 'boolean' },
			{ name: "color", description: "Team hex color" },
			{ name: "clear-color", description: "Clear team color", type: 'boolean' },
			{ name: "timezone", description: "Team timezone" },
			{ name: "clear-timezone", description: "Clear team timezone", type: 'boolean' },
			{ name: "private", description: "Whether the team is private (true or false)" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("team"),
		async input(context) {
			linearCliAssertNoClearConflict(context.options, "clear-icon", "icon");
			linearCliAssertNoClearConflict(context.options, "clear-color", "color");
			linearCliAssertNoClearConflict(context.options, "clear-timezone", "timezone");
			const _arg_id = context.args[0];
			const _opt_name = linearCliReadOptionalString(context.options, "name");
			const _opt_key = linearCliReadOptionalString(context.options, "key");
			const _raw_description = linearCliReadOptionalString(context.options, "description");
			const _opt_icon = context.options["clear-icon"] ? null : linearCliReadOptionalString(context.options, "icon");
			const _opt_color = context.options["clear-color"] ? null : linearCliReadOptionalString(context.options, "color");
			const _opt_timezone = context.options["clear-timezone"] ? null : linearCliReadOptionalString(context.options, "timezone");
			const _opt_private = linearCliReadOptionalBoolean(context.options, "private");
			linearParseInput(LinearGovernanceMethodInputs.updateTeam, { id: _arg_id, name: _opt_name, key: _opt_key, icon: _opt_icon, color: _opt_color, timezone: _opt_timezone, private: _opt_private, description: _raw_description === undefined ? undefined : '' });
			const _val_description = _raw_description === undefined ? undefined : await linearReadText(context, _raw_description, "Linear team description");
			return { id: _arg_id, name: _opt_name, key: _opt_key, icon: _opt_icon, color: _opt_color, timezone: _opt_timezone, private: _opt_private, description: _val_description } as never;
		},
	}),
	deleteTeam: linearCommand("deleteTeam" as never, {
		group: "team",
		name: "delete",
		description: "Delete a team",
		argument: "id",
		table: linearCliTable("deleteResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	createWorkflowState: linearCommand("createWorkflowState" as never, {
		group: "state",
		name: "create",
		description: "Create a workflow state",
		argument: "name",
		examples: [
			{ command: "woctl linear state create \"In Review\" --team TEAM_ID --type started --color \"#f2c94c\" --yes", description: "Create a workflow state for a team." },
		],
		options: [
			{ name: "team", description: "Team ID (defaults to service defaultTeam)" },
			{ name: "type", description: "State category: triage, backlog, unstarted, started, completed, or canceled" },
			{ name: "color", description: "State hex color (e.g. #f2c94c)" },
			{ name: "description", description: "State description" },
			{ name: "position", description: "Numeric sort position" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("state"),
		input(context) {
			const _arg_name = context.args[0];
			const _opt_teamId = linearCliTeamWithDefault(context, "team");
			const _opt_type = linearCliReadRequiredString(context.options, "type");
			const _opt_color = linearCliReadRequiredString(context.options, "color");
			const _opt_description = linearCliReadOptionalString(context.options, "description");
			const _opt_position = linearCliReadNumber(context.options, "position");
			return { name: _arg_name, teamId: _opt_teamId, type: _opt_type, color: _opt_color, description: _opt_description, position: _opt_position } as never;
		},
	}),
	updateWorkflowState: linearCommand("updateWorkflowState" as never, {
		group: "state",
		name: "update",
		description: "Update a workflow state",
		argument: "id",
		options: [
			{ name: "name", description: "Workflow state name" },
			{ name: "color", description: "State hex color" },
			{ name: "description", description: "State description" },
			{ name: "clear-description", description: "Clear state description", type: 'boolean' },
			{ name: "position", description: "Numeric sort position" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("state"),
		input(context) {
			linearCliAssertNoClearConflict(context.options, "clear-description", "description");
			const _arg_id = context.args[0];
			const _opt_name = linearCliReadOptionalString(context.options, "name");
			const _opt_color = linearCliReadOptionalString(context.options, "color");
			const _opt_description = context.options["clear-description"] ? null : linearCliReadOptionalString(context.options, "description");
			const _opt_position = linearCliReadNumber(context.options, "position");
			return { id: _arg_id, name: _opt_name, color: _opt_color, description: _opt_description, position: _opt_position } as never;
		},
	}),
	archiveWorkflowState: linearCommand("archiveWorkflowState" as never, {
		group: "state",
		name: "archive",
		description: "Archive a workflow state",
		argument: "id",
		table: linearCliTable("archiveResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
};

export const linearGovernanceCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearGovernanceGeneratedCommands.createTeam!,
	linearGovernanceGeneratedCommands.updateTeam!,
	linearGovernanceGeneratedCommands.deleteTeam!,
	linearGovernanceGeneratedCommands.createWorkflowState!,
	linearGovernanceGeneratedCommands.updateWorkflowState!,
	linearGovernanceGeneratedCommands.archiveWorkflowState!,
];
