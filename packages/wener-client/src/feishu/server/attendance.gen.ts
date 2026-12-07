// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { type FeishuCallOptions, type FeishuRecord } from './types';

export class FeishuAttendanceApi extends FeishuApiBase {
	#json(
		method: string,
		template: string,
		params: Record<string, string>,
		query: Record<string, string | number | boolean | undefined>,
		json: unknown,
		options: FeishuCallOptions,
	) {
		return this.transport.json(
			{
				method,
				...feishuRoute(template, params),
				query,
				...(json === undefined ? {} : { json }),
			},
			options,
		);
	}

	/** `POST attendance/v1/user_tasks/query`. */
	queryAttendanceUserTasks(params: { employeeType: string; ignoreInvalidUsers?: boolean; includeTerminatedUser?: boolean; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'attendance/v1/user_tasks/query', {}, { employee_type: params.employeeType, ignore_invalid_users: params.ignoreInvalidUsers, include_terminated_user: params.includeTerminatedUser }, params.body, options);
	}
}
