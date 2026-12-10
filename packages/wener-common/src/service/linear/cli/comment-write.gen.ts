// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearCommentWriteMethodInputs } from '../schema/comment-write.gen';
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
	LinearCommentWriteMethodInputs,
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

export const linearCommentWriteGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	updateComment: linearCommand("updateComment" as never, {
		group: "comment",
		name: "update",
		description: "Update a comment body",
		arguments: "<id> <body>",
		table: linearCliTable("comment"),
		async input(context) {
			const _arg_id = context.args[0];
			const _raw_arg_body = context.args[1] ?? '';
			linearParseInput(LinearCommentWriteMethodInputs.updateComment, { id: _arg_id, body: 'placeholder' });
			const _val_arg_body = await linearReadText(context, _raw_arg_body, "Linear comment");
			return { id: _arg_id, body: _val_arg_body } as never;
		},
	}),
	resolveComment: linearCommand("resolveComment" as never, {
		group: "comment",
		name: "resolve",
		description: "Resolve a comment thread",
		argument: "id",
		options: [
			{ name: "resolving-comment-id", description: "Child comment ID that resolves the thread" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("comment"),
		input(context) {
			const _arg_id = context.args[0];
			const _opt_resolvingCommentId = linearCliReadOptionalString(context.options, "resolving-comment-id");
			return { id: _arg_id, resolvingCommentId: _opt_resolvingCommentId } as never;
		},
	}),
	unresolveComment: linearCommand("unresolveComment" as never, {
		group: "comment",
		name: "unresolve",
		description: "Unresolve a comment thread",
		argument: "id",
		table: linearCliTable("comment"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	deleteComment: linearCommand("deleteComment" as never, {
		group: "comment",
		name: "delete",
		description: "Delete a comment",
		argument: "id",
		table: linearCliTable("deleteResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
};

export const linearCommentWriteCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearCommentWriteGeneratedCommands.updateComment!,
	linearCommentWriteGeneratedCommands.resolveComment!,
	linearCommentWriteGeneratedCommands.unresolveComment!,
	linearCommentWriteGeneratedCommands.deleteComment!,
];
