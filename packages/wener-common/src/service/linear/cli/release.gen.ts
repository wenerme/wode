// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearReleaseMethodInputs } from '../schema/release.gen';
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
	LinearReleaseMethodInputs,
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

export const linearReleaseGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	listReleases: linearCommand("listReleases" as never, {
		group: "release",
		name: "list",
		aliases: ["ls"],
		description: "List releases",
		examples: [
			{ command: "woctl linear release list --limit 20", description: "List recent releases." },
		],
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("releases"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			return { ..._page } as never;
		},
	}),
	getRelease: linearCommand("getRelease" as never, {
		group: "release",
		name: "get",
		aliases: ["view"],
		description: "Get one release",
		argument: "id",
		table: linearCliTable("release"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	createRelease: linearCommand("createRelease" as never, {
		group: "release",
		name: "create",
		description: "Create a release",
		argument: "name",
		examples: [
			{ command: "woctl linear release create \"v1.2.0\" --pipeline PIPELINE_ID --version 1.2.0 --yes", description: "Create a release in a pipeline." },
		],
		options: [
			{ name: "pipeline", description: "Release pipeline ID" },
			{ name: "stage", description: "Release stage ID" },
			{ name: "version", description: "Release version label" },
			{ name: "commit-sha", description: "Git commit SHA" },
			{ name: "issue", description: "Issue identifier to include; repeatable", repeatable: true },
		] as readonly ServiceCliOption[],
		table: linearCliTable("release"),
		input(context) {
			const _arg_name = context.args[0];
			const _opt_pipelineId = linearCliReadRequiredString(context.options, "pipeline");
			const _opt_stageId = linearCliReadOptionalString(context.options, "stage");
			const _opt_version = linearCliReadOptionalString(context.options, "version");
			const _opt_commitSha = linearCliReadOptionalString(context.options, "commit-sha");
			const _opt_issueIdentifiers = linearCliReadStringArray(context.options, "issue");
			return { name: _arg_name, pipelineId: _opt_pipelineId, stageId: _opt_stageId, version: _opt_version, commitSha: _opt_commitSha, issueIdentifiers: _opt_issueIdentifiers } as never;
		},
	}),
	updateRelease: linearCommand("updateRelease" as never, {
		group: "release",
		name: "update",
		description: "Update a release",
		argument: "id",
		options: [
			{ name: "name", description: "Release name" },
			{ name: "pipeline", description: "Release pipeline ID" },
			{ name: "stage", description: "Release stage ID" },
			{ name: "version", description: "Release version label" },
			{ name: "clear-version", description: "Clear release version", type: 'boolean' },
			{ name: "commit-sha", description: "Git commit SHA" },
			{ name: "clear-commit-sha", description: "Clear commit SHA", type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("release"),
		input(context) {
			linearCliAssertNoClearConflict(context.options, "clear-version", "version");
			linearCliAssertNoClearConflict(context.options, "clear-commit-sha", "commit-sha");
			const _arg_id = context.args[0];
			const _opt_name = linearCliReadOptionalString(context.options, "name");
			const _opt_pipelineId = linearCliReadOptionalString(context.options, "pipeline");
			const _opt_stageId = linearCliReadOptionalString(context.options, "stage");
			const _opt_version = context.options["clear-version"] ? null : linearCliReadOptionalString(context.options, "version");
			const _opt_commitSha = context.options["clear-commit-sha"] ? null : linearCliReadOptionalString(context.options, "commit-sha");
			return { id: _arg_id, name: _opt_name, pipelineId: _opt_pipelineId, stageId: _opt_stageId, version: _opt_version, commitSha: _opt_commitSha } as never;
		},
	}),
	archiveRelease: linearCommand("archiveRelease" as never, {
		group: "release",
		name: "archive",
		description: "Archive a release",
		argument: "id",
		table: linearCliTable("archiveResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	listReleasePipelines: linearCommand("listReleasePipelines" as never, {
		group: "release-pipeline",
		name: "list",
		aliases: ["ls"],
		description: "List release pipelines",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("releasePipelines"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			return { ..._page } as never;
		},
	}),
	getReleasePipeline: linearCommand("getReleasePipeline" as never, {
		group: "release-pipeline",
		name: "get",
		aliases: ["view"],
		description: "Get one release pipeline",
		argument: "id",
		table: linearCliTable("releasePipeline"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
};

export const linearReleaseCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearReleaseGeneratedCommands.listReleases!,
	linearReleaseGeneratedCommands.getRelease!,
	linearReleaseGeneratedCommands.createRelease!,
	linearReleaseGeneratedCommands.updateRelease!,
	linearReleaseGeneratedCommands.archiveRelease!,
	linearReleaseGeneratedCommands.listReleasePipelines!,
	linearReleaseGeneratedCommands.getReleasePipeline!,
];
