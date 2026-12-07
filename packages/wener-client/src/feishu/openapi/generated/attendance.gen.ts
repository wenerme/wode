// Generated from larksuite/cli internal/registry/catalog @ b2b43630c560b00b5634e5614826801a94e1ae40 (MIT License, Copyright (c) 2026 Lark Technologies Pte. Ltd.). Do not edit.
// Regenerate: FEISHU_OPENAPI_CATALOG=<internal/registry/catalog> FEISHU_OPENAPI_COMMIT=<sha> node --import tsx packages/wener-client/scripts/generate-feishu-openapi.ts
import { z } from 'zod';
import type { FeishuApiSchemas } from '../types';

export const FeishuApiAttendance = {
	'attendance.user_tasks.query': {
		query: z.looseObject({
			employee_type: z.enum(['employee_id', 'employee_no']).describe('Employee ID type'),
			ignore_invalid_users: z.union([z.boolean(), z.stringbool()]).describe('Whether to ignore invalid and no permissions users, the corresponding employee_type').optional(),
			include_terminated_user: z.union([z.boolean(), z.stringbool()]).describe('Since the new employee can reuse the employee_no/employee_id of the departed employee, corresponding to employee_type').optional(),
		}),
		body: z.looseObject({
			check_date_from: z.number().int().describe('The starting working day of the query, in the format yyyyMMdd'),
			check_date_to: z.number().int().describe('The closing working day of the query, in the format yyyyMMdd'),
			need_overtime_result: z.boolean().describe('Whether you need the overtime shift clock in result').optional(),
			user_ids: z.array(z.unknown()).describe('employee_no or employee_id list, corresponding to employee_type, not more than 50 in length'),
		}),
		response: z.looseObject({
			invalid_user_ids: z.array(z.unknown()).describe('List of invalid user IDs, corresponding to employee_type').optional(),
			unauthorized_user_ids: z.array(z.unknown()).describe('No permissions User ID list, corresponding employee_type').optional(),
			user_task_results: z.array(z.looseObject({
				day: z.number().int().describe('日期，格式为yyyyMMdd').optional(),
				employee_name: z.string().describe('用户姓名').optional(),
				group_id: z.string().describe('考勤组 ID（特别说明：1代表未加入考勤组），可用于按 ID 查询考勤组').optional(),
				records: z.array(z.looseObject({
					check_in_record: z.record(z.string(), z.unknown()).describe('上班打卡记录').optional(),
					check_in_record_id: z.string().describe('Clock-in record ID').optional(),
					check_in_result: z.string().describe('Clock-in results').optional(),
					check_in_result_supplement: z.string().describe('Supplement of clock-in results').optional(),
					check_in_shift_time: z.string().describe('上班打卡时间').optional(),
					check_out_record: z.record(z.string(), z.unknown()).describe('下班打卡记录').optional(),
					check_out_record_id: z.string().describe('Clock-out record ID').optional(),
					check_out_result: z.string().describe('Clock-out results').optional(),
					check_out_result_supplement: z.string().describe('Supplement of clock-out results').optional(),
					check_out_shift_time: z.string().describe('下班打卡时间').optional(),
					task_shift_type: z.number().int().describe('班次类型，0正常，1加班班次').optional(),
				})).describe('用户考勤记录').optional(),
				result_id: z.string().describe('打卡记录 ID').optional(),
				shift_id: z.string().describe('班次 ID（特别说明：9代表默认班次），可用于按 ID 查询班次').optional(),
				user_id: z.string().describe('用户 ID，对应employee_type').optional(),
			})).describe('Attendance tasks list').optional(),
		}),
	},
} satisfies Record<string, FeishuApiSchemas>;
