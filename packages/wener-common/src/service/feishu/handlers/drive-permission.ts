import type { FeishuDrivePermissionContract } from '../contract/drive-permission';
import { feishuDriveMemberRefusal } from '../schema/drive-permission';
import type { FeishuHandlers, FeishuInputChecks } from './types';

export const feishuDrivePermissionHandlers: FeishuHandlers<keyof typeof FeishuDrivePermissionContract> = {
	listDriveMembers: (client, input, { call }) => client.drivePermission.listMembers(input, call),
	addDriveMember: (client, input, { call }) => client.drivePermission.addMember(input, call),
	removeDriveMember: (client, input, { call }) => client.drivePermission.removeMember(input, call),
};

export const feishuDrivePermissionInputChecks: FeishuInputChecks = {
	addDriveMember: (input, { identity }) => feishuDriveMemberRefusal(input, identity),
	removeDriveMember: (input, { identity }) => feishuDriveMemberRefusal(input, identity),
};
