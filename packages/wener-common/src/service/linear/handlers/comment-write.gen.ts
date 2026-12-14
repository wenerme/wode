// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearCommentWriteGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearCommentWriteMethodInputs } from '../schema/comment-write.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearCommentWriteGeneratedHandlers = {
	async updateComment(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearCommentWriteMethodInputs.updateComment.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.updateById(parsed);
			return ctx.preview("updateComment", "mutation", LinearCommentWriteGraphql.updateComment, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.updateComment(fields as never, options), options);
	},
	async resolveComment(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearCommentWriteMethodInputs.resolveComment.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("resolveComment", "mutation", LinearCommentWriteGraphql.resolveComment, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.resolveComment(fields as never, options), options);
	},
	async unresolveComment(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearCommentWriteMethodInputs.unresolveComment.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("unresolveComment", "mutation", LinearCommentWriteGraphql.unresolveComment, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.unresolveComment(fields as never, options), options);
	},
	async deleteComment(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearCommentWriteMethodInputs.deleteComment.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("deleteComment", "mutation", LinearCommentWriteGraphql.deleteComment, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.deleteComment(fields as never, options), options);
	},
};
