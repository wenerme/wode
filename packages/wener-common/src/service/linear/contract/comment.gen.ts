// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearCommentMethodInputs, LinearCommentMethodOutputs } from '../schema/comment.gen';
import { linear, linearRead, linearWrite } from './meta';

/** Linear issue comments: list and create. */
export const LinearCommentContract = {
	listComment: linear
		.input(LinearCommentMethodInputs.listComment)
		.output(LinearCommentMethodOutputs.listComment)
		.meta(linearRead("List comments for an issue with cursor pagination.")),
	createComment: linear
		.input(LinearCommentMethodInputs.createComment)
		.output(LinearCommentMethodOutputs.createComment)
		.meta(linearWrite("Create a comment on an issue; requires a writable service.")),
};
