// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { feishuSpecTransforms } from '../spec-runtime';
import type { FeishuHandlers } from './types';

export const feishuAttendanceHandlers: FeishuHandlers<'queryAttendanceUserTasks'> = {
	queryAttendanceUserTasks(client, input, { call }) {
		const body = {
			...(input.userIds === undefined ? {} : { user_ids: input.userIds }),
			...(input.checkDateFrom === undefined ? {} : { check_date_from: feishuSpecTransforms.parseInteger(input.checkDateFrom) }),
			...(input.checkDateTo === undefined ? {} : { check_date_to: feishuSpecTransforms.parseInteger(input.checkDateTo) }),
			...(input.needOvertimeResult === undefined ? {} : { need_overtime_result: input.needOvertimeResult }),
		};
		return client.attendance.queryAttendanceUserTasks({ employeeType: input.employeeType, ignoreInvalidUsers: input.ignoreInvalidUsers, includeTerminatedUser: input.includeTerminatedUser, body }, call);
	},
};
