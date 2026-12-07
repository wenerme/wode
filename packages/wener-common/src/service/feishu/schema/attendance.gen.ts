// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { z } from 'zod';
import { feishuSpecSchemas } from '../spec-runtime';
import { dryRun, optionalDynamicValue } from './common';

export const FeishuAttendanceUserTasksOutputSchema = z.looseObject({
	user_task_results: optionalDynamicValue,
	invalid_user_ids: optionalDynamicValue,
	unauthorized_user_ids: optionalDynamicValue,
});

export const FeishuQueryAttendanceUserTasksInputSchema = z.strictObject({
	dryRun,
	employeeType: z.string().regex(new RegExp('^(?:employee_id|employee_no)$', 'u'), 'must be employee_id or employee_no'),
	userIds: z.array(feishuSpecSchemas.id).min(1).max(50),
	checkDateFrom: feishuSpecSchemas.yyyymmdd,
	checkDateTo: feishuSpecSchemas.yyyymmdd,
	ignoreInvalidUsers: z.boolean().optional(),
	includeTerminatedUser: z.boolean().optional(),
	needOvertimeResult: z.boolean().optional(),
});
