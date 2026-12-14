import { LinearServiceError, LinearServiceErrorCodes } from '@wener/client/linear';
import { classifyGraphqlDocument } from '../flows/graphql';
import { LinearGraphqlMethodInputs } from '../schema/graphql';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearGraphqlHandlers = {
	async executeReadGraphql(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearGraphqlMethodInputs.executeReadGraphql.parse(input);
		// Defense-in-depth: re-classify inside the service handler so direct `service call` cannot bypass the CLI gate.
		const classification = classifyGraphqlDocument(parsed.query, parsed.operationName);
		if (classification.kind !== 'query') {
			throw new LinearServiceError(
				LinearServiceErrorCodes.InvalidRequest,
				classification.kind === 'mutation'
					? 'GraphQL mutations are not allowed on executeReadGraphql; use executeWriteGraphql'
					: (classification.reason ?? 'GraphQL document is not a valid read-only query'),
			);
		}
		if (parsed.dryRun === true) {
			return ctx.preview('executeReadGraphql', 'query', parsed.query, parsed.variables ?? {}, options);
		}
		return ctx.read(
			() =>
				ctx.adapter.executeGraphql(
					{
						query: parsed.query,
						variables: parsed.variables,
						operationName: parsed.operationName,
					},
					options,
				),
			options,
		);
	},

	async executeWriteGraphql(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearGraphqlMethodInputs.executeWriteGraphql.parse(input);
		const classification = classifyGraphqlDocument(parsed.query, parsed.operationName);
		if (classification.kind === 'forbidden') {
			throw new LinearServiceError(
				LinearServiceErrorCodes.InvalidRequest,
				classification.reason ?? 'GraphQL document is invalid or forbidden',
			);
		}
		if (classification.kind !== 'mutation') {
			throw new LinearServiceError(
				LinearServiceErrorCodes.InvalidRequest,
				'executeWriteGraphql requires a GraphQL mutation document; use executeReadGraphql for queries',
			);
		}
		if (parsed.dryRun === true) {
			return ctx.preview('executeWriteGraphql', 'mutation', parsed.query, parsed.variables ?? {}, options);
		}
		return ctx.write(
			() =>
				ctx.adapter.executeGraphql(
					{
						query: parsed.query,
						variables: parsed.variables,
						operationName: parsed.operationName,
					},
					{ ...options, retry: false },
				),
			options,
		);
	},

	async introspectSchema(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearGraphqlMethodInputs.introspectSchema.parse(input);
		return ctx.read(() => ctx.adapter.introspectSchema(parsed, options), options);
	},
};
