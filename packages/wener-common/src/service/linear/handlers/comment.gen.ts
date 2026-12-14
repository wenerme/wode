// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearCommentGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearCommentMethodInputs } from '../schema/comment.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearCommentGeneratedHandlers = {
	async listComment(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearCommentMethodInputs.listComment.parse(input);
		return ctx.read(() => ctx.adapter.listComment(parsed as never, options), options);
	},
	async createComment(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearCommentMethodInputs.createComment.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.mutationInput(parsed);
			return ctx.preview("createComment", "mutation", LinearCommentGraphql.createComment, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createComment(fields as never, options), options);
	},
};
