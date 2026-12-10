// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearIssueWriteMethodInputs } from '../schema/issue-write.gen';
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
	LinearIssueWriteMethodInputs,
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

export const linearIssueWriteGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	archiveIssue: linearCommand("archiveIssue" as never, {
		group: "issue",
		name: "archive",
		description: "Archive an issue",
		argument: "id",
		options: [
			{ name: "trash", description: "Move the issue to trash instead of archiving", type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("archiveResult"),
		input(context) {
			const _arg_id = context.args[0];
			const _opt_trash = context.options["trash"] === true;
			return { id: _arg_id, trash: _opt_trash } as never;
		},
	}),
	unarchiveIssue: linearCommand("unarchiveIssue" as never, {
		group: "issue",
		name: "unarchive",
		description: "Unarchive an issue",
		argument: "id",
		table: linearCliTable("archiveResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	deleteIssue: linearCommand("deleteIssue" as never, {
		group: "issue",
		name: "delete",
		description: "Delete an issue",
		argument: "id",
		options: [
			{ name: "permanently-delete", description: "Permanently delete the issue (admin only, skips 30-day grace period)", type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("archiveResult"),
		input(context) {
			const _arg_id = context.args[0];
			const _opt_permanentlyDelete = context.options["permanently-delete"] === true;
			return { id: _arg_id, permanentlyDelete: _opt_permanentlyDelete } as never;
		},
	}),
	addIssueLabel: linearCommand("addIssueLabel" as never, {
		group: "issue",
		name: "add-label",
		description: "Add a label to an issue",
		arguments: "<issue> <label>",
		table: linearCliTable("issue"),
		input(context) {
			const _arg_id = context.args[0];
			const _arg_labelId = context.args[1];
			return { id: _arg_id, labelId: _arg_labelId } as never;
		},
	}),
	removeIssueLabel: linearCommand("removeIssueLabel" as never, {
		group: "issue",
		name: "remove-label",
		description: "Remove a label from an issue",
		arguments: "<issue> <label>",
		table: linearCliTable("issue"),
		input(context) {
			const _arg_id = context.args[0];
			const _arg_labelId = context.args[1];
			return { id: _arg_id, labelId: _arg_labelId } as never;
		},
	}),
};

export const linearIssueWriteCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearIssueWriteGeneratedCommands.archiveIssue!,
	linearIssueWriteGeneratedCommands.unarchiveIssue!,
	linearIssueWriteGeneratedCommands.deleteIssue!,
	linearIssueWriteGeneratedCommands.addIssueLabel!,
	linearIssueWriteGeneratedCommands.removeIssueLabel!,
];
