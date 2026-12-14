import type { LinearConnectionConfig } from './config';
import type { LinearAdapter } from './interface';
import { createLinearAttachmentOperations } from './operations/attachment.gen';
import { createLinearCommentOperations } from './operations/comment.gen';
import { createLinearCommentWriteOperations } from './operations/comment-write.gen';
import { createLinearCoreOperations } from './operations/core.gen';
import { createLinearCycleOperations } from './operations/cycle.gen';
import { createLinearDocumentOperations } from './operations/document.gen';
import { createLinearGovernanceOperations } from './operations/governance.gen';
import { createLinearGraphqlOperations } from './operations/graphql';
import { createLinearInitiativeOperations } from './operations/initiative.gen';
import { createLinearIssueOperations } from './operations/issue.gen';
import { createLinearIssueWriteOperations } from './operations/issue-write.gen';
import { createLinearLabelOperations } from './operations/label.gen';
import { createLinearMilestoneOperations } from './operations/milestone.gen';
import { createLinearOpsOperations } from './operations/ops.gen';
import { createLinearOrgOperations } from './operations/org.gen';
import { createLinearProjectOperations } from './operations/project.gen';
import { createLinearProjectUpdateOperations } from './operations/project-update.gen';
import { createLinearReadExtOperations } from './operations/read-ext.gen';
import { createLinearRelationOperations } from './operations/relation.gen';
import { createLinearReleaseOperations } from './operations/release.gen';
import { createLinearUploadOperations } from './operations/upload.gen';
import { createLinearTransport, type LinearHttpAdapterOptions } from './transport';

export function createLinearHttpAdapter(
	config: LinearConnectionConfig,
	options: LinearHttpAdapterOptions = {},
): LinearAdapter {
	const transport = createLinearTransport(config, options);
	return {
		...createLinearCoreOperations(transport),
		...createLinearIssueOperations(transport),
		...createLinearIssueWriteOperations(transport),
		...createLinearCommentOperations(transport),
		...createLinearCommentWriteOperations(transport),
		...createLinearAttachmentOperations(transport),
		...createLinearRelationOperations(transport),
		...createLinearGraphqlOperations(transport),
		...createLinearReadExtOperations(transport),
		...createLinearDocumentOperations(transport),
		...createLinearInitiativeOperations(transport),
		...createLinearReleaseOperations(transport),
		...createLinearOrgOperations(transport),
		...createLinearProjectOperations(transport),
		...createLinearProjectUpdateOperations(transport),
		...createLinearMilestoneOperations(transport),
		...createLinearCycleOperations(transport),
		...createLinearLabelOperations(transport),
		...createLinearUploadOperations(transport),
		...createLinearOpsOperations(transport),
		...createLinearGovernanceOperations(transport),
		close: () => transport.close(),
		[Symbol.asyncDispose]: () => transport[Symbol.asyncDispose](),
	};
}
