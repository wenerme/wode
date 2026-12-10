const UserFields = `id name displayName email active`;
const TeamFields = `id key name description`;
const StateFields = `id name type color position`;
const ProjectFields = `
  id slugId name description priority health startDate targetDate createdAt updatedAt url
  status { id name type color }
  teams { nodes { id key name description } }
`;
const LabelFields = `id name description color isGroup team { id key name }`;
const AttachmentFields = `id title subtitle url sourceType groupBySource createdAt updatedAt creator { ${UserFields} }`;
const IssueRelationFields = `id type createdAt updatedAt issue { id identifier title } relatedIssue { id identifier title }`;
const StateWithTeamFields = `${StateFields} team { id key name }`;
const IssueFields = `
  id identifier title description url branchName priority estimate dueDate
  createdAt updatedAt archivedAt completedAt canceledAt
  team { ${TeamFields} }
  state { ${StateFields} }
  assignee { ${UserFields} }
  creator { ${UserFields} }
  project { id name }
  parent { id identifier title }
  cycle { id number name startsAt endsAt }
  projectMilestone { id name targetDate }
  labels { nodes { id name color } }
`;
const CommentFields = `id body parentId resolvedAt createdAt updatedAt user { ${UserFields} }`;
const DocumentFields = `
  id title slugId content icon color url trashed
  createdAt updatedAt archivedAt
  creator { ${UserFields} }
  updatedBy { ${UserFields} }
  project { id name }
  initiative { id name }
  issue { id identifier title }
`;
const InitiativeFields = `
  id name description content slugId status health color icon targetDate url trashed
  startedAt completedAt createdAt updatedAt archivedAt
  owner { ${UserFields} }
  creator { ${UserFields} }
`;
const InitiativeToProjectFields = `
  id sortOrder createdAt updatedAt
  initiative { id name }
  project { id name }
`;
const InitiativeUpdateFields = `
  id body health slugId url isDiffHidden isStale
  createdAt updatedAt editedAt archivedAt
  user { ${UserFields} }
  initiative { id name }
`;
const ReleaseStageFields = `id name color type position`;
const ReleaseFields = `
  id name version commitSha createdAt updatedAt archivedAt
  pipeline { id name slugId }
  stage { ${ReleaseStageFields} }
`;
const ReleasePipelineFields = `
  id name slugId createdAt updatedAt archivedAt
  stages { nodes { ${ReleaseStageFields} } }
`;
const OrganizationFields = `
  id name urlKey logoUrl userCount createdIssueCount releaseChannel
  roadmapEnabled samlEnabled scimEnabled customersEnabled createdAt updatedAt
`;
const RateLimitStatusFields = `
  identifier kind
  limits { type requestedAmount allowedAmount period remainingAmount reset }
`;
const ProjectStatusFields = `id name type color description position indefinite`;
const ProjectLabelFields = `id name description color isGroup parent { id name }`;
const ProjectUpdateFields = `id body health isDiffHidden isStale slugId url createdAt updatedAt archivedAt editedAt project { id name } user { ${UserFields} }`;
const MilestoneFields = `id name description targetDate status progress sortOrder createdAt updatedAt archivedAt project { id name }`;
const CycleFields = `id number name description startsAt endsAt completedAt progress isActive isFuture isPast isNext isPrevious createdAt updatedAt archivedAt team { ${TeamFields} }`;
const UploadFileFields = `
  filename contentType size uploadUrl assetUrl
  headers { key value }
`;
const NotificationFields = `
  id type category title subtitle url inboxUrl readAt snoozedUntilAt
  createdAt updatedAt archivedAt
  actor { ${UserFields} }
  user { ${UserFields} }
`;
const TemplateFields = `
  id type name description templateData sortOrder
  createdAt updatedAt archivedAt
  team { id key name }
  creator { ${UserFields} }
`;
const CustomViewFields = `
  id name description icon color slugId modelName shared
  createdAt updatedAt archivedAt
  team { id key name }
  creator { ${UserFields} }
  owner { ${UserFields} }
`;
/** Intentionally omits `secret` so webhook signing secrets are never echoed in CLI output. */
const WebhookFields = `
  id label url enabled allPublicTeams teamIds resourceTypes
  createdAt updatedAt archivedAt
  team { id key name }
  creator { ${UserFields} }
`;
const IssueHistoryFields = `
  id createdAt updatedAt archivedAt actorId updatedDescription
  fromTitle toTitle fromPriority toPriority fromEstimate toEstimate
  fromDueDate toDueDate archived trashed autoClosed autoArchived
  addedLabelIds removedLabelIds
  actor { ${UserFields} }
  fromState { id name type }
  toState { id name type }
  fromAssignee { ${UserFields} }
  toAssignee { ${UserFields} }
  fromTeam { id key name }
  toTeam { id key name }
  fromProject { id name }
  toProject { id name }
`;
const AgentSessionFields = `
  id status type summary externalLink startedAt endedAt dismissedAt
  createdAt updatedAt archivedAt
  creator { ${UserFields} }
  appUser { ${UserFields} }
  issue { id identifier title }
`;

/** Shared GraphQL field selections reused by generated operation documents. */
export const LinearFragments = Object.freeze({
	user: UserFields,
	team: TeamFields,
	state: StateFields,
	stateWithTeam: StateWithTeamFields,
	project: ProjectFields,
	projectStatus: ProjectStatusFields,
	projectLabel: ProjectLabelFields,
	projectUpdate: ProjectUpdateFields,
	milestone: MilestoneFields,
	cycle: CycleFields,
	label: LabelFields,
	attachment: AttachmentFields,
	relation: IssueRelationFields,
	issueRelation: IssueRelationFields,
	issue: IssueFields,
	comment: CommentFields,
	document: DocumentFields,
	initiative: InitiativeFields,
	initiativeToProject: InitiativeToProjectFields,
	initiativeUpdate: InitiativeUpdateFields,
	release: ReleaseFields,
	releasePipeline: ReleasePipelineFields,
	organization: OrganizationFields,
	rateLimitStatus: RateLimitStatusFields,
	uploadFile: UploadFileFields,
	notification: NotificationFields,
	template: TemplateFields,
	customView: CustomViewFields,
	webhook: WebhookFields,
	issueHistory: IssueHistoryFields,
	agentSession: AgentSessionFields,
} as const);

export type LinearFragmentName = keyof typeof LinearFragments;
