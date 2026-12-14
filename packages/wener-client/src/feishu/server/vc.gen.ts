// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { recordPage, withRecord } from './response';
import { type FeishuCallOptions, type FeishuRecord, type FeishuUserIdType } from './types';

export class FeishuVcApi extends FeishuApiBase {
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

	/** `GET vc/v1/meetings/{meeting_id}`. */
	async getVcMeeting(params: { meetingId: string; withParticipants?: boolean; withMeetingAbility?: boolean; userIdType?: FeishuUserIdType; queryMode?: number }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'vc/v1/meetings/{meeting_id}', { meeting_id: params.meetingId }, { with_participants: params.withParticipants, with_meeting_ability: params.withMeetingAbility, user_id_type: params.userIdType ?? 'open_id', query_mode: params.queryMode }, undefined, options);
		return withRecord(data, 'meeting');
	}

	/** `POST vc/v1/meetings/search`. */
	async searchVcMeetings(params: { pageSize?: number; pageToken?: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'vc/v1/meetings/search', {}, { page_size: params.pageSize, page_token: params.pageToken }, params.body, options);
		return recordPage(data, 'items');
	}

	/** `GET vc/v1/meetings/{meeting_id}/recording`. */
	getVcMeetingRecording(params: { meetingId: string }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'vc/v1/meetings/{meeting_id}/recording', { meeting_id: params.meetingId }, {}, undefined, options);
	}

	/** `GET vc/v1/bots/user_active_meeting`. */
	listVcActiveMeetings(params: { userId?: string } = {}, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'vc/v1/bots/user_active_meeting', {}, { user_id: params.userId }, undefined, options);
	}

	/** `GET vc/v1/bots/events`. */
	async listVcMeetingEvents(params: { meetingId: string; pageSize?: number; pageToken?: string; startTime?: string; endTime?: string }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'vc/v1/bots/events', {}, { meeting_id: params.meetingId, page_size: params.pageSize, page_token: params.pageToken, start_time: params.startTime, end_time: params.endTime }, undefined, options);
		return recordPage(data, 'events');
	}

	/** `POST vc/v1/bots/join`. */
	joinVcMeeting(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'vc/v1/bots/join', {}, {}, params.body, options);
	}

	/** `POST vc/v1/bots/invite`. */
	inviteVcMeeting(params: { userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'vc/v1/bots/invite', {}, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
	}

	/** `POST vc/v1/bots/leave`. */
	leaveVcMeeting(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'vc/v1/bots/leave', {}, {}, params.body, options);
	}

	/** `POST vc/v1/bots/end`. */
	endVcMeeting(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'vc/v1/bots/end', {}, {}, params.body, options);
	}

	/** `POST vc/v1/bots/message`. */
	sendVcMeetingMessage(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'vc/v1/bots/message', {}, {}, params.body, options);
	}

	/** `POST vc/v1/bots/countdown`. */
	controlVcMeetingCountdown(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'vc/v1/bots/countdown', {}, {}, params.body, options);
	}

	/** `GET vc/v1/reserves/{reserve_id}`. */
	getVcReserve(params: { reserveId: string; userIdType?: FeishuUserIdType }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'vc/v1/reserves/{reserve_id}', { reserve_id: params.reserveId }, { user_id_type: params.userIdType ?? 'open_id' }, undefined, options);
	}

	/** `POST vc/v1/reserves/apply`. */
	createVcReserve(params: { userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'vc/v1/reserves/apply', {}, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
	}

	/** `PUT vc/v1/reserves/{reserve_id}`. */
	updateVcReserve(params: { reserveId: string; userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('PUT', 'vc/v1/reserves/{reserve_id}', { reserve_id: params.reserveId }, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
	}

	/** `DELETE vc/v1/reserves/{reserve_id}`. */
	deleteVcReserve(params: { reserveId: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'vc/v1/reserves/{reserve_id}', { reserve_id: params.reserveId }, {}, undefined, options);
	}
}
