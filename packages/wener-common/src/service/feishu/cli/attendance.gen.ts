// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { serviceCliStrings } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuCommand } from './command';
import { feishuFlag, feishuRequired } from './input';

export const feishuAttendanceGeneratedCommands = {
	queryAttendanceUserTasks: feishuCommand('queryAttendanceUserTasks', {
		group: 'attendance task',
		name: 'query',
		description: 'Query user attendance clock-in tasks for a date range',
		examples: [
			{ command: 'woctl feishu attendance task query --employee-type employee_id --user emp_1 --from 20261101 --to 20261128 --yes' },
		],
		options: [
			{ name: 'employee-type', description: 'Employee ID type: employee_id or employee_no' },
			{ name: 'user', description: 'Employee ID or number matching --employee-type; repeat up to 50', repeatable: true },
			{ name: 'from', description: 'Start date in yyyyMMdd format' },
			{ name: 'to', description: 'End date in yyyyMMdd format' },
			{ name: 'ignore-invalid-users', description: 'Ignore invalid or unauthorized user IDs', type: 'boolean' },
			{ name: 'include-terminated', description: 'Include terminated users reusing IDs', type: 'boolean' },
			{ name: 'need-overtime', description: 'Include overtime shift clock-in results', type: 'boolean' },
		],
		input(context) {
			const employeeType = feishuRequired(context.options, 'employee-type');
			const userIds = serviceCliStrings(context.options, 'user');
			if (!userIds?.length) throw new ServiceCliInputError('Provide at least one --user');
			const checkDateFrom = feishuRequired(context.options, 'from');
			const checkDateTo = feishuRequired(context.options, 'to');
			const ignoreInvalidUsers = feishuFlag(context.options, 'ignore-invalid-users');
			const includeTerminatedUser = feishuFlag(context.options, 'include-terminated');
			const needOvertimeResult = feishuFlag(context.options, 'need-overtime');
			return { employeeType, userIds, checkDateFrom, checkDateTo, ignoreInvalidUsers, includeTerminatedUser, needOvertimeResult };
		},
	}),
};

export const feishuAttendanceCommands = [
	feishuAttendanceGeneratedCommands.queryAttendanceUserTasks,
];
