// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearCommentMethodInputs } from '../schema/comment.gen';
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
	LinearCommentMethodInputs,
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

export const linearCommentGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	listComment: linearCommand("listComment" as never, {
		group: "comment",
		name: "list",
		aliases: ["ls"],
		description: "List issue comments",
		argument: "issue",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("comments"),
		input(context) {
			const _page = linearCliPageInput(context.options, false);
			const _arg_issueId = context.args[0];
			return { ..._page, issueId: _arg_issueId } as never;
		},
	}),
	createComment: linearCommand("createComment" as never, {
		group: "comment",
		name: "create",
		description: "Create an issue comment",
		arguments: "<issue> <body>",
		options: [
			{ name: "parent-id", description: "Parent comment ID to reply to" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("comment"),
		async input(context) {
			const _arg_issueId = context.args[0];
			const _raw_arg_body = context.args[1] ?? '';
			const _opt_parentId = linearCliReadOptionalString(context.options, "parent-id");
			linearParseInput(LinearCommentMethodInputs.createComment, { issueId: _arg_issueId, parentId: _opt_parentId, body: 'placeholder' });
			const _val_arg_body = await linearReadText(context, _raw_arg_body, "Linear comment");
			return { issueId: _arg_issueId, parentId: _opt_parentId, body: _val_arg_body } as never;
		},
	}),
};

export const linearCommentCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearCommentGeneratedCommands.listComment!,
	linearCommentGeneratedCommands.createComment!,
];
