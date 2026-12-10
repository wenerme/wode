// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { serviceCliString, serviceCliStrings } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuCliTaskTime } from './spec-runtime';
import { feishuCommand } from './command';
import { feishuArg, feishuOptions, feishuPageInput, feishuReadText, feishuRequired, feishuUserIdType } from './input';

export const feishuMinutesGeneratedCommands = {
	getMinute: feishuCommand('getMinute', {
		group: 'minutes',
		name: 'get',
		argument: 'minute-token',
		description: 'Get metadata of a Feishu minute',
		examples: [
			{ command: 'woctl feishu minutes get obcnq3b9jl72l83w4f149w9c' },
		],
		options: [
			feishuOptions.userIdType,
		],
		input(context) {
			const minuteToken = feishuArg(context.args, 0, 'Minute token');
			return { minuteToken, userIdType: feishuUserIdType(context.options) };
		},
	}),
	getMinuteArtifacts: feishuCommand('getMinuteArtifacts', {
		group: 'minutes',
		name: 'transcript',
		argument: 'minute-token',
		description: 'Get summary, todos, chapters, keywords and transcript of a minute',
		examples: [
			{ command: 'woctl feishu minutes transcript obcnq3b9jl72l83w4f149w9c' },
		],
		input(context) {
			const minuteToken = feishuArg(context.args, 0, 'Minute token');
			return { minuteToken };
		},
	}),
	getMinuteStatistics: feishuCommand('getMinuteStatistics', {
		group: 'minutes',
		name: 'statistics',
		argument: 'minute-token',
		description: 'Get view statistics of a Feishu minute',
		examples: [
			{ command: 'woctl feishu minutes statistics obcnq3b9jl72l83w4f149w9c' },
		],
		options: [
			feishuOptions.userIdType,
		],
		input(context) {
			const minuteToken = feishuArg(context.args, 0, 'Minute token');
			return { minuteToken, userIdType: feishuUserIdType(context.options) };
		},
	}),
	getMinuteMedia: feishuCommand('getMinuteMedia', {
		group: 'minutes',
		name: 'media',
		argument: 'minute-token',
		description: 'Get media download URL metadata for a minute (streaming download not included)',
		examples: [
			{ command: 'woctl feishu minutes media obcnq3b9jl72l83w4f149w9c' },
		],
		input(context) {
			const minuteToken = feishuArg(context.args, 0, 'Minute token');
			return { minuteToken };
		},
	}),
	searchMinutes: feishuCommand('searchMinutes', {
		pagination: {},
		group: 'minutes',
		name: 'search',
		description: 'Search Feishu minutes',
		examples: [
			{ command: 'woctl feishu minutes search --query "weekly sync"' },
		],
		options: [
			{ name: 'query', description: 'Search keyword (up to 50 chars)' },
			{ name: 'owner-id', description: 'Filter by owner open_id; repeat for each', repeatable: true },
			{ name: 'participant-id', description: 'Filter by participant open_id; repeat for each', repeatable: true },
			{ name: 'start', description: 'Start time (RFC 3339, YYYY-MM-DD, or epoch)' },
			{ name: 'end', description: 'End time (RFC 3339, YYYY-MM-DD, or epoch)' },
			...feishuOptions.page(30),
		],
		input(context) {
			const query = serviceCliString(context.options, 'query');
			const ownerIds = serviceCliStrings(context.options, 'owner-id');
			const participantIds = serviceCliStrings(context.options, 'participant-id');
			const startTime = feishuCliTaskTime(context.options, 'start');
			const endTime = feishuCliTaskTime(context.options, 'end');
			if (query === undefined && ownerIds === undefined && participantIds === undefined && startTime === undefined && endTime === undefined) throw new ServiceCliInputError('Provide at least one search filter');
			return { query, ownerIds, participantIds, startTime, endTime, ...feishuPageInput(context.options, 30) };
		},
	}),
	uploadMinute: feishuCommand('uploadMinute', {
		group: 'minutes',
		name: 'upload',
		description: 'Generate a minute from a Drive file token (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user minutes upload --file-token boxcn_xxx --yes' },
		],
		options: [
			{ name: 'file-token', description: 'Drive file token of audio/video media' },
		],
		input(context) {
			const fileToken = feishuRequired(context.options, 'file-token');
			return { fileToken };
		},
	}),
	updateMinute: feishuCommand('updateMinute', {
		group: 'minutes',
		name: 'update',
		argument: 'minute-token',
		description: 'Update the topic of a minute (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user minutes update obcnq3b9jl72l83w4f149w9c --topic "Q4 Review" --yes' },
		],
		options: [
			{ name: 'topic', description: 'New minute topic' },
		],
		input(context) {
			const minuteToken = feishuArg(context.args, 0, 'Minute token');
			const topic = feishuRequired(context.options, 'topic');
			return { minuteToken, topic };
		},
	}),
	applyMinutePermission: feishuCommand('applyMinutePermission', {
		group: 'minutes',
		name: 'apply-permission',
		argument: 'minute-token',
		description: 'Apply for view or edit permission on a minute',
		examples: [
			{ command: 'woctl feishu minutes apply-permission obcnq3b9jl72l83w4f149w9c --perm view --yes' },
		],
		options: [
			{ name: 'perm', description: 'Requested permission: view or edit' },
		],
		input(context) {
			const minuteToken = feishuArg(context.args, 0, 'Minute token');
			const perm = feishuRequired(context.options, 'perm');
			return { minuteToken, perm };
		},
	}),
	updateMinuteSummary: feishuCommand('updateMinuteSummary', {
		group: 'minutes',
		name: 'summary',
		argument: 'minute-token',
		description: 'Replace the entire AI summary of a minute in place (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user minutes summary obcnq3b9jl72l83w4f149w9c --summary @summary.md --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'summary', description: 'Summary Markdown text, @file or -' },
		],
		async input(context) {
			const minuteToken = feishuArg(context.args, 0, 'Minute token');
			const _raw_summary = serviceCliString(context.options, 'summary');
			if (_raw_summary === undefined) throw new ServiceCliInputError('--summary is required');
			const summary = await feishuReadText(context, _raw_summary, 'Feishu summary', 65536);
			return { minuteToken, summary };
		},
	}),
	updateMinuteTodos: feishuCommand('updateMinuteTodos', {
		group: 'minutes',
		name: 'todo',
		argument: 'minute-token',
		description: 'Create, update or delete todo items on a minute (supports delete; requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user minutes todo obcnq3b9jl72l83w4f149w9c --items \'[{"operation":"create","content":"Follow up"}]\' --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'items', description: 'Todo operations JSON array, @file or -' },
		],
		async input(context) {
			const minuteToken = feishuArg(context.args, 0, 'Minute token');
			const _raw_todoItems = serviceCliString(context.options, 'items');
			if (_raw_todoItems === undefined) throw new ServiceCliInputError('--items is required');
			const todoItems = await feishuReadText(context, _raw_todoItems, 'Feishu items', 16384);
			return { minuteToken, todoItems };
		},
	}),
	replaceMinuteSpeaker: feishuCommand('replaceMinuteSpeaker', {
		group: 'minutes',
		name: 'speaker-replace',
		argument: 'minute-token',
		description: 'Replace a speaker in a minute transcript (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user minutes speaker-replace obcnq3b9jl72l83w4f149w9c --from-speaker-id sp_1 --to-user ou_xxx --yes' },
		],
		options: [
			{ name: 'to-user', description: 'Replacement user ID' },
			{ name: 'from-speaker-id', description: 'Original speaker ID' },
			{ name: 'from-user-id', description: 'Original user ID' },
			feishuOptions.userIdType,
		],
		input(context) {
			const minuteToken = feishuArg(context.args, 0, 'Minute token');
			const toUserId = feishuRequired(context.options, 'to-user');
			const fromSpeakerId = serviceCliString(context.options, 'from-speaker-id');
			const fromUserId = serviceCliString(context.options, 'from-user-id');
			if (fromSpeakerId === undefined && fromUserId === undefined) throw new ServiceCliInputError('Provide --from-speaker-id or --from-user-id');
			return { minuteToken, toUserId, fromSpeakerId, fromUserId, userIdType: feishuUserIdType(context.options) };
		},
	}),
	replaceMinuteWords: feishuCommand('replaceMinuteWords', {
		group: 'minutes',
		name: 'word-replace',
		argument: 'minute-token',
		description: 'Batch replace transcript words in a minute (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user minutes word-replace obcnq3b9jl72l83w4f149w9c --words \'[{"source_word":"foo","target_word":"bar"}]\' --yes' },
		],
		options: [
			{ name: 'words', description: 'JSON array of {source_word, target_word} pairs, @file or -' },
		],
		async input(context) {
			const minuteToken = feishuArg(context.args, 0, 'Minute token');
			const _raw_replaceWords = serviceCliString(context.options, 'words');
			if (_raw_replaceWords === undefined) throw new ServiceCliInputError('--words is required');
			const replaceWords = await feishuReadText(context, _raw_replaceWords, 'Feishu words', 16384);
			return { minuteToken, replaceWords };
		},
	}),
};

export const feishuMinutesCommands = [
	feishuMinutesGeneratedCommands.getMinute,
	feishuMinutesGeneratedCommands.getMinuteArtifacts,
	feishuMinutesGeneratedCommands.getMinuteStatistics,
	feishuMinutesGeneratedCommands.getMinuteMedia,
	feishuMinutesGeneratedCommands.searchMinutes,
	feishuMinutesGeneratedCommands.uploadMinute,
	feishuMinutesGeneratedCommands.updateMinute,
	feishuMinutesGeneratedCommands.applyMinutePermission,
	feishuMinutesGeneratedCommands.updateMinuteSummary,
	feishuMinutesGeneratedCommands.updateMinuteTodos,
	feishuMinutesGeneratedCommands.replaceMinuteSpeaker,
	feishuMinutesGeneratedCommands.replaceMinuteWords,
];
