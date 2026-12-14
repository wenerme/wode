// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearCommentWriteMethodInputs, LinearCommentWriteMethodOutputs } from '../schema/comment-write.gen';
import { linear, linearWrite, linearHighRisk } from './meta';

/** Linear comment mutations: update, resolve, unresolve, and delete. */
export const LinearCommentWriteContract = {
	updateComment: linear
		.input(LinearCommentWriteMethodInputs.updateComment)
		.output(LinearCommentWriteMethodOutputs.updateComment)
		.meta(linearWrite("Update an existing comment body; requires a writable service.", { destructiveHint: true })),
	resolveComment: linear
		.input(LinearCommentWriteMethodInputs.resolveComment)
		.output(LinearCommentWriteMethodOutputs.resolveComment)
		.meta(linearWrite("Resolve a comment thread; requires a writable service.")),
	unresolveComment: linear
		.input(LinearCommentWriteMethodInputs.unresolveComment)
		.output(LinearCommentWriteMethodOutputs.unresolveComment)
		.meta(linearWrite("Unresolve a comment thread; requires a writable service.")),
	deleteComment: linear
		.input(LinearCommentWriteMethodInputs.deleteComment)
		.output(LinearCommentWriteMethodOutputs.deleteComment)
		.meta(linearHighRisk("Delete a comment; high-risk write requiring a writable service, --yes, and --confirm-high-risk.")),
};
