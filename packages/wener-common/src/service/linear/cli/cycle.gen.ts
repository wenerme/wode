// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearCycleMethodInputs } from '../schema/cycle.gen';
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
	LinearCycleMethodInputs,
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

export const linearCycleGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	listCycles: linearCommand("listCycles" as never, {
		group: "cycle",
		name: "list",
		aliases: ["ls"],
		description: "List cycles",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "team", description: "Filter by team ID" },
			{ name: "team-key", description: "Filter by team key (e.g. ENG)" },
			{ name: "state", description: "Filter by cycle state: active, next, previous, future, or past" },
			{ name: "filter", description: "Linear CycleFilter JSON or @file" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("cycles"),
		async input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _opt_teamId = linearCliReadOptionalString(context.options, "team");
			const _opt_teamKey = linearCliReadOptionalString(context.options, "team-key");
			const _opt_state = linearCliReadOptionalString(context.options, "state");
			const _raw_filter = linearCliReadOptionalString(context.options, "filter");
			linearParseInput(LinearCycleMethodInputs.listCycles, { ..._page, teamId: _opt_teamId, teamKey: _opt_teamKey, state: _opt_state });
			const _val_filter = _raw_filter === undefined ? undefined : await linearCliJsonObject(context, _raw_filter, "Linear cycle filter");
			return { ..._page, teamId: _opt_teamId, teamKey: _opt_teamKey, state: _opt_state, filter: _val_filter } as never;
		},
	}),
	getCycle: linearCommand("getCycle" as never, {
		group: "cycle",
		name: "get",
		aliases: ["view"],
		description: "Get one cycle",
		argument: "id",
		table: linearCliTable("cycle"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	createCycle: linearCommand("createCycle" as never, {
		group: "cycle",
		name: "create",
		description: "Create a team cycle",
		options: [
			{ name: "team", description: "Team ID" },
			{ name: "starts-at", description: "Cycle start ISO datetime" },
			{ name: "ends-at", description: "Cycle end ISO datetime" },
			{ name: "name", description: "Custom cycle name" },
			{ name: "description", description: "Cycle description or @file" },
			{ name: "completed-at", description: "Optional completion ISO datetime" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("cycle"),
		async input(context) {
			const _opt_teamId = linearCliTeamWithDefault(context, "team");
			const _opt_startsAt = linearCliReadRequiredString(context.options, "starts-at");
			const _opt_endsAt = linearCliReadRequiredString(context.options, "ends-at");
			const _opt_name = linearCliReadOptionalString(context.options, "name");
			const _raw_description = linearCliReadOptionalString(context.options, "description");
			const _opt_completedAt = linearCliReadOptionalString(context.options, "completed-at");
			linearParseInput(LinearCycleMethodInputs.createCycle, { teamId: _opt_teamId, startsAt: _opt_startsAt, endsAt: _opt_endsAt, name: _opt_name, completedAt: _opt_completedAt, description: _raw_description === undefined ? undefined : '' });
			const _val_description = _raw_description === undefined ? undefined : await linearReadText(context, _raw_description, "Linear cycle description");
			return { teamId: _opt_teamId, startsAt: _opt_startsAt, endsAt: _opt_endsAt, name: _opt_name, completedAt: _opt_completedAt, description: _val_description } as never;
		},
	}),
	updateCycle: linearCommand("updateCycle" as never, {
		group: "cycle",
		name: "update",
		description: "Update a cycle",
		argument: "id",
		options: [
			{ name: "name", description: "Custom cycle name" },
			{ name: "clear-name", description: "Clear custom cycle name", type: 'boolean' },
			{ name: "description", description: "Cycle description or @file" },
			{ name: "starts-at", description: "Cycle start ISO datetime" },
			{ name: "ends-at", description: "Cycle end ISO datetime" },
			{ name: "completed-at", description: "Completion ISO datetime" },
			{ name: "clear-completed-at", description: "Clear completion timestamp", type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("cycle"),
		async input(context) {
			linearCliAssertNoClearConflict(context.options, "clear-name", "name");
			linearCliAssertNoClearConflict(context.options, "clear-completed-at", "completed-at");
			const _arg_id = context.args[0];
			const _opt_name = context.options["clear-name"] ? null : linearCliReadOptionalString(context.options, "name");
			const _raw_description = linearCliReadOptionalString(context.options, "description");
			const _opt_startsAt = linearCliReadOptionalString(context.options, "starts-at");
			const _opt_endsAt = linearCliReadOptionalString(context.options, "ends-at");
			const _opt_completedAt = context.options["clear-completed-at"] ? null : linearCliReadOptionalString(context.options, "completed-at");
			linearParseInput(LinearCycleMethodInputs.updateCycle, { id: _arg_id, name: _opt_name, startsAt: _opt_startsAt, endsAt: _opt_endsAt, completedAt: _opt_completedAt, description: _raw_description === undefined ? undefined : '' });
			const _val_description = _raw_description === undefined ? undefined : await linearReadText(context, _raw_description, "Linear cycle description");
			return { id: _arg_id, name: _opt_name, startsAt: _opt_startsAt, endsAt: _opt_endsAt, completedAt: _opt_completedAt, description: _val_description } as never;
		},
	}),
	archiveCycle: linearCommand("archiveCycle" as never, {
		group: "cycle",
		name: "archive",
		description: "Archive a cycle",
		argument: "id",
		table: linearCliTable("entityArchiveResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
};

export const linearCycleCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearCycleGeneratedCommands.listCycles!,
	linearCycleGeneratedCommands.getCycle!,
	linearCycleGeneratedCommands.createCycle!,
	linearCycleGeneratedCommands.updateCycle!,
	linearCycleGeneratedCommands.archiveCycle!,
];
