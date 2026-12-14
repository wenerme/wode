// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearDocumentGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearDocumentMethodInputs } from '../schema/document.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearDocumentGeneratedHandlers = {
	async listDocuments(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearDocumentMethodInputs.listDocuments.parse(input);
		return ctx.read(() => ctx.adapter.listDocuments(parsed as never, options), options);
	},
	async searchDocuments(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearDocumentMethodInputs.searchDocuments.parse(input);
		return ctx.read(() => ctx.adapter.searchDocuments(parsed as never, options), options);
	},
	async getDocument(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearDocumentMethodInputs.getDocument.parse(input);
		return ctx.read(() => ctx.adapter.getDocument(parsed as never, options), options);
	},
	async createDocument(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearDocumentMethodInputs.createDocument.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.mutationInput(parsed);
			return ctx.preview("createDocument", "mutation", LinearDocumentGraphql.createDocument, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createDocument(fields as never, options), options);
	},
	async updateDocument(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearDocumentMethodInputs.updateDocument.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.updateById(parsed);
			return ctx.preview("updateDocument", "mutation", LinearDocumentGraphql.updateDocument, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.updateDocument(fields as never, options), options);
	},
	async deleteDocument(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearDocumentMethodInputs.deleteDocument.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("deleteDocument", "mutation", LinearDocumentGraphql.deleteDocument, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.deleteDocument(fields as never, options), options);
	},
};
