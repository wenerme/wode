import { LinearGraphqlMethodInputs, LinearGraphqlMethodOutputs } from '../schema/graphql';
import { linear, linearHighRisk, linearOp, linearRead } from './meta';

/** Raw GraphQL (split read/write procedures for defense-in-depth) and schema introspection. */
export const LinearGraphqlContract = {
	executeReadGraphql: linear
		.input(LinearGraphqlMethodInputs.executeReadGraphql)
		.output(LinearGraphqlMethodOutputs.executeReadGraphql)
		.meta(
			linearOp({
				risk: 'read',
				description: 'Execute a read-only raw GraphQL query document; mutations and subscriptions are rejected.',
				supportsDryRun: true,
			}),
		),
	executeWriteGraphql: linear
		.input(LinearGraphqlMethodInputs.executeWriteGraphql)
		.output(LinearGraphqlMethodOutputs.executeWriteGraphql)
		.meta(
			linearHighRisk(
				'Execute a raw GraphQL mutation document; requires a writable service and high-risk confirmation.',
			),
		),
	introspectSchema: linear
		.input(LinearGraphqlMethodInputs.introspectSchema)
		.output(LinearGraphqlMethodOutputs.introspectSchema)
		.meta(linearRead('Introspect the Linear GraphQL schema or a single named GraphQL type.')),
};
