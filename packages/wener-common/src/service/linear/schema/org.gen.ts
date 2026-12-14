// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearOrgMethodInputs = {
	getOrganization: linearInputSchema(linearSpecInputRefs.empty.default({})),
	getRateLimitStatus: linearInputSchema(linearSpecInputRefs.empty.default({})),
};

export const LinearOrgMethodOutputs = {
	getOrganization: linearSpecOutputRefs.LinearOrganizationSchema,
	getRateLimitStatus: linearSpecOutputRefs.LinearRateLimitStatusSchema,
};
