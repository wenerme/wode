// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearProjectUpdateMethodInputs } from '../schema/project-update.gen';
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
	LinearProjectUpdateMethodInputs,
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

export const linearProjectUpdateGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	listProjectUpdates: linearCommand("listProjectUpdates" as never, {
		group: "project-update",
		name: "list",
		aliases: ["ls"],
		description: "List project updates",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "project", description: "Filter by project ID" },
			{ name: "filter", description: "Linear ProjectUpdateFilter JSON or @file" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("projectUpdates"),
		async input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _opt_projectId = linearCliReadOptionalString(context.options, "project");
			const _raw_filter = linearCliReadOptionalString(context.options, "filter");
			linearParseInput(LinearProjectUpdateMethodInputs.listProjectUpdates, { ..._page, projectId: _opt_projectId });
			const _val_filter = _raw_filter === undefined ? undefined : await linearCliJsonObject(context, _raw_filter, "Linear project update filter");
			return { ..._page, projectId: _opt_projectId, filter: _val_filter } as never;
		},
	}),
	getProjectUpdate: linearCommand("getProjectUpdate" as never, {
		group: "project-update",
		name: "get",
		aliases: ["view"],
		description: "Get one project update",
		argument: "id",
		table: linearCliTable("projectUpdate"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	createProjectUpdate: linearCommand("createProjectUpdate" as never, {
		group: "project-update",
		name: "create",
		description: "Create a project update",
		argument: "project",
		options: [
			{ name: "body", description: "Project update markdown body or @file" },
			{ name: "health", description: "Project health: onTrack, atRisk, or offTrack" },
			{ name: "hide-diff", description: "Hide diff from previous update", type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("projectUpdate"),
		async input(context) {
			const _arg_projectId = context.args[0];
			const _raw_body = linearCliReadOptionalString(context.options, "body");
			const _opt_health = linearCliReadOptionalString(context.options, "health");
			const _opt_isDiffHidden = context.options["hide-diff"] === true;
			linearParseInput(LinearProjectUpdateMethodInputs.createProjectUpdate, { projectId: _arg_projectId, health: _opt_health, isDiffHidden: _opt_isDiffHidden, body: _raw_body === undefined ? undefined : '' });
			const _val_body = _raw_body === undefined ? undefined : await linearReadText(context, _raw_body, "Linear project update body");
			return { projectId: _arg_projectId, health: _opt_health, isDiffHidden: _opt_isDiffHidden, body: _val_body } as never;
		},
	}),
	updateProjectUpdate: linearCommand("updateProjectUpdate" as never, {
		group: "project-update",
		name: "update",
		description: "Update a project update",
		argument: "id",
		options: [
			{ name: "body", description: "Project update markdown body or @file" },
			{ name: "health", description: "Project health: onTrack, atRisk, or offTrack" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("projectUpdate"),
		async input(context) {
			const _arg_id = context.args[0];
			const _raw_body = linearCliReadOptionalString(context.options, "body");
			const _opt_health = linearCliReadOptionalString(context.options, "health");
			linearParseInput(LinearProjectUpdateMethodInputs.updateProjectUpdate, { id: _arg_id, health: _opt_health, body: _raw_body === undefined ? undefined : '' });
			const _val_body = _raw_body === undefined ? undefined : await linearReadText(context, _raw_body, "Linear project update body");
			return { id: _arg_id, health: _opt_health, body: _val_body } as never;
		},
	}),
	archiveProjectUpdate: linearCommand("archiveProjectUpdate" as never, {
		group: "project-update",
		name: "archive",
		description: "Archive a project update",
		argument: "id",
		table: linearCliTable("entityArchiveResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
};

export const linearProjectUpdateCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearProjectUpdateGeneratedCommands.listProjectUpdates!,
	linearProjectUpdateGeneratedCommands.getProjectUpdate!,
	linearProjectUpdateGeneratedCommands.createProjectUpdate!,
	linearProjectUpdateGeneratedCommands.updateProjectUpdate!,
	linearProjectUpdateGeneratedCommands.archiveProjectUpdate!,
];
