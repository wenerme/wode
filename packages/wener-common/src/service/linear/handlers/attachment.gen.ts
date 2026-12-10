// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearAttachmentGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearAttachmentMethodInputs } from '../schema/attachment.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearAttachmentGeneratedHandlers = {
	async createAttachment(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearAttachmentMethodInputs.createAttachment.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.attachmentCreate(parsed);
			return ctx.preview("createAttachment", "mutation", LinearAttachmentGraphql.createAttachment, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createAttachment(fields as never, options), options);
	},
	async updateAttachment(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearAttachmentMethodInputs.updateAttachment.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.updateById(parsed);
			return ctx.preview("updateAttachment", "mutation", LinearAttachmentGraphql.updateAttachment, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.updateAttachment(fields as never, options), options);
	},
	async deleteAttachment(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearAttachmentMethodInputs.deleteAttachment.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("deleteAttachment", "mutation", LinearAttachmentGraphql.deleteAttachment, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.deleteAttachment(fields as never, options), options);
	},
};
