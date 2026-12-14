// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { serviceCliString, serviceCliStrings } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuCliJsonObject } from './spec-runtime';
import { feishuCommand } from './command';
import { feishuArg, feishuEnum, feishuInteger, feishuOptions, feishuPageInput, feishuReadText, feishuRequired, feishuUserIdType } from './input';
import { feishuCliTable } from './output';

export const feishuOkrGeneratedCommands = {
	listOkrCategories: feishuCommand('listOkrCategories', {
		pagination: {},
		group: 'okr category',
		name: 'list',
		description: 'List OKR categories',
		examples: [
			{ command: 'woctl feishu okr category list --owner-type user' },
		],
		options: [
			{ name: 'owner-type', description: 'Category owner type: user or department' },
			...feishuOptions.page(100),
		],
		table: feishuCliTable('okrCategories'),
		input(context) {
			const ownerType = feishuEnum(context.options, 'owner-type', ['user', 'department'] as const);
			return { ownerType, ...feishuPageInput(context.options, 100) };
		},
	}),
	listOkrCycles: feishuCommand('listOkrCycles', {
		pagination: {},
		group: 'okr period',
		name: 'list',
		description: 'List OKR cycles for a user',
		examples: [
			{ command: 'woctl feishu okr period list --user ou_xxx' },
		],
		options: [
			{ name: 'user', description: 'User ID in --user-id-type' },
			feishuOptions.userIdType,
			...feishuOptions.page(100),
		],
		table: feishuCliTable('okrCycles'),
		input(context) {
			const userId = feishuRequired(context.options, 'user');
			return { userId, userIdType: feishuUserIdType(context.options), ...feishuPageInput(context.options, 100) };
		},
	}),
	listOkrObjectives: feishuCommand('listOkrObjectives', {
		pagination: {},
		group: 'okr objective',
		name: 'list',
		argument: 'cycle-id',
		description: 'List objectives in an OKR cycle',
		examples: [
			{ command: 'woctl feishu okr objective list 7342342398472398471' },
		],
		options: [
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
			...feishuOptions.page(100),
		],
		table: feishuCliTable('okrObjectives'),
		input(context) {
			const cycleId = feishuArg(context.args, 0, 'Cycle ID');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			return { cycleId, departmentIdType, userIdType: feishuUserIdType(context.options), ...feishuPageInput(context.options, 100) };
		},
	}),
	getOkrObjective: feishuCommand('getOkrObjective', {
		group: 'okr objective',
		name: 'get',
		argument: 'objective-id',
		description: 'Get an OKR objective by ID',
		examples: [
			{ command: 'woctl feishu okr objective get 7342342398472398473' },
		],
		options: [
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('okrObjective'),
		input(context) {
			const objectiveId = feishuArg(context.args, 0, 'Objective ID');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			return { objectiveId, departmentIdType, userIdType: feishuUserIdType(context.options) };
		},
	}),
	createOkrObjective: feishuCommand('createOkrObjective', {
		group: 'okr objective',
		name: 'create',
		argument: 'cycle-id',
		description: 'Create an OKR objective in a cycle',
		examples: [
			{ command: 'woctl feishu okr objective create 7342342398472398471 --content "Ship v2" --yes' },
		],
		options: [
			{ name: 'content', description: 'Objective content (plain text or ContentBlock JSON, @file or -)' },
			{ name: 'notes', description: 'Objective notes (plain text or ContentBlock JSON, @file or -)' },
			{ name: 'deadline', description: 'Deadline timestamp (epoch seconds or milliseconds)' },
			{ name: 'weight', description: 'Objective weight in [0, 1]' },
			{ name: 'category-id', description: 'Category ID' },
			{ name: 'score', description: 'Objective score in [0, 1]' },
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
		],
		async input(context) {
			const cycleId = feishuArg(context.args, 0, 'Cycle ID');
			const deadline = serviceCliString(context.options, 'deadline');
			const weight = serviceCliString(context.options, 'weight');
			const categoryId = serviceCliString(context.options, 'category-id');
			const score = serviceCliString(context.options, 'score');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			const _raw_content = serviceCliString(context.options, 'content');
			const _raw_notes = serviceCliString(context.options, 'notes');
			const content = _raw_content === undefined ? undefined : await feishuReadText(context, _raw_content, 'Feishu content', 16384);
			const notes = _raw_notes === undefined ? undefined : await feishuReadText(context, _raw_notes, 'Feishu notes', 16384);
			return { cycleId, deadline, weight, categoryId, score, departmentIdType, content, notes, userIdType: feishuUserIdType(context.options) };
		},
	}),
	updateOkrObjective: feishuCommand('updateOkrObjective', {
		group: 'okr objective',
		name: 'update',
		argument: 'objective-id',
		description: 'Update an OKR objective',
		examples: [
			{ command: 'woctl feishu okr objective update 7342342398472398473 --score 0.8 --yes' },
		],
		options: [
			{ name: 'content', description: 'Objective content (plain text or ContentBlock JSON, @file or -)' },
			{ name: 'notes', description: 'Objective notes (plain text or ContentBlock JSON, @file or -)' },
			{ name: 'deadline', description: 'Deadline timestamp (epoch seconds or milliseconds)' },
			{ name: 'category-id', description: 'Category ID' },
			{ name: 'score', description: 'Objective score in [0, 1]' },
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('okrObjective'),
		async input(context) {
			const objectiveId = feishuArg(context.args, 0, 'Objective ID');
			const deadline = serviceCliString(context.options, 'deadline');
			const categoryId = serviceCliString(context.options, 'category-id');
			const score = serviceCliString(context.options, 'score');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			const _raw_content = serviceCliString(context.options, 'content');
			const _raw_notes = serviceCliString(context.options, 'notes');
			if (_raw_content === undefined && _raw_notes === undefined && deadline === undefined && categoryId === undefined && score === undefined) throw new ServiceCliInputError('Provide at least one field to update');
			const content = _raw_content === undefined ? undefined : await feishuReadText(context, _raw_content, 'Feishu content', 16384);
			const notes = _raw_notes === undefined ? undefined : await feishuReadText(context, _raw_notes, 'Feishu notes', 16384);
			return { objectiveId, deadline, categoryId, score, departmentIdType, content, notes, userIdType: feishuUserIdType(context.options) };
		},
	}),
	deleteOkrObjective: feishuCommand('deleteOkrObjective', {
		group: 'okr objective',
		name: 'delete',
		argument: 'objective-id',
		description: 'Delete an OKR objective permanently',
		examples: [
			{ command: 'woctl feishu okr objective delete 7342342398472398473 --yes --confirm-high-risk' },
		],
		input(context) {
			const objectiveId = feishuArg(context.args, 0, 'Objective ID');
			return { objectiveId };
		},
	}),
	reorderOkrObjectives: feishuCommand('reorderOkrObjectives', {
		group: 'okr objective',
		name: 'reorder',
		argument: 'cycle-id',
		description: 'Reorder objectives in an OKR cycle',
		examples: [
			{ command: 'woctl feishu okr objective reorder 7342342398472398471 --objective-id 1 --objective-id 2 --yes' },
		],
		options: [
			{ name: 'objective-id', description: 'Objective ID in desired order; repeat for each', repeatable: true },
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('okrObjectives'),
		input(context) {
			const cycleId = feishuArg(context.args, 0, 'Cycle ID');
			const objectiveIds = serviceCliStrings(context.options, 'objective-id');
			if (!objectiveIds?.length) throw new ServiceCliInputError('Provide at least one --objective-id');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			return { cycleId, objectiveIds, departmentIdType, userIdType: feishuUserIdType(context.options) };
		},
	}),
	updateOkrObjectiveWeights: feishuCommand('updateOkrObjectiveWeights', {
		group: 'okr objective',
		name: 'weight',
		argument: 'cycle-id',
		description: 'Update objective weights in an OKR cycle',
		examples: [
			{ command: 'woctl feishu okr objective weight 7342342398472398471 --weights \'[{"objective_id":"1","weight":0.5}]\' --yes' },
		],
		options: [
			{ name: 'weights', description: 'JSON array of {objective_id, weight} entries, @file or -' },
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('okrObjectives'),
		async input(context) {
			const cycleId = feishuArg(context.args, 0, 'Cycle ID');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			const _raw_weights = serviceCliString(context.options, 'weights');
			if (_raw_weights === undefined) throw new ServiceCliInputError('--weights is required');
			const weights = await feishuReadText(context, _raw_weights, 'Feishu weights', 16384);
			return { cycleId, departmentIdType, weights, userIdType: feishuUserIdType(context.options) };
		},
	}),
	listOkrKeyResults: feishuCommand('listOkrKeyResults', {
		pagination: {},
		group: 'okr kr',
		name: 'list',
		argument: 'objective-id',
		description: 'List key results under an OKR objective',
		examples: [
			{ command: 'woctl feishu okr kr list 7342342398472398473' },
		],
		options: [
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
			...feishuOptions.page(100),
		],
		table: feishuCliTable('okrKeyResults'),
		input(context) {
			const objectiveId = feishuArg(context.args, 0, 'Objective ID');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			return { objectiveId, departmentIdType, userIdType: feishuUserIdType(context.options), ...feishuPageInput(context.options, 100) };
		},
	}),
	getOkrKeyResult: feishuCommand('getOkrKeyResult', {
		group: 'okr kr',
		name: 'get',
		argument: 'key-result-id',
		description: 'Get an OKR key result by ID',
		examples: [
			{ command: 'woctl feishu okr kr get 7342342398472398474' },
		],
		options: [
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('okrKeyResult'),
		input(context) {
			const keyResultId = feishuArg(context.args, 0, 'Key Result ID');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			return { keyResultId, departmentIdType, userIdType: feishuUserIdType(context.options) };
		},
	}),
	createOkrKeyResult: feishuCommand('createOkrKeyResult', {
		group: 'okr kr',
		name: 'create',
		argument: 'objective-id',
		description: 'Create a key result under an OKR objective',
		examples: [
			{ command: 'woctl feishu okr kr create 7342342398472398473 --content "Reach 99% uptime" --yes' },
		],
		options: [
			{ name: 'content', description: 'Key result content (plain text or ContentBlock JSON, @file or -)' },
			{ name: 'deadline', description: 'Deadline timestamp (epoch seconds or milliseconds)' },
			{ name: 'score', description: 'Key result score in [0, 1]' },
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
		],
		async input(context) {
			const objectiveId = feishuArg(context.args, 0, 'Objective ID');
			const deadline = serviceCliString(context.options, 'deadline');
			const score = serviceCliString(context.options, 'score');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			const _raw_content = serviceCliString(context.options, 'content');
			const content = _raw_content === undefined ? undefined : await feishuReadText(context, _raw_content, 'Feishu content', 16384);
			return { objectiveId, deadline, score, departmentIdType, content, userIdType: feishuUserIdType(context.options) };
		},
	}),
	updateOkrKeyResult: feishuCommand('updateOkrKeyResult', {
		group: 'okr kr',
		name: 'update',
		argument: 'key-result-id',
		description: 'Update an OKR key result',
		examples: [
			{ command: 'woctl feishu okr kr update 7342342398472398474 --score 0.9 --yes' },
		],
		options: [
			{ name: 'content', description: 'Key result content (plain text or ContentBlock JSON, @file or -)' },
			{ name: 'deadline', description: 'Deadline timestamp (epoch seconds or milliseconds)' },
			{ name: 'score', description: 'Key result score in [0, 1]' },
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('okrKeyResult'),
		async input(context) {
			const keyResultId = feishuArg(context.args, 0, 'Key Result ID');
			const deadline = serviceCliString(context.options, 'deadline');
			const score = serviceCliString(context.options, 'score');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			const _raw_content = serviceCliString(context.options, 'content');
			if (_raw_content === undefined && deadline === undefined && score === undefined) throw new ServiceCliInputError('Provide at least one field to update');
			const content = _raw_content === undefined ? undefined : await feishuReadText(context, _raw_content, 'Feishu content', 16384);
			return { keyResultId, deadline, score, departmentIdType, content, userIdType: feishuUserIdType(context.options) };
		},
	}),
	deleteOkrKeyResult: feishuCommand('deleteOkrKeyResult', {
		group: 'okr kr',
		name: 'delete',
		argument: 'key-result-id',
		description: 'Delete an OKR key result permanently',
		examples: [
			{ command: 'woctl feishu okr kr delete 7342342398472398474 --yes --confirm-high-risk' },
		],
		input(context) {
			const keyResultId = feishuArg(context.args, 0, 'Key Result ID');
			return { keyResultId };
		},
	}),
	reorderOkrKeyResults: feishuCommand('reorderOkrKeyResults', {
		group: 'okr kr',
		name: 'reorder',
		argument: 'objective-id',
		description: 'Reorder key results under an OKR objective',
		examples: [
			{ command: 'woctl feishu okr kr reorder 7342342398472398473 --kr-id 1 --kr-id 2 --yes' },
		],
		options: [
			{ name: 'kr-id', description: 'Key result ID in desired order; repeat for each', repeatable: true },
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('okrKeyResults'),
		input(context) {
			const objectiveId = feishuArg(context.args, 0, 'Objective ID');
			const keyResultIds = serviceCliStrings(context.options, 'kr-id');
			if (!keyResultIds?.length) throw new ServiceCliInputError('Provide at least one --kr-id');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			return { objectiveId, keyResultIds, departmentIdType, userIdType: feishuUserIdType(context.options) };
		},
	}),
	updateOkrKeyResultWeights: feishuCommand('updateOkrKeyResultWeights', {
		group: 'okr kr',
		name: 'weight',
		argument: 'objective-id',
		description: 'Update key result weights under an OKR objective',
		examples: [
			{ command: 'woctl feishu okr kr weight 7342342398472398473 --weights \'[{"key_result_id":"1","weight":0.5}]\' --yes' },
		],
		options: [
			{ name: 'weights', description: 'JSON array of {key_result_id, weight} entries, @file or -' },
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('okrKeyResults'),
		async input(context) {
			const objectiveId = feishuArg(context.args, 0, 'Objective ID');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			const _raw_weights = serviceCliString(context.options, 'weights');
			if (_raw_weights === undefined) throw new ServiceCliInputError('--weights is required');
			const weights = await feishuReadText(context, _raw_weights, 'Feishu weights', 16384);
			return { objectiveId, departmentIdType, weights, userIdType: feishuUserIdType(context.options) };
		},
	}),
	listOkrObjectiveAlignments: feishuCommand('listOkrObjectiveAlignments', {
		pagination: {},
		group: 'okr alignment',
		name: 'list',
		argument: 'objective-id',
		description: 'List alignments of an OKR objective',
		examples: [
			{ command: 'woctl feishu okr alignment list 7342342398472398473 --align-type aligned' },
		],
		options: [
			{ name: 'align-type', description: 'Alignment direction: aligned or aligning' },
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
			...feishuOptions.page(100),
		],
		table: feishuCliTable('okrAlignments'),
		input(context) {
			const objectiveId = feishuArg(context.args, 0, 'Objective ID');
			const alignType = feishuEnum(context.options, 'align-type', ['aligned', 'aligning'] as const);
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			return { objectiveId, alignType, departmentIdType, userIdType: feishuUserIdType(context.options), ...feishuPageInput(context.options, 100) };
		},
	}),
	getOkrAlignment: feishuCommand('getOkrAlignment', {
		group: 'okr alignment',
		name: 'get',
		argument: 'alignment-id',
		description: 'Get an OKR alignment by ID',
		examples: [
			{ command: 'woctl feishu okr alignment get 7342342398472398475' },
		],
		options: [
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('okrAlignment'),
		input(context) {
			const alignmentId = feishuArg(context.args, 0, 'Alignment ID');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			return { alignmentId, departmentIdType, userIdType: feishuUserIdType(context.options) };
		},
	}),
	createOkrAlignment: feishuCommand('createOkrAlignment', {
		group: 'okr alignment',
		name: 'create',
		argument: 'objective-id',
		description: 'Align an OKR objective to another objective',
		examples: [
			{ command: 'woctl feishu okr alignment create 7342342398472398473 --to 7342342398472398499 --yes' },
		],
		options: [
			{ name: 'to', description: 'Target objective ID to align to' },
		],
		input(context) {
			const objectiveId = feishuArg(context.args, 0, 'Objective ID');
			const toObjectiveId = feishuRequired(context.options, 'to');
			return { objectiveId, toObjectiveId };
		},
	}),
	deleteOkrAlignment: feishuCommand('deleteOkrAlignment', {
		group: 'okr alignment',
		name: 'delete',
		argument: 'alignment-id',
		description: 'Delete an OKR alignment permanently',
		examples: [
			{ command: 'woctl feishu okr alignment delete 7342342398472398475 --yes --confirm-high-risk' },
		],
		input(context) {
			const alignmentId = feishuArg(context.args, 0, 'Alignment ID');
			return { alignmentId };
		},
	}),
	listOkrObjectiveIndicators: feishuCommand('listOkrObjectiveIndicators', {
		group: 'okr objective',
		name: 'indicators',
		argument: 'objective-id',
		description: 'List indicators of an OKR objective',
		examples: [
			{ command: 'woctl feishu okr objective indicators 7342342398472398473' },
		],
		options: [
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
		],
		input(context) {
			const objectiveId = feishuArg(context.args, 0, 'Objective ID');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			return { objectiveId, departmentIdType, userIdType: feishuUserIdType(context.options) };
		},
	}),
	listOkrKeyResultIndicators: feishuCommand('listOkrKeyResultIndicators', {
		group: 'okr kr',
		name: 'indicators',
		argument: 'key-result-id',
		description: 'List indicators of an OKR key result',
		examples: [
			{ command: 'woctl feishu okr kr indicators 7342342398472398474' },
		],
		options: [
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
		],
		input(context) {
			const keyResultId = feishuArg(context.args, 0, 'Key Result ID');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			return { keyResultId, departmentIdType, userIdType: feishuUserIdType(context.options) };
		},
	}),
	updateOkrIndicator: feishuCommand('updateOkrIndicator', {
		group: 'okr indicator',
		name: 'update',
		argument: 'indicator-id',
		description: 'Update an OKR indicator',
		examples: [
			{ command: 'woctl feishu okr indicator update 7342342398472398476 --current-value 75 --yes' },
		],
		options: [
			{ name: 'current-value', description: 'Current numeric value' },
			{ name: 'start-value', description: 'Start numeric value' },
			{ name: 'target-value', description: 'Target numeric value' },
			{ name: 'status', description: 'Indicator status (-1..2)' },
			{ name: 'current-calc-type', description: 'Current value calculate type (0..2)' },
			{ name: 'status-calc-type', description: 'Status calculate type (0..2)' },
			{ name: 'unit', description: 'Unit JSON object, @file or -' },
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
		],
		async input(context) {
			const indicatorId = feishuArg(context.args, 0, 'Indicator ID');
			const currentValue = serviceCliString(context.options, 'current-value');
			const startValue = serviceCliString(context.options, 'start-value');
			const targetValue = serviceCliString(context.options, 'target-value');
			const indicatorStatus = feishuInteger(context.options, 'status', -1, 2);
			const currentValueCalculateType = feishuInteger(context.options, 'current-calc-type', 0, 2);
			const statusCalculateType = feishuInteger(context.options, 'status-calc-type', 0, 2);
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			const _raw_unit = serviceCliString(context.options, 'unit');
			if (currentValue === undefined && startValue === undefined && targetValue === undefined && indicatorStatus === undefined && currentValueCalculateType === undefined && statusCalculateType === undefined && _raw_unit === undefined) throw new ServiceCliInputError('Provide at least one indicator field to update');
			const unit = _raw_unit === undefined ? undefined : await feishuCliJsonObject(context, _raw_unit, 'unit', 1048576);
			return { indicatorId, currentValue, startValue, targetValue, indicatorStatus, currentValueCalculateType, statusCalculateType, departmentIdType, unit, userIdType: feishuUserIdType(context.options) };
		},
	}),
	listOkrObjectiveProgresses: feishuCommand('listOkrObjectiveProgresses', {
		pagination: {},
		group: 'okr progress',
		name: 'list-objective',
		argument: 'objective-id',
		description: 'List progress records for an OKR objective',
		examples: [
			{ command: 'woctl feishu okr progress list-objective 7342342398472398473' },
		],
		options: [
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
			...feishuOptions.page(100),
		],
		table: feishuCliTable('okrProgresses'),
		input(context) {
			const objectiveId = feishuArg(context.args, 0, 'Objective ID');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			return { objectiveId, departmentIdType, userIdType: feishuUserIdType(context.options), ...feishuPageInput(context.options, 100) };
		},
	}),
	listOkrKeyResultProgresses: feishuCommand('listOkrKeyResultProgresses', {
		pagination: {},
		group: 'okr progress',
		name: 'list-kr',
		argument: 'key-result-id',
		description: 'List progress records for an OKR key result',
		examples: [
			{ command: 'woctl feishu okr progress list-kr 7342342398472398474' },
		],
		options: [
			{ name: 'department-id-type', description: 'Department ID type: department_id or open_department_id' },
			feishuOptions.userIdType,
			...feishuOptions.page(100),
		],
		table: feishuCliTable('okrProgresses'),
		input(context) {
			const keyResultId = feishuArg(context.args, 0, 'Key Result ID');
			const departmentIdType = feishuEnum(context.options, 'department-id-type', ['department_id', 'open_department_id'] as const);
			return { keyResultId, departmentIdType, userIdType: feishuUserIdType(context.options), ...feishuPageInput(context.options, 100) };
		},
	}),
	getOkrProgress: feishuCommand('getOkrProgress', {
		group: 'okr progress',
		name: 'get',
		argument: 'progress-id',
		description: 'Get an OKR progress record by ID',
		examples: [
			{ command: 'woctl feishu okr progress get 7342342398472398477' },
		],
		options: [
			feishuOptions.userIdType,
		],
		input(context) {
			const progressId = feishuArg(context.args, 0, 'Progress ID');
			return { progressId, userIdType: feishuUserIdType(context.options) };
		},
	}),
	createOkrProgress: feishuCommand('createOkrProgress', {
		group: 'okr progress',
		name: 'create',
		description: 'Create an OKR progress record',
		examples: [
			{ command: 'woctl feishu okr progress create --target-type objective --target-id 7342342398472398473 --content "Milestone reached" --percent 60 --status normal --yes' },
		],
		options: [
			{ name: 'target-id', description: 'Target objective or key result ID' },
			{ name: 'target-type', description: 'Target type: objective or key_result' },
			{ name: 'content', description: 'Progress content (plain text or ContentBlockV1 JSON, @file or -)' },
			{ name: 'percent', description: 'Progress percentage' },
			{ name: 'status', description: 'Progress status: normal, overdue or done (requires --percent)' },
			{ name: 'source-title', description: 'Source title shown in Feishu' },
			{ name: 'source-url', description: 'Source URL shown in Feishu' },
			feishuOptions.userIdType,
		],
		async input(context) {
			const targetId = feishuRequired(context.options, 'target-id');
			const targetType = feishuRequired(context.options, 'target-type');
			const progressPercent = serviceCliString(context.options, 'percent');
			const progressStatus = feishuEnum(context.options, 'status', ['normal', 'overdue', 'done'] as const);
			const sourceTitle = serviceCliString(context.options, 'source-title');
			const sourceUrl = serviceCliString(context.options, 'source-url');
			const _raw_content = serviceCliString(context.options, 'content');
			if (_raw_content === undefined) throw new ServiceCliInputError('--content is required');
			if (progressStatus !== undefined && progressPercent === undefined) throw new ServiceCliInputError('--status requires --percent');
			const content = await feishuReadText(context, _raw_content, 'Feishu content', 16384);
			return { targetId, targetType, progressPercent, progressStatus, sourceTitle, sourceUrl, content, userIdType: feishuUserIdType(context.options) };
		},
	}),
	updateOkrProgress: feishuCommand('updateOkrProgress', {
		group: 'okr progress',
		name: 'update',
		argument: 'progress-id',
		description: 'Update an OKR progress record',
		examples: [
			{ command: 'woctl feishu okr progress update 7342342398472398477 --content "Updated" --percent 80 --yes' },
		],
		options: [
			{ name: 'content', description: 'Progress content (plain text or ContentBlockV1 JSON, @file or -)' },
			{ name: 'percent', description: 'Progress percentage' },
			{ name: 'status', description: 'Progress status: normal, overdue or done (requires --percent)' },
			feishuOptions.userIdType,
		],
		async input(context) {
			const progressId = feishuArg(context.args, 0, 'Progress ID');
			const progressPercent = serviceCliString(context.options, 'percent');
			const progressStatus = feishuEnum(context.options, 'status', ['normal', 'overdue', 'done'] as const);
			const _raw_content = serviceCliString(context.options, 'content');
			if (_raw_content === undefined) throw new ServiceCliInputError('--content is required');
			if (progressStatus !== undefined && progressPercent === undefined) throw new ServiceCliInputError('--status requires --percent');
			const content = await feishuReadText(context, _raw_content, 'Feishu content', 16384);
			return { progressId, progressPercent, progressStatus, content, userIdType: feishuUserIdType(context.options) };
		},
	}),
	deleteOkrProgress: feishuCommand('deleteOkrProgress', {
		group: 'okr progress',
		name: 'delete',
		argument: 'progress-id',
		description: 'Delete an OKR progress record permanently',
		examples: [
			{ command: 'woctl feishu okr progress delete 7342342398472398477 --yes --confirm-high-risk' },
		],
		input(context) {
			const progressId = feishuArg(context.args, 0, 'Progress ID');
			return { progressId };
		},
	}),
	listOkrComments: feishuCommand('listOkrComments', {
		pagination: {},
		group: 'okr comment',
		name: 'list',
		description: 'List comments attached to an OKR entity',
		examples: [
			{ command: 'woctl feishu okr comment list --target-type objective --target-id 7342342398472398473' },
		],
		options: [
			{ name: 'target-type', description: 'Target type: cycle, progress, objective or key_result' },
			{ name: 'target-id', description: 'Target entity ID' },
			feishuOptions.userIdType,
			...feishuOptions.page(100),
		],
		table: feishuCliTable('okrComments'),
		input(context) {
			const targetType = feishuRequired(context.options, 'target-type');
			const targetId = feishuRequired(context.options, 'target-id');
			return { targetType, targetId, userIdType: feishuUserIdType(context.options), ...feishuPageInput(context.options, 100) };
		},
	}),
	getOkrComment: feishuCommand('getOkrComment', {
		group: 'okr comment',
		name: 'get',
		argument: 'comment-id',
		description: 'Get an OKR comment by ID',
		examples: [
			{ command: 'woctl feishu okr comment get 7342342398472398478' },
		],
		options: [
			feishuOptions.userIdType,
		],
		table: feishuCliTable('okrComment'),
		input(context) {
			const commentId = feishuArg(context.args, 0, 'Comment ID');
			return { commentId, userIdType: feishuUserIdType(context.options) };
		},
	}),
	createOkrComment: feishuCommand('createOkrComment', {
		group: 'okr comment',
		name: 'create',
		description: 'Create or reply to an OKR comment (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user okr comment create --target-type cycle --target-id 7342342398472398471 --content "Looks good" --yes' },
		],
		options: [
			{ name: 'target-type', description: 'Target type: cycle, progress, objective or key_result' },
			{ name: 'target-id', description: 'Target entity ID' },
			{ name: 'content', description: 'Comment content (plain text or ContentBlock JSON, @file or -)' },
			{ name: 'selected-text', description: 'Selected text for objective/key_result inline comments' },
			{ name: 'ref-comment-id', description: 'Parent comment ID to reply to' },
			feishuOptions.userIdType,
		],
		async input(context) {
			const targetType = feishuRequired(context.options, 'target-type');
			const targetId = feishuRequired(context.options, 'target-id');
			const selectedText = serviceCliString(context.options, 'selected-text');
			const refCommentId = serviceCliString(context.options, 'ref-comment-id');
			const _raw_content = serviceCliString(context.options, 'content');
			if (_raw_content === undefined) throw new ServiceCliInputError('--content is required');
			const content = await feishuReadText(context, _raw_content, 'Feishu content', 16384);
			return { targetType, targetId, selectedText, refCommentId, content, userIdType: feishuUserIdType(context.options) };
		},
	}),
	updateOkrComment: feishuCommand('updateOkrComment', {
		group: 'okr comment',
		name: 'update',
		argument: 'comment-id',
		description: 'Update an OKR comment (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user okr comment update 7342342398472398478 --content "Revised" --yes' },
		],
		options: [
			{ name: 'content', description: 'New comment content (plain text or ContentBlock JSON, @file or -)' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('okrComment'),
		async input(context) {
			const commentId = feishuArg(context.args, 0, 'Comment ID');
			const _raw_content = serviceCliString(context.options, 'content');
			if (_raw_content === undefined) throw new ServiceCliInputError('--content is required');
			const content = await feishuReadText(context, _raw_content, 'Feishu content', 16384);
			return { commentId, content, userIdType: feishuUserIdType(context.options) };
		},
	}),
	solveOkrComment: feishuCommand('solveOkrComment', {
		group: 'okr comment',
		name: 'solve',
		argument: 'comment-id',
		description: 'Solve an OKR comment thread (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user okr comment solve 7342342398472398478 --yes' },
		],
		options: [
			feishuOptions.userIdType,
		],
		input(context) {
			const commentId = feishuArg(context.args, 0, 'Comment ID');
			return { commentId, userIdType: feishuUserIdType(context.options) };
		},
	}),
	reopenOkrComment: feishuCommand('reopenOkrComment', {
		group: 'okr comment',
		name: 'reopen',
		argument: 'comment-id',
		description: 'Reopen an OKR comment thread (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user okr comment reopen 7342342398472398478 --yes' },
		],
		options: [
			feishuOptions.userIdType,
		],
		input(context) {
			const commentId = feishuArg(context.args, 0, 'Comment ID');
			return { commentId, userIdType: feishuUserIdType(context.options) };
		},
	}),
	deleteOkrComment: feishuCommand('deleteOkrComment', {
		group: 'okr comment',
		name: 'delete',
		argument: 'comment-id',
		description: 'Delete an OKR comment permanently (requires --as user)',
		examples: [
			{ command: 'woctl feishu --as user okr comment delete 7342342398472398478 --yes --confirm-high-risk' },
		],
		input(context) {
			const commentId = feishuArg(context.args, 0, 'Comment ID');
			return { commentId };
		},
	}),
};

export const feishuOkrCommands = [
	feishuOkrGeneratedCommands.listOkrCategories,
	feishuOkrGeneratedCommands.listOkrCycles,
	feishuOkrGeneratedCommands.listOkrObjectives,
	feishuOkrGeneratedCommands.getOkrObjective,
	feishuOkrGeneratedCommands.createOkrObjective,
	feishuOkrGeneratedCommands.updateOkrObjective,
	feishuOkrGeneratedCommands.deleteOkrObjective,
	feishuOkrGeneratedCommands.reorderOkrObjectives,
	feishuOkrGeneratedCommands.updateOkrObjectiveWeights,
	feishuOkrGeneratedCommands.listOkrKeyResults,
	feishuOkrGeneratedCommands.getOkrKeyResult,
	feishuOkrGeneratedCommands.createOkrKeyResult,
	feishuOkrGeneratedCommands.updateOkrKeyResult,
	feishuOkrGeneratedCommands.deleteOkrKeyResult,
	feishuOkrGeneratedCommands.reorderOkrKeyResults,
	feishuOkrGeneratedCommands.updateOkrKeyResultWeights,
	feishuOkrGeneratedCommands.listOkrObjectiveAlignments,
	feishuOkrGeneratedCommands.getOkrAlignment,
	feishuOkrGeneratedCommands.createOkrAlignment,
	feishuOkrGeneratedCommands.deleteOkrAlignment,
	feishuOkrGeneratedCommands.listOkrObjectiveIndicators,
	feishuOkrGeneratedCommands.listOkrKeyResultIndicators,
	feishuOkrGeneratedCommands.updateOkrIndicator,
	feishuOkrGeneratedCommands.listOkrObjectiveProgresses,
	feishuOkrGeneratedCommands.listOkrKeyResultProgresses,
	feishuOkrGeneratedCommands.getOkrProgress,
	feishuOkrGeneratedCommands.createOkrProgress,
	feishuOkrGeneratedCommands.updateOkrProgress,
	feishuOkrGeneratedCommands.deleteOkrProgress,
	feishuOkrGeneratedCommands.listOkrComments,
	feishuOkrGeneratedCommands.getOkrComment,
	feishuOkrGeneratedCommands.createOkrComment,
	feishuOkrGeneratedCommands.updateOkrComment,
	feishuOkrGeneratedCommands.solveOkrComment,
	feishuOkrGeneratedCommands.reopenOkrComment,
	feishuOkrGeneratedCommands.deleteOkrComment,
];
