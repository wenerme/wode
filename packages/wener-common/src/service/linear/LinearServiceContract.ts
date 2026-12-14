import type { ContractRouterClient, InferContractRouterInputs, InferContractRouterOutputs } from '@orpc/contract';
import { toJsonSchema } from '../../schema';
import type { ServiceContract, ServiceTool } from '../runtime/types';
import { LinearAttachmentContract } from './contract/attachment.gen';
import { LinearCommentContract } from './contract/comment.gen';
import { LinearCommentWriteContract } from './contract/comment-write.gen';
import { LinearCoreContract } from './contract/core.gen';
import { LinearCycleContract } from './contract/cycle.gen';
import { LinearDocumentContract } from './contract/document.gen';
import { LinearGovernanceContract } from './contract/governance.gen';
import { LinearGraphqlContract } from './contract/graphql';
import { LinearInitiativeContract } from './contract/initiative.gen';
import { LinearIssueContract } from './contract/issue.gen';
import { LinearIssueWriteContract } from './contract/issue-write.gen';
import { LinearLabelContract } from './contract/label.gen';
import type { LinearRisk, LinearToolMeta } from './contract/meta';
import { LinearMilestoneContract } from './contract/milestone.gen';
import { LinearOpsContract } from './contract/ops.gen';
import { LinearOrgContract } from './contract/org.gen';
import { LinearProjectContract } from './contract/project.gen';
import { LinearProjectUpdateContract } from './contract/project-update.gen';
import { LinearReadExtContract } from './contract/read-ext.gen';
import { LinearRelationContract } from './contract/relation.gen';
import { LinearReleaseContract } from './contract/release.gen';
import { LinearUploadContract } from './contract/upload.gen';
import { LinearAttachmentMethodInputs, LinearAttachmentMethodOutputs } from './schema/attachment.gen';
import { LinearCommentMethodInputs, LinearCommentMethodOutputs } from './schema/comment.gen';
import { LinearCommentWriteMethodInputs, LinearCommentWriteMethodOutputs } from './schema/comment-write.gen';
import { LinearCoreMethodInputs, LinearCoreMethodOutputs } from './schema/core.gen';
import { LinearCycleMethodInputs, LinearCycleMethodOutputs } from './schema/cycle.gen';
import { LinearDocumentMethodInputs, LinearDocumentMethodOutputs } from './schema/document.gen';
import { LinearGovernanceMethodInputs, LinearGovernanceMethodOutputs } from './schema/governance.gen';
import { LinearGraphqlMethodInputs, LinearGraphqlMethodOutputs } from './schema/graphql';
import { LinearInitiativeMethodInputs, LinearInitiativeMethodOutputs } from './schema/initiative.gen';
import { LinearIssueMethodInputs, LinearIssueMethodOutputs } from './schema/issue.gen';
import { LinearIssueWriteMethodInputs, LinearIssueWriteMethodOutputs } from './schema/issue-write.gen';
import { LinearLabelMethodInputs, LinearLabelMethodOutputs } from './schema/label.gen';
import { LinearMilestoneMethodInputs, LinearMilestoneMethodOutputs } from './schema/milestone.gen';
import { LinearOpsMethodInputs, LinearOpsMethodOutputs } from './schema/ops.gen';
import { LinearOrgMethodInputs, LinearOrgMethodOutputs } from './schema/org.gen';
import { LinearProjectMethodInputs, LinearProjectMethodOutputs } from './schema/project.gen';
import { LinearProjectUpdateMethodInputs, LinearProjectUpdateMethodOutputs } from './schema/project-update.gen';
import { LinearReadExtMethodInputs, LinearReadExtMethodOutputs } from './schema/read-ext.gen';
import { LinearRelationMethodInputs, LinearRelationMethodOutputs } from './schema/relation.gen';
import { LinearReleaseMethodInputs, LinearReleaseMethodOutputs } from './schema/release.gen';
import { LinearUploadMethodInputs, LinearUploadMethodOutputs } from './schema/upload.gen';

export type { LinearRisk, LinearToolMeta };

export const LinearMethodInputs = {
	...LinearCoreMethodInputs,
	...LinearIssueMethodInputs,
	...LinearIssueWriteMethodInputs,
	...LinearCommentMethodInputs,
	...LinearCommentWriteMethodInputs,
	...LinearAttachmentMethodInputs,
	...LinearRelationMethodInputs,
	...LinearGraphqlMethodInputs,
	...LinearReadExtMethodInputs,
	...LinearDocumentMethodInputs,
	...LinearInitiativeMethodInputs,
	...LinearReleaseMethodInputs,
	...LinearOrgMethodInputs,
	...LinearProjectMethodInputs,
	...LinearProjectUpdateMethodInputs,
	...LinearMilestoneMethodInputs,
	...LinearCycleMethodInputs,
	...LinearLabelMethodInputs,
	...LinearUploadMethodInputs,
	...LinearOpsMethodInputs,
	...LinearGovernanceMethodInputs,
};

export const LinearMethodOutputs = {
	...LinearCoreMethodOutputs,
	...LinearIssueMethodOutputs,
	...LinearIssueWriteMethodOutputs,
	...LinearCommentMethodOutputs,
	...LinearCommentWriteMethodOutputs,
	...LinearAttachmentMethodOutputs,
	...LinearRelationMethodOutputs,
	...LinearGraphqlMethodOutputs,
	...LinearReadExtMethodOutputs,
	...LinearDocumentMethodOutputs,
	...LinearInitiativeMethodOutputs,
	...LinearReleaseMethodOutputs,
	...LinearOrgMethodOutputs,
	...LinearProjectMethodOutputs,
	...LinearProjectUpdateMethodOutputs,
	...LinearMilestoneMethodOutputs,
	...LinearCycleMethodOutputs,
	...LinearLabelMethodOutputs,
	...LinearUploadMethodOutputs,
	...LinearOpsMethodOutputs,
	...LinearGovernanceMethodOutputs,
};

export type LinearOperationName = keyof typeof LinearMethodInputs;

/** Canonical oRPC procedures composed from generated domain contracts. */
export const LinearServiceContract = {
	...LinearCoreContract,
	...LinearIssueContract,
	...LinearIssueWriteContract,
	...LinearCommentContract,
	...LinearCommentWriteContract,
	...LinearAttachmentContract,
	...LinearRelationContract,
	...LinearGraphqlContract,
	...LinearReadExtContract,
	...LinearDocumentContract,
	...LinearInitiativeContract,
	...LinearReleaseContract,
	...LinearOrgContract,
	...LinearProjectContract,
	...LinearProjectUpdateContract,
	...LinearMilestoneContract,
	...LinearCycleContract,
	...LinearLabelContract,
	...LinearUploadContract,
	...LinearOpsContract,
	...LinearGovernanceContract,
};

export function linearOperationMeta(name: LinearOperationName): LinearToolMeta {
	return LinearServiceContract[name]['~orpc'].meta;
}

export type LinearServiceInputs = InferContractRouterInputs<typeof LinearServiceContract>;
export type LinearServiceOutputs = InferContractRouterOutputs<typeof LinearServiceContract>;
/** Cancellation is the only current per-call transport option. */
export type LinearServiceClientContext = Record<string, never>;
export type ILinearServiceContract = ContractRouterClient<typeof LinearServiceContract, LinearServiceClientContext>;
export type LinearServiceCallOptions = NonNullable<Parameters<ILinearServiceContract['getIssue']>[1]>;
export const LinearWriteOperations: ReadonlySet<string> = new Set(
	Object.entries(LinearServiceContract)
		.filter(([, procedure]) => procedure['~orpc'].meta.risk !== 'read')
		.map(([name]) => name),
);
export const LinearHighRiskOperations: ReadonlySet<string> = new Set(
	Object.entries(LinearServiceContract)
		.filter(([, procedure]) => procedure['~orpc'].meta.risk === 'high-risk-write')
		.map(([name]) => name),
);

/** Compatibility exports for schema/tool consumers; metadata is derived from the procedures. */
function tool(name: LinearOperationName): ServiceTool {
	const { inputSchema, outputSchema, meta } = LinearServiceContract[name]['~orpc'];
	return {
		title: meta.title,
		description: meta.description,
		inputSchema: toJsonSchema(inputSchema!) as Record<string, unknown>,
		outputSchema: toJsonSchema(outputSchema!) as Record<string, unknown>,
		annotations: {
			readOnlyHint: meta.readOnlyHint,
			destructiveHint: meta.destructiveHint,
			supportsDryRun: meta.supportsDryRun,
		},
	};
}

export const LinearTools = Object.fromEntries(
	(Object.keys(LinearServiceContract) as LinearOperationName[]).map((name) => [name, tool(name)]),
) as Record<LinearOperationName, ServiceTool>;

/** Static projection required by the current provider/catalog boundary. */
export const LinearStaticServiceContract = {
	methods: Object.fromEntries(
		Object.entries(LinearTools).map(([name, item]) => [
			name,
			{
				description: item.description,
				inputSchema: item.inputSchema,
				outputSchema: item.outputSchema,
			},
		]),
	),
} satisfies ServiceContract;
