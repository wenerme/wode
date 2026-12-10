// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearRelationMethodInputs } from '../schema/relation.gen';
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
	LinearRelationMethodInputs,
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

export const linearRelationGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	createIssueRelation: linearCommand("createIssueRelation" as never, {
		group: "issue relation",
		name: "add",
		description: "Add a relation between two issues (blocks|duplicate|related|similar)",
		arguments: "<issue> <type> <related-issue>",
		table: linearCliTable("relation"),
		input(context) {
			const _arg_issueId = context.args[0];
			const _arg_type = context.args[1];
			const _arg_relatedIssueId = context.args[2];
			return { issueId: _arg_issueId, type: _arg_type, relatedIssueId: _arg_relatedIssueId } as never;
		},
	}),
	deleteIssueRelation: linearCommand("deleteIssueRelation" as never, {
		group: "issue relation",
		name: "delete",
		description: "Delete an issue relation",
		argument: "relation-id",
		table: linearCliTable("deleteResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
};

export const linearRelationCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearRelationGeneratedCommands.createIssueRelation!,
	linearRelationGeneratedCommands.deleteIssueRelation!,
];
