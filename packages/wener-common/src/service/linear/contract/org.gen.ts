// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearOrgMethodInputs, LinearOrgMethodOutputs } from '../schema/org.gen';
import { linear, linearRead } from './meta';

/** Linear organization metadata and API rate limit status. */
export const LinearOrgContract = {
	getOrganization: linear
		.input(LinearOrgMethodInputs.getOrganization)
		.output(LinearOrgMethodOutputs.getOrganization)
		.meta(linearRead("Get details about the authenticated Linear organization.")),
	getRateLimitStatus: linear
		.input(LinearOrgMethodInputs.getRateLimitStatus)
		.output(LinearOrgMethodOutputs.getRateLimitStatus)
		.meta(linearRead("Inspect current Linear API rate limit quota and remaining budget.")),
};
