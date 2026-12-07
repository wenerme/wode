// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearRelationMethodInputs, LinearRelationMethodOutputs } from '../schema/relation.gen';
import { linear, linearWrite, linearHighRisk } from './meta';

/** Linear issue relations: add and delete issue links (blocks, duplicate, related, similar). */
export const LinearRelationContract = {
	createIssueRelation: linear
		.input(LinearRelationMethodInputs.createIssueRelation)
		.output(LinearRelationMethodOutputs.createIssueRelation)
		.meta(linearWrite("Create a relation between two Linear issues (blocks, duplicate, related, similar); requires a writable service.")),
	deleteIssueRelation: linear
		.input(LinearRelationMethodInputs.deleteIssueRelation)
		.output(LinearRelationMethodOutputs.deleteIssueRelation)
		.meta(linearHighRisk("Delete an issue relation; high-risk write requiring a writable service, --yes, and --confirm-high-risk.")),
};
