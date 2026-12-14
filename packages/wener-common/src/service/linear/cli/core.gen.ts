// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearCoreMethodInputs } from '../schema/core.gen';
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
	LinearCoreMethodInputs,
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

export const linearCoreGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	whoami: linearCommand("whoami" as never, {
		name: "whoami",
		aliases: ["status"],
		description: "Show the authenticated Linear viewer",
		examples: [
			{ command: "woctl linear whoami", description: "Show the authenticated viewer." },
		],
		table: linearCliTable("viewer"),
		input(context) {
			return {  } as never;
		},
	}),
	listTeam: linearCommand("listTeam" as never, {
		group: "team",
		name: "list",
		aliases: ["ls"],
		description: "List teams",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("teams"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			return { ..._page } as never;
		},
	}),
	listIssueState: linearCommand("listIssueState" as never, {
		group: "state",
		name: "list",
		aliases: ["ls"],
		description: "List workflow states",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: "team", description: "Team ID" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("states"),
		input(context) {
			const _page = linearCliPageInput(context.options, false);
			const _opt_teamId = linearCliTeamWithDefault(context, "team");
			return { ..._page, teamId: _opt_teamId } as never;
		},
	}),
	listUser: linearCommand("listUser" as never, {
		group: "user",
		name: "list",
		aliases: ["ls"],
		description: "List users",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "query", description: "Filter by name or text" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("users"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _opt_query = linearCliReadOptionalString(context.options, "query");
			return { ..._page, query: _opt_query } as never;
		},
	}),
	listProject: linearCommand("listProject" as never, {
		group: "project",
		name: "list",
		aliases: ["ls"],
		description: "List projects",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "team", description: "Team ID" },
			{ name: "query", description: "Filter by name or text" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("projects"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _opt_teamId = linearCliReadOptionalString(context.options, "team");
			const _opt_query = linearCliReadOptionalString(context.options, "query");
			return { ..._page, teamId: _opt_teamId, query: _opt_query } as never;
		},
	}),
};

export const linearCoreCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearCoreGeneratedCommands.whoami!,
	linearCoreGeneratedCommands.listTeam!,
	linearCoreGeneratedCommands.listIssueState!,
	linearCoreGeneratedCommands.listUser!,
	linearCoreGeneratedCommands.listProject!,
];
