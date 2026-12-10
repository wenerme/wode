// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { serviceCliString, serviceCliStrings } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuCliJsonObject } from './spec-runtime';
import { feishuCommand } from './command';
import { feishuArg, feishuFlag, feishuInteger, feishuOptions, feishuPageInput, feishuReadText, feishuRequired } from './input';

export const feishuSlidesGeneratedCommands = {
	createSlidesPresentation: feishuCommand('createSlidesPresentation', {
		group: 'slides',
		name: 'create',
		description: 'Create an XML slides presentation',
		examples: [
			{ command: 'woctl feishu slides create --presentation \'{"title":"Deck"}\' --yes' },
		],
		options: [
			{ name: 'presentation', description: 'Presentation JSON object, @file or -' },
		],
		async input(context) {
			const _raw_xmlPresentation = serviceCliString(context.options, 'presentation');
			const xmlPresentation = _raw_xmlPresentation === undefined ? undefined : await feishuCliJsonObject(context, _raw_xmlPresentation, 'presentation', 1048576);
			return { xmlPresentation };
		},
	}),
	getSlidesPresentation: feishuCommand('getSlidesPresentation', {
		group: 'slides',
		name: 'get',
		argument: 'presentation-id',
		description: 'Get an XML slides presentation',
		examples: [
			{ command: 'woctl feishu slides get pres_123' },
		],
		options: [
			{ name: 'revision', description: 'Specific revision ID' },
			{ name: 'remove-attr-id', description: 'Strip XML attr id values', type: 'boolean' },
		],
		input(context) {
			const presentationId = feishuArg(context.args, 0, 'Presentation ID');
			const revisionId = feishuInteger(context.options, 'revision', 0, 9007199254740991);
			const removeAttrId = feishuFlag(context.options, 'remove-attr-id');
			return { presentationId, revisionId, removeAttrId };
		},
	}),
	getSlide: feishuCommand('getSlide', {
		group: 'slides slide',
		name: 'get',
		argument: 'presentation-id',
		description: 'Get a single slide by ID or 1-based slide number',
		examples: [
			{ command: 'woctl feishu slides slide get pres_123 --slide-number 1' },
		],
		options: [
			{ name: 'slide-id', description: 'Slide ID' },
			{ name: 'slide-number', description: '1-based slide number' },
			{ name: 'revision', description: 'Specific revision ID' },
		],
		input(context) {
			const presentationId = feishuArg(context.args, 0, 'Presentation ID');
			const slideId = serviceCliString(context.options, 'slide-id');
			const slideNumber = feishuInteger(context.options, 'slide-number', 1, 9007199254740991);
			const revisionId = feishuInteger(context.options, 'revision', 0, 9007199254740991);
			if (slideId === undefined && slideNumber === undefined) throw new ServiceCliInputError('Provide --slide-id or --slide-number');
			return { presentationId, slideId, slideNumber, revisionId };
		},
	}),
	createSlide: feishuCommand('createSlide', {
		group: 'slides slide',
		name: 'create',
		argument: 'presentation-id',
		description: 'Add a slide to an XML presentation',
		examples: [
			{ command: 'woctl feishu slides slide create pres_123 --slide @slide.json --yes' },
		],
		options: [
			{ name: 'slide', description: 'Slide JSON object, @file or -' },
			{ name: 'before-slide-id', description: 'Insert before this slide ID' },
			{ name: 'revision', description: 'Expected revision ID' },
			{ name: 'idempotency-key', description: 'Idempotency key' },
		],
		async input(context) {
			const presentationId = feishuArg(context.args, 0, 'Presentation ID');
			const beforeSlideId = serviceCliString(context.options, 'before-slide-id');
			const revisionId = feishuInteger(context.options, 'revision', 0, 9007199254740991);
			const idempotencyKey = serviceCliString(context.options, 'idempotency-key');
			const _raw_slide = serviceCliString(context.options, 'slide');
			if (_raw_slide === undefined) throw new ServiceCliInputError('--slide is required');
			const slide = await feishuReadText(context, _raw_slide, 'Feishu slide', 262144);
			return { presentationId, beforeSlideId, revisionId, idempotencyKey, slide };
		},
	}),
	replaceSlide: feishuCommand('replaceSlide', {
		group: 'slides slide',
		name: 'replace',
		argument: 'presentation-id',
		description: 'Replace parts or XML content of a slide in place',
		examples: [
			{ command: 'woctl feishu slides slide replace pres_123 --slide-id s_1 --parts @parts.json --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'slide-id', description: 'Target slide ID' },
			{ name: 'parts', description: 'Replacement parts JSON array, @file or -' },
			{ name: 'comment', description: 'Optional edit comment' },
			{ name: 'revision', description: 'Expected revision ID' },
			{ name: 'idempotency-key', description: 'Idempotency key' },
		],
		async input(context) {
			const presentationId = feishuArg(context.args, 0, 'Presentation ID');
			const slideId = feishuRequired(context.options, 'slide-id');
			const comment = serviceCliString(context.options, 'comment');
			const revisionId = feishuInteger(context.options, 'revision', 0, 9007199254740991);
			const idempotencyKey = serviceCliString(context.options, 'idempotency-key');
			const _raw_parts = serviceCliString(context.options, 'parts');
			if (_raw_parts === undefined) throw new ServiceCliInputError('--parts is required');
			const parts = await feishuReadText(context, _raw_parts, 'Feishu parts', 262144);
			return { presentationId, slideId, comment, revisionId, idempotencyKey, parts };
		},
	}),
	deleteSlide: feishuCommand('deleteSlide', {
		group: 'slides slide',
		name: 'delete',
		argument: 'presentation-id',
		description: 'Delete a slide from an XML presentation',
		examples: [
			{ command: 'woctl feishu slides slide delete pres_123 --slide-id s_1 --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'slide-id', description: 'Slide ID to delete' },
			{ name: 'revision', description: 'Expected revision ID' },
			{ name: 'idempotency-key', description: 'Idempotency key' },
		],
		input(context) {
			const presentationId = feishuArg(context.args, 0, 'Presentation ID');
			const slideId = feishuRequired(context.options, 'slide-id');
			const revisionId = feishuInteger(context.options, 'revision', 0, 9007199254740991);
			const idempotencyKey = serviceCliString(context.options, 'idempotency-key');
			return { presentationId, slideId, revisionId, idempotencyKey };
		},
	}),
	listSlidesHistories: feishuCommand('listSlidesHistories', {
		pagination: { itemsKey: 'entries' },
		group: 'slides history',
		name: 'list',
		argument: 'presentation-id',
		description: 'List history versions of a presentation',
		examples: [
			{ command: 'woctl feishu slides history list pres_123' },
		],
		options: [
			...feishuOptions.page(100),
		],
		input(context) {
			const presentationId = feishuArg(context.args, 0, 'Presentation ID');
			return { presentationId, ...feishuPageInput(context.options, 100) };
		},
	}),
	revertSlidesHistory: feishuCommand('revertSlidesHistory', {
		group: 'slides history',
		name: 'revert',
		argument: 'presentation-id',
		description: 'Revert an XML presentation to a historical version',
		examples: [
			{ command: 'woctl feishu slides history revert pres_123 --version v_1 --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'version', description: 'History version ID to revert to' },
		],
		input(context) {
			const presentationId = feishuArg(context.args, 0, 'Presentation ID');
			const historyVersionId = feishuRequired(context.options, 'version');
			return { presentationId, historyVersionId };
		},
	}),
	getSlidesRevertStatus: feishuCommand('getSlidesRevertStatus', {
		group: 'slides history',
		name: 'status',
		argument: 'presentation-id',
		description: 'Check status of a presentation history revert task',
		examples: [
			{ command: 'woctl feishu slides history status pres_123 --task-id task_1' },
		],
		options: [
			{ name: 'task-id', description: 'Revert task ID' },
		],
		input(context) {
			const presentationId = feishuArg(context.args, 0, 'Presentation ID');
			const taskId = feishuRequired(context.options, 'task-id');
			return { presentationId, taskId };
		},
	}),
	listSlideImages: feishuCommand('listSlideImages', {
		group: 'slides image',
		name: 'list',
		argument: 'presentation-id',
		description: 'List rendered slide image URLs for a presentation',
		examples: [
			{ command: 'woctl feishu slides image list pres_123 --slide-id s_1' },
		],
		options: [
			{ name: 'slide-id', description: 'Slide ID; repeat up to 10', repeatable: true },
			{ name: 'slide-numbers', description: 'JSON array of 1-based slide numbers, e.g. \'[1,2]\'' },
		],
		async input(context) {
			const presentationId = feishuArg(context.args, 0, 'Presentation ID');
			const slideIds = serviceCliStrings(context.options, 'slide-id');
			const _raw_slideNumbers = serviceCliString(context.options, 'slide-numbers');
			const slideNumbers = _raw_slideNumbers === undefined ? undefined : await feishuReadText(context, _raw_slideNumbers, 'Feishu slide-numbers', 16384);
			return { presentationId, slideIds, slideNumbers };
		},
	}),
	renderSlideImage: feishuCommand('renderSlideImage', {
		group: 'slides image',
		name: 'render',
		description: 'Render slide XML content into a preview image',
		examples: [
			{ command: 'woctl feishu slides image render --content @slide.xml --yes' },
		],
		options: [
			{ name: 'content', description: 'Slide XML content, @file or -' },
		],
		async input(context) {
			const _raw_content = serviceCliString(context.options, 'content');
			if (_raw_content === undefined) throw new ServiceCliInputError('--content is required');
			const content = await feishuReadText(context, _raw_content, 'Feishu content', 262144);
			return { content };
		},
	}),
};

export const feishuSlidesCommands = [
	feishuSlidesGeneratedCommands.createSlidesPresentation,
	feishuSlidesGeneratedCommands.getSlidesPresentation,
	feishuSlidesGeneratedCommands.getSlide,
	feishuSlidesGeneratedCommands.createSlide,
	feishuSlidesGeneratedCommands.replaceSlide,
	feishuSlidesGeneratedCommands.deleteSlide,
	feishuSlidesGeneratedCommands.listSlidesHistories,
	feishuSlidesGeneratedCommands.revertSlidesHistory,
	feishuSlidesGeneratedCommands.getSlidesRevertStatus,
	feishuSlidesGeneratedCommands.listSlideImages,
	feishuSlidesGeneratedCommands.renderSlideImage,
];
