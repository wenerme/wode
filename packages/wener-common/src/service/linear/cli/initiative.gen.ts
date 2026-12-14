// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearInitiativeMethodInputs } from '../schema/initiative.gen';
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
	LinearInitiativeMethodInputs,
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

export const linearInitiativeGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	listInitiatives: linearCommand("listInitiatives" as never, {
		group: "initiative",
		name: "list",
		aliases: ["ls"],
		description: "List initiatives",
		examples: [
			{ command: "woctl linear initiative list --status Active", description: "List active initiatives." },
		],
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "status", description: "Status filter: Planned, Active, or Completed" },
			{ name: "owner", description: "Owner user ID" },
			{ name: "query", description: "Filter by initiative name" },
			{ name: "filter", description: "Linear InitiativeFilter JSON or @file" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("initiatives"),
		async input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _opt_status = linearCliReadOptionalString(context.options, "status");
			const _opt_ownerId = linearCliReadOptionalString(context.options, "owner");
			const _opt_query = linearCliReadOptionalString(context.options, "query");
			const _raw_filter = linearCliReadOptionalString(context.options, "filter");
			linearParseInput(LinearInitiativeMethodInputs.listInitiatives, { ..._page, status: _opt_status, ownerId: _opt_ownerId, query: _opt_query });
			const _val_filter = _raw_filter === undefined ? undefined : await linearCliJsonObject(context, _raw_filter, "Linear initiative filter");
			return { ..._page, status: _opt_status, ownerId: _opt_ownerId, query: _opt_query, filter: _val_filter } as never;
		},
	}),
	getInitiative: linearCommand("getInitiative" as never, {
		group: "initiative",
		name: "get",
		aliases: ["view"],
		description: "Get one initiative",
		argument: "id",
		table: linearCliTable("initiative"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	createInitiative: linearCommand("createInitiative" as never, {
		group: "initiative",
		name: "create",
		description: "Create an initiative",
		argument: "name",
		options: [
			{ name: "description", description: "Short description or @file" },
			{ name: "content", description: "Markdown content or @file" },
			{ name: "owner", description: "Owner user ID" },
			{ name: "status", description: "Status: Planned, Active, or Completed" },
			{ name: "target-date", description: "Target date YYYY-MM-DD" },
			{ name: "color", description: "Hex color" },
			{ name: "icon", description: "Icon name" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("initiative"),
		async input(context) {
			const _arg_name = context.args[0];
			const _raw_description = linearCliReadOptionalString(context.options, "description");
			const _raw_content = linearCliReadOptionalString(context.options, "content");
			const _opt_ownerId = linearCliReadOptionalString(context.options, "owner");
			const _opt_status = linearCliReadOptionalString(context.options, "status");
			const _opt_targetDate = linearCliReadOptionalString(context.options, "target-date");
			const _opt_color = linearCliReadOptionalString(context.options, "color");
			const _opt_icon = linearCliReadOptionalString(context.options, "icon");
			linearParseInput(LinearInitiativeMethodInputs.createInitiative, { name: _arg_name, ownerId: _opt_ownerId, status: _opt_status, targetDate: _opt_targetDate, color: _opt_color, icon: _opt_icon, description: _raw_description === undefined ? undefined : '', content: _raw_content === undefined ? undefined : '' });
			const _val_description = _raw_description === undefined ? undefined : await linearReadText(context, _raw_description, "Linear initiative description");
			const _val_content = _raw_content === undefined ? undefined : await linearReadText(context, _raw_content, "Linear initiative content");
			return { name: _arg_name, ownerId: _opt_ownerId, status: _opt_status, targetDate: _opt_targetDate, color: _opt_color, icon: _opt_icon, description: _val_description, content: _val_content } as never;
		},
	}),
	updateInitiative: linearCommand("updateInitiative" as never, {
		group: "initiative",
		name: "update",
		description: "Update an initiative",
		argument: "id",
		options: [
			{ name: "name", description: "Initiative name" },
			{ name: "description", description: "Short description or @file" },
			{ name: "content", description: "Markdown content or @file" },
			{ name: "owner", description: "Owner user ID" },
			{ name: "clear-owner", description: "Clear owner", type: 'boolean' },
			{ name: "status", description: "Status: Planned, Active, or Completed" },
			{ name: "target-date", description: "Target date YYYY-MM-DD" },
			{ name: "clear-target-date", description: "Clear target date", type: 'boolean' },
			{ name: "color", description: "Hex color" },
			{ name: "icon", description: "Icon name" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("initiative"),
		async input(context) {
			linearCliAssertNoClearConflict(context.options, "clear-owner", "owner");
			linearCliAssertNoClearConflict(context.options, "clear-target-date", "target-date");
			const _arg_id = context.args[0];
			const _opt_name = linearCliReadOptionalString(context.options, "name");
			const _raw_description = linearCliReadOptionalString(context.options, "description");
			const _raw_content = linearCliReadOptionalString(context.options, "content");
			const _opt_ownerId = context.options["clear-owner"] ? null : linearCliReadOptionalString(context.options, "owner");
			const _opt_status = linearCliReadOptionalString(context.options, "status");
			const _opt_targetDate = context.options["clear-target-date"] ? null : linearCliReadOptionalString(context.options, "target-date");
			const _opt_color = linearCliReadOptionalString(context.options, "color");
			const _opt_icon = linearCliReadOptionalString(context.options, "icon");
			linearParseInput(LinearInitiativeMethodInputs.updateInitiative, { id: _arg_id, name: _opt_name, ownerId: _opt_ownerId, status: _opt_status, targetDate: _opt_targetDate, color: _opt_color, icon: _opt_icon, description: _raw_description === undefined ? undefined : '', content: _raw_content === undefined ? undefined : '' });
			const _val_description = _raw_description === undefined ? undefined : await linearReadText(context, _raw_description, "Linear initiative description");
			const _val_content = _raw_content === undefined ? undefined : await linearReadText(context, _raw_content, "Linear initiative content");
			return { id: _arg_id, name: _opt_name, ownerId: _opt_ownerId, status: _opt_status, targetDate: _opt_targetDate, color: _opt_color, icon: _opt_icon, description: _val_description, content: _val_content } as never;
		},
	}),
	archiveInitiative: linearCommand("archiveInitiative" as never, {
		group: "initiative",
		name: "archive",
		description: "Archive an initiative",
		argument: "id",
		table: linearCliTable("archiveResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	unarchiveInitiative: linearCommand("unarchiveInitiative" as never, {
		group: "initiative",
		name: "unarchive",
		description: "Unarchive an initiative",
		argument: "id",
		table: linearCliTable("archiveResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	deleteInitiative: linearCommand("deleteInitiative" as never, {
		group: "initiative",
		name: "delete",
		description: "Delete an initiative",
		argument: "id",
		table: linearCliTable("deleteResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	addInitiativeProject: linearCommand("addInitiativeProject" as never, {
		group: "initiative",
		name: "add-project",
		description: "Link a project to an initiative",
		arguments: "<initiative> <project>",
		table: linearCliTable("initiativeProject"),
		input(context) {
			const _arg_initiativeId = context.args[0];
			const _arg_projectId = context.args[1];
			return { initiativeId: _arg_initiativeId, projectId: _arg_projectId } as never;
		},
	}),
	removeInitiativeProject: linearCommand("removeInitiativeProject" as never, {
		group: "initiative",
		name: "remove-project",
		description: "Remove an initiative-to-project link by link ID",
		argument: "id",
		table: linearCliTable("deleteResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	listInitiativeUpdates: linearCommand("listInitiativeUpdates" as never, {
		group: "initiative-update",
		name: "list",
		aliases: ["ls"],
		description: "List status updates for an initiative",
		argument: "initiative",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("initiativeUpdates"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _arg_initiativeId = context.args[0];
			return { ..._page, initiativeId: _arg_initiativeId } as never;
		},
	}),
	createInitiativeUpdate: linearCommand("createInitiativeUpdate" as never, {
		group: "initiative-update",
		name: "create",
		description: "Create an initiative status update",
		argument: "initiative",
		options: [
			{ name: "body", description: "Update markdown body or @file" },
			{ name: "health", description: "Health: onTrack, atRisk, or offTrack" },
			{ name: "hide-diff", description: "Hide automatic diff summary", type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("initiativeUpdate"),
		async input(context) {
			const _arg_initiativeId = context.args[0];
			const _raw_body = linearCliReadOptionalString(context.options, "body");
			const _opt_health = linearCliReadOptionalString(context.options, "health");
			const _opt_isDiffHidden = context.options["hide-diff"] === true;
			linearParseInput(LinearInitiativeMethodInputs.createInitiativeUpdate, { initiativeId: _arg_initiativeId, health: _opt_health, isDiffHidden: _opt_isDiffHidden, body: _raw_body === undefined ? undefined : '' });
			const _val_body = _raw_body === undefined ? undefined : await linearReadText(context, _raw_body, "Linear initiative update body");
			return { initiativeId: _arg_initiativeId, health: _opt_health, isDiffHidden: _opt_isDiffHidden, body: _val_body } as never;
		},
	}),
};

export const linearInitiativeCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearInitiativeGeneratedCommands.listInitiatives!,
	linearInitiativeGeneratedCommands.getInitiative!,
	linearInitiativeGeneratedCommands.createInitiative!,
	linearInitiativeGeneratedCommands.updateInitiative!,
	linearInitiativeGeneratedCommands.archiveInitiative!,
	linearInitiativeGeneratedCommands.unarchiveInitiative!,
	linearInitiativeGeneratedCommands.deleteInitiative!,
	linearInitiativeGeneratedCommands.addInitiativeProject!,
	linearInitiativeGeneratedCommands.removeInitiativeProject!,
	linearInitiativeGeneratedCommands.listInitiativeUpdates!,
	linearInitiativeGeneratedCommands.createInitiativeUpdate!,
];
