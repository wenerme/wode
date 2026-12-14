// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearUploadGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearUploadMethodInputs } from '../schema/upload.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearUploadGeneratedHandlers = {
	async requestFileUpload(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearUploadMethodInputs.requestFileUpload.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("requestFileUpload", "mutation", LinearUploadGraphql.requestFileUpload, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.requestFileUpload(fields as never, options), options);
	},
};
