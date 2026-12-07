import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { withRecord } from './response';
import type { FeishuCallOptions, FeishuRecord } from './types';

/** Resource types the permission APIs take in `type`. */
export type FeishuDrivePermissionTarget =
	| 'doc'
	| 'docx'
	| 'sheet'
	| 'bitable'
	| 'file'
	| 'folder'
	| 'wiki'
	| 'mindnote'
	| 'slides'
	| 'minutes';
/** How `member_id` is read: an email, an open/union/user ID, a chat, department, group or app. */
export type FeishuDriveMemberType =
	| 'email'
	| 'openid'
	| 'unionid'
	| 'userid'
	| 'openchat'
	| 'opendepartmentid'
	| 'groupid'
	| 'appid';
export type FeishuDrivePerm = 'view' | 'edit' | 'full_access';
/** Wiki only: the node and its children (`container`) or the node alone (`single_page`). */
export type FeishuDrivePermType = 'container' | 'single_page';

/** The body `type` (who the member is) for a member type, as lark-cli `inferDriveMemberKind` derives it. */
const MEMBER_KIND: Partial<Record<FeishuDriveMemberType, string>> = {
	email: 'user',
	openid: 'user',
	unionid: 'user',
	userid: 'user',
	openchat: 'chat',
	opendepartmentid: 'department',
	groupid: 'group',
};

/** Collaborators of a Drive resource (`client.drivePermission`): list, add and remove one member. */
export class FeishuDrivePermissionApi extends FeishuApiBase {
	/** `GET drive/v1/permissions/{token}/members?type=…`: the collaborators, unpaged (`items`). */
	async listMembers(
		p: { token: string; type: FeishuDrivePermissionTarget; fields?: string; permType?: FeishuDrivePermType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'GET',
				...feishuRoute('drive/v1/permissions/{token}/members', { token: p.token }),
				query: { type: p.type, fields: p.fields, perm_type: p.permType },
			},
			options,
		);
	}

	/**
	 * `POST drive/v1/permissions/{token}/members?type=…`: add one collaborator with `perm`. `needNotification` is sent
	 * only when given (Feishu notifies the member in-app; user identity only).
	 */
	async addMember(
		p: {
			token: string;
			type: FeishuDrivePermissionTarget;
			memberType: FeishuDriveMemberType;
			memberId: string;
			perm: FeishuDrivePerm;
			permType?: FeishuDrivePermType;
			needNotification?: boolean;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { member: FeishuRecord }> {
		const kind = MEMBER_KIND[p.memberType];
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('drive/v1/permissions/{token}/members', { token: p.token }),
				query: { type: p.type, need_notification: p.needNotification },
				json: {
					member_type: p.memberType,
					member_id: p.memberId,
					perm: p.perm,
					...(kind ? { type: kind } : {}),
					...(p.permType ? { perm_type: p.permType } : {}),
				},
			},
			{ ...options, retryOnInvalidToken: false },
		);
		return withRecord(data, 'member');
	}

	/** `DELETE drive/v1/permissions/{token}/members/{member_id}?type=…&member_type=…`: remove one collaborator. */
	async removeMember(
		p: {
			token: string;
			type: FeishuDrivePermissionTarget;
			memberType: FeishuDriveMemberType;
			memberId: string;
			permType?: FeishuDrivePermType;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		const kind = MEMBER_KIND[p.memberType];
		const json = { ...(kind ? { type: kind } : {}), ...(p.permType ? { perm_type: p.permType } : {}) };
		return this.transport.json(
			{
				method: 'DELETE',
				...feishuRoute('drive/v1/permissions/{token}/members/{member_id}', {
					token: p.token,
					member_id: p.memberId,
				}),
				query: { type: p.type, member_type: p.memberType },
				...(Object.keys(json).length ? { json } : {}),
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}
}
