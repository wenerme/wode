import type { ServiceCliDefinition } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { linearApiCliCommands, linearReadGraphqlPreflight, linearWriteGraphqlPreflight } from './api';
import { linearAttachmentCliCommands } from './attachment.gen';
import { linearCommentCliCommands } from './comment.gen';
import { linearCommentWriteCliCommands } from './comment-write.gen';
import { linearCoreCliCommands } from './core.gen';
import { linearCycleCliCommands } from './cycle.gen';
import { linearDocumentCliCommands } from './document.gen';
import { linearGovernanceCliCommands } from './governance.gen';
import { linearInitiativeCliCommands } from './initiative.gen';
import { linearIssueGeneratedCommands } from './issue.gen';
import { linearIssueAttachCliCommand } from './issue-attach';
import { linearIssueBatchArchiveCliCommand, linearIssueBatchUpdateCliCommand } from './issue-batch';
import { linearIssueCreateCliCommand, linearIssueUpdateCliCommand } from './issue-friendly';
import { linearIssueWriteCliCommands } from './issue-write.gen';
import { linearLabelCliCommands } from './label.gen';
import { linearMilestoneCliCommands } from './milestone.gen';
import { linearOpsCliCommands } from './ops.gen';
import { linearOrgCliCommands } from './org.gen';
import { linearProjectCliCommands } from './project.gen';
import { linearProjectUpdateCliCommands } from './project-update.gen';
import { applyLinearReadEnhancements } from './read-ext';
import { linearRelationCliCommands } from './relation.gen';
import { linearReleaseCliCommands } from './release.gen';

/** Shared Linear business commands composed from generated domain specs; host handles selection, I/O and output. */
export const LinearCliDefinition = {
	name: 'linear',
	description:
		'Linear issues, teams, states, projects, cycles, milestones, documents, initiatives, releases, notifications, templates, views, webhooks, agent sessions, org, users, labels, attachments, relations, and comments',
	exposedConfig: ['defaultTeam'],
	preflight: {
		executeReadGraphql: linearReadGraphqlPreflight,
		executeWriteGraphql: linearWriteGraphqlPreflight,
	},
	helpText:
		'\nOverview:\n' +
		'  whoami (status)    show the authenticated viewer\n' +
		'  team               list · get · members · create · update · delete\n' +
		'  state              list · create · update · archive\n' +
		'  user               list · get\n' +
		'  project            list · get · search · create · update · archive · unarchive · delete · status list · label list\n' +
		'  project-update     list · get · create · update · archive\n' +
		'  milestone          list · get · create · update · delete\n' +
		'  cycle              list · get · create · update · archive\n' +
		'  label              list · get · create · update · delete\n' +
		'  issue              list · mine · search · get · children · history · branch · create · update · batch-update · batch-archive · archive · unarchive · delete · add-label · remove-label · link · attach · relation\n' +
		'  comment            list · create · update · resolve · unresolve · delete\n' +
		'  attachment         list · update · delete\n' +
		'  document           list · search · get · create · update · delete\n' +
		'  initiative         list · get · create · update · archive · unarchive · delete · add-project · remove-project\n' +
		'  initiative-update  list · create\n' +
		'  release            list · get · create · update · archive\n' +
		'  release-pipeline   list · get\n' +
		'  notification       list · unread-count · mark-read · archive\n' +
		'  template           list · get\n' +
		'  view               list\n' +
		'  webhook            list · create · update · delete\n' +
		'  agent-session      list · get\n' +
		'  org                get\n' +
		'  rate-limit         inspect API rate limit quota\n' +
		'  api (graphql)      execute raw GraphQL (read queries / high-risk mutations)\n' +
		'  schema             introspect Linear GraphQL schema\n' +
		'  --list-services    list local Linear service candidates\n' +
		'\nExamples:\n' +
		'  woctl linear whoami --service work\n' +
		'  woctl linear issue ls --team TEAM_ID --limit 50\n' +
		'  woctl linear issue search "oauth timeout" --limit 20\n' +
		'  woctl linear issue get LIN-123 --with-comments --with-relations -o json\n' +
		'  woctl linear issue create "Fix regression" --team WEN --assignee @me --description @body.md --yes\n' +
		'  woctl linear issue link LIN-123 https://github.com/org/repo/pull/42 --title "PR #42" --yes\n' +
		'  woctl linear issue relation add LIN-123 blocks LIN-124 --yes\n' +
		'  woctl linear comment create LIN-123 @comment.md --yes\n' +
		"  woctl linear api '{ viewer { id name } }'\n" +
		'  woctl linear schema --type Issue\n',
	examples: [
		{ command: 'woctl linear whoami --service work', description: 'Show the authenticated viewer.' },
		{ command: 'woctl linear issue ls --team TEAM_ID --limit 50', description: 'List team issues.' },
		{ command: 'woctl linear issue get LIN-123 -o json', description: 'Read the complete issue.' },
		{ command: 'woctl linear issue create "Fix regression" --team WEN --assignee @me --description @body.md --yes' },
		{ command: 'woctl linear issue link LIN-123 https://github.com/org/repo/pull/42 --title "PR #42" --yes' },
		{ command: 'woctl linear issue relation add LIN-123 blocks LIN-124 --yes' },
		{ command: 'woctl linear comment create LIN-123 @comment.md --yes' },
		{ command: "woctl linear api '{ viewer { id name } }'", description: 'Run a read-only raw GraphQL query.' },
		{ command: 'woctl linear schema --type Issue', description: 'Inspect a Linear GraphQL type.' },
	],
	commands: [
		...applyLinearReadEnhancements([
			...linearCoreCliCommands,
			linearIssueGeneratedCommands.listIssue!,
			linearIssueGeneratedCommands.getIssue!,
			linearIssueCreateCliCommand,
			linearIssueUpdateCliCommand,
			...linearIssueWriteCliCommands,
			...linearCommentCliCommands,
			...linearCommentWriteCliCommands,
			...linearAttachmentCliCommands,
			...linearRelationCliCommands,
			...linearDocumentCliCommands,
			...linearInitiativeCliCommands,
			...linearReleaseCliCommands,
			...linearOrgCliCommands,
			...linearProjectCliCommands,
			...linearProjectUpdateCliCommands,
			...linearMilestoneCliCommands,
			...linearCycleCliCommands,
			...linearLabelCliCommands,
			linearIssueAttachCliCommand,
			linearIssueBatchUpdateCliCommand,
			linearIssueBatchArchiveCliCommand,
			...linearOpsCliCommands,
			...linearGovernanceCliCommands,
		]),
		...linearApiCliCommands,
	],
} satisfies ServiceCliDefinition<LinearServiceClient>;
