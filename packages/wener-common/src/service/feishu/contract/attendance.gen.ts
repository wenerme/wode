// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { previewable } from '../schema/common';
import * as s from '../schema/attendance.gen';
import { both, feishu, write } from './meta';

export const FeishuAttendanceContract = {
	queryAttendanceUserTasks: feishu
		.input(s.FeishuQueryAttendanceUserTasksInputSchema)
		.output(previewable(s.FeishuAttendanceUserTasksOutputSchema))
		.meta(write(both, 'Query user attendance clock-in tasks for a date range.', { catalog: 'attendance.user_tasks.query' })),
};
