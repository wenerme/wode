// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { recordPage, withRecord } from './response';
import { type FeishuCallOptions, type FeishuRecord, type FeishuUserIdType } from './types';

export class FeishuMinutesApi extends FeishuApiBase {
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

	/** `GET minutes/v1/minutes/{minute_token}`. */
	async getMinute(params: { minuteToken: string; userIdType?: FeishuUserIdType }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'minutes/v1/minutes/{minute_token}', { minute_token: params.minuteToken }, { user_id_type: params.userIdType ?? 'open_id' }, undefined, options);
		return withRecord(data, 'minute');
	}

	/** `GET minutes/v1/minutes/{minute_token}/artifacts`. */
	getMinuteArtifacts(params: { minuteToken: string }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'minutes/v1/minutes/{minute_token}/artifacts', { minute_token: params.minuteToken }, {}, undefined, options);
	}

	/** `GET minutes/v1/minutes/{minute_token}/statistics`. */
	getMinuteStatistics(params: { minuteToken: string; userIdType?: FeishuUserIdType }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'minutes/v1/minutes/{minute_token}/statistics', { minute_token: params.minuteToken }, { user_id_type: params.userIdType ?? 'open_id' }, undefined, options);
	}

	/** `GET minutes/v1/minutes/{minute_token}/media`. */
	getMinuteMedia(params: { minuteToken: string }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'minutes/v1/minutes/{minute_token}/media', { minute_token: params.minuteToken }, {}, undefined, options);
	}

	/** `POST minutes/v1/minutes/search`. */
	async searchMinutes(params: { pageSize?: number; pageToken?: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'minutes/v1/minutes/search', {}, { page_size: params.pageSize, page_token: params.pageToken }, params.body, options);
		return recordPage(data, 'items');
	}

	/** `POST minutes/v1/minutes/upload`. */
	uploadMinute(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'minutes/v1/minutes/upload', {}, {}, params.body, options);
	}

	/** `PATCH minutes/v1/minutes/{minute_token}`. */
	updateMinute(params: { minuteToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('PATCH', 'minutes/v1/minutes/{minute_token}', { minute_token: params.minuteToken }, {}, params.body, options);
	}

	/** `POST minutes/v1/minutes/{minute_token}/permissions/apply`. */
	applyMinutePermission(params: { minuteToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'minutes/v1/minutes/{minute_token}/permissions/apply', { minute_token: params.minuteToken }, {}, params.body, options);
	}

	/** `PUT minutes/v1/minutes/{minute_token}/summary`. */
	updateMinuteSummary(params: { minuteToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('PUT', 'minutes/v1/minutes/{minute_token}/summary', { minute_token: params.minuteToken }, {}, params.body, options);
	}

	/** `POST minutes/v1/minutes/{minute_token}/todo`. */
	updateMinuteTodos(params: { minuteToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'minutes/v1/minutes/{minute_token}/todo', { minute_token: params.minuteToken }, {}, params.body, options);
	}

	/** `PUT minutes/v1/minutes/{minute_token}/transcript/speaker`. */
	replaceMinuteSpeaker(params: { minuteToken: string; userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('PUT', 'minutes/v1/minutes/{minute_token}/transcript/speaker', { minute_token: params.minuteToken }, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
	}

	/** `PUT minutes/v1/minutes/{minute_token}/transcript/word`. */
	replaceMinuteWords(params: { minuteToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('PUT', 'minutes/v1/minutes/{minute_token}/transcript/word', { minute_token: params.minuteToken }, {}, params.body, options);
	}
}
