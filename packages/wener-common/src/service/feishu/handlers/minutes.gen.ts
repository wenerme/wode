// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { feishuSpecTransforms } from '../spec-runtime';
import type { FeishuHandlers } from './types';

export const feishuMinutesHandlers: FeishuHandlers<'getMinute' | 'getMinuteArtifacts' | 'getMinuteStatistics' | 'getMinuteMedia' | 'searchMinutes' | 'uploadMinute' | 'updateMinute' | 'applyMinutePermission' | 'updateMinuteSummary' | 'updateMinuteTodos' | 'replaceMinuteSpeaker' | 'replaceMinuteWords'> = {
	getMinute: (client, input, { call }) => client.minutes.getMinute({ minuteToken: input.minuteToken, userIdType: input.userIdType }, call),
	getMinuteArtifacts: (client, input, { call }) => client.minutes.getMinuteArtifacts({ minuteToken: input.minuteToken }, call),
	getMinuteStatistics: (client, input, { call }) => client.minutes.getMinuteStatistics({ minuteToken: input.minuteToken, userIdType: input.userIdType }, call),
	getMinuteMedia: (client, input, { call }) => client.minutes.getMinuteMedia({ minuteToken: input.minuteToken }, call),
	searchMinutes(client, input, { call }) {
		const _val0 = (input.startTime !== undefined || input.endTime !== undefined) ? feishuSpecTransforms.taskTimeRange({ from: input.startTime, to: input.endTime }) : undefined;
		const _obj1 = {
			...(input.ownerIds === undefined ? {} : { owner_ids: input.ownerIds }),
			...(input.participantIds === undefined ? {} : { participant_ids: input.participantIds }),
			...(_val0 !== undefined && (!Array.isArray(_val0) || _val0.length) ? { create_time: _val0 } : {}),
		};
		const body = {
			...(input.query === undefined ? {} : { query: input.query }),
			sorter: 'create_time_desc',
			...(Object.keys(_obj1).length ? { filter: _obj1 } : {}),
		};
		return client.minutes.searchMinutes({ pageSize: input.pageSize, pageToken: input.pageToken, body }, call);
	},
	uploadMinute(client, input, { call }) {
		const body = {
			...(input.fileToken === undefined ? {} : { file_token: input.fileToken }),
		};
		return client.minutes.uploadMinute({ body }, call);
	},
	updateMinute(client, input, { call }) {
		const body = {
			...(input.topic === undefined ? {} : { topic: input.topic }),
		};
		return client.minutes.updateMinute({ minuteToken: input.minuteToken, body }, call);
	},
	applyMinutePermission(client, input, { call }) {
		const body = {
			...(input.perm === undefined ? {} : { perm: input.perm }),
		};
		return client.minutes.applyMinutePermission({ minuteToken: input.minuteToken, body }, call);
	},
	updateMinuteSummary(client, input, { call }) {
		const body = {
			...(input.summary === undefined ? {} : { summary: input.summary }),
		};
		return client.minutes.updateMinuteSummary({ minuteToken: input.minuteToken, body }, call);
	},
	updateMinuteTodos(client, input, { call }) {
		const body = {
			...(input.todoItems === undefined ? {} : { todo_items: feishuSpecTransforms.parseJson(input.todoItems) }),
		};
		return client.minutes.updateMinuteTodos({ minuteToken: input.minuteToken, body }, call);
	},
	replaceMinuteSpeaker(client, input, { call }) {
		const body = {
			...(input.toUserId === undefined ? {} : { to_user_id: input.toUserId }),
			...(input.fromSpeakerId === undefined ? {} : { from_speaker_id: input.fromSpeakerId }),
			...(input.fromUserId === undefined ? {} : { from_user_id: input.fromUserId }),
		};
		return client.minutes.replaceMinuteSpeaker({ minuteToken: input.minuteToken, userIdType: input.userIdType, body }, call);
	},
	replaceMinuteWords(client, input, { call }) {
		const body = {
			...(input.replaceWords === undefined ? {} : { replace_words: feishuSpecTransforms.parseJson(input.replaceWords) }),
		};
		return client.minutes.replaceMinuteWords({ minuteToken: input.minuteToken, body }, call);
	},
};
