// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearEmptyInputSchema,
	LinearOrganizationSchema,
	LinearRateLimitStatusSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear organization metadata and API rate limit status. */
export const LinearOrgGraphql = Object.freeze({
	getOrganization: `query LinearOrganization { organization { ${LinearFragments.organization} } }`,
	getRateLimitStatus: `query LinearRateLimitStatus { rateLimitStatus { ${LinearFragments.rateLimitStatus} } }`,
} as const);

export function createLinearOrgOperations(transport: LinearGraphqlTransport) {
	return {
		async getOrganization(options?: LinearCallOptions) {
			const data = await transport.request(LinearOrgGraphql.getOrganization, {}, options);
			return parseLinearDto(LinearOrganizationSchema, unwrapLinearData(data, "organization", false));
		},
		async getRateLimitStatus(options?: LinearCallOptions) {
			const data = await transport.request(LinearOrgGraphql.getRateLimitStatus, {}, options);
			return parseLinearDto(LinearRateLimitStatusSchema, unwrapLinearData(data, "rateLimitStatus", false));
		},
	};
}
