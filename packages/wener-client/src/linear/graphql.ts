import { LinearCommentGraphql } from './operations/comment.gen';
import { LinearCoreGraphql } from './operations/core.gen';
import { LinearIssueGraphql } from './operations/issue.gen';

/** Compatibility map of GraphQL documents, derived from generated domain operations. */
export const LinearGraphql = Object.freeze({
	viewer: LinearCoreGraphql.whoami,
	teams: LinearCoreGraphql.listTeam,
	issueStates: LinearCoreGraphql.listIssueState,
	users: LinearCoreGraphql.listUser,
	projects: LinearCoreGraphql.listProject,
	issues: LinearIssueGraphql.listIssue,
	issue: LinearIssueGraphql.getIssue,
	issueCreate: LinearIssueGraphql.createIssue,
	issueUpdate: LinearIssueGraphql.updateIssue,
	comments: LinearCommentGraphql.listComment,
	commentCreate: LinearCommentGraphql.createComment,
});
