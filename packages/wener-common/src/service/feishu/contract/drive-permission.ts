import * as s from '../schema';
import { previewable } from '../schema/common';
import { both, feishu, highRisk, read } from './meta';

/**
 * Drive collaborators. Risks follow the catalog and lark-cli: `permission.members.create` and the `+member-add`
 * shortcut are high-risk writes (a grant exposes the document), as is `+member-remove`; `+member-list` is a read.
 */
export const FeishuDrivePermissionContract = {
	listDriveMembers: feishu
		.input(s.FeishuListDriveMembersInputSchema)
		.output(s.FeishuListDriveMembersOutputSchema)
		.meta(read(both, 'List the collaborators of a Drive document, file or folder.')),
	addDriveMember: feishu
		.input(s.FeishuAddDriveMemberInputSchema)
		.output(previewable(s.FeishuAddDriveMemberOutputSchema))
		.meta(
			highRisk(both, 'Grant one collaborator view, edit or full access to a Drive document, file or folder.', {
				catalog: 'drive.permission.members.create',
				previewFields: { values: ['type', 'member_type', 'perm'] },
			}),
		),
	removeDriveMember: feishu
		.input(s.FeishuRemoveDriveMemberInputSchema)
		.output(previewable(s.FeishuRemoveDriveMemberOutputSchema))
		.meta(
			highRisk(both, 'Remove one collaborator from a Drive document, file or folder.', {
				previewFields: { values: ['type', 'member_type'] },
			}),
		),
};
