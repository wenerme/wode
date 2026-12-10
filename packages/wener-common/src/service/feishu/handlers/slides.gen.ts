// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { feishuSpecTransforms } from '../spec-runtime';
import type { FeishuHandlers } from './types';

export const feishuSlidesHandlers: FeishuHandlers<'createSlidesPresentation' | 'getSlidesPresentation' | 'getSlide' | 'createSlide' | 'replaceSlide' | 'deleteSlide' | 'listSlidesHistories' | 'revertSlidesHistory' | 'getSlidesRevertStatus' | 'listSlideImages' | 'renderSlideImage'> = {
	createSlidesPresentation(client, input, { call }) {
		const body = {
			...(input.xmlPresentation === undefined ? {} : { xml_presentation: input.xmlPresentation }),
		};
		return client.slides.createSlidesPresentation({ body }, call);
	},
	getSlidesPresentation: (client, input, { call }) => client.slides.getSlidesPresentation({ presentationId: input.presentationId, revisionId: input.revisionId, removeAttrId: input.removeAttrId }, call),
	getSlide: (client, input, { call }) => client.slides.getSlide({ presentationId: input.presentationId, slideId: input.slideId, slideNumber: input.slideNumber, revisionId: input.revisionId }, call),
	createSlide(client, input, { call }) {
		const body = {
			...(input.slide === undefined ? {} : { slide: feishuSpecTransforms.parseJson(input.slide) }),
			...(input.beforeSlideId === undefined ? {} : { before_slide_id: input.beforeSlideId }),
		};
		return client.slides.createSlide({ presentationId: input.presentationId, revisionId: input.revisionId, idempotencyKey: input.idempotencyKey, body }, call);
	},
	replaceSlide(client, input, { call }) {
		const body = {
			...(input.parts === undefined ? {} : { parts: feishuSpecTransforms.parseJson(input.parts) }),
			...(input.comment === undefined ? {} : { comment: input.comment }),
			...(input.idempotencyKey === undefined ? {} : { idempotency_key: input.idempotencyKey }),
		};
		return client.slides.replaceSlide({ presentationId: input.presentationId, slideId: input.slideId, revisionId: input.revisionId, body }, call);
	},
	deleteSlide: (client, input, { call }) => client.slides.deleteSlide({ presentationId: input.presentationId, slideId: input.slideId, revisionId: input.revisionId, idempotencyKey: input.idempotencyKey }, call),
	listSlidesHistories: (client, input, { call }) => client.slides.listSlidesHistories({ presentationId: input.presentationId, pageSize: input.pageSize, pageToken: input.pageToken }, call),
	revertSlidesHistory(client, input, { call }) {
		const body = {
			...(input.historyVersionId === undefined ? {} : { history_version_id: input.historyVersionId }),
		};
		return client.slides.revertSlidesHistory({ presentationId: input.presentationId, body }, call);
	},
	getSlidesRevertStatus: (client, input, { call }) => client.slides.getSlidesRevertStatus({ presentationId: input.presentationId, taskId: input.taskId }, call),
	listSlideImages(client, input, { call }) {
		const body = {
			...(input.slideIds === undefined ? {} : { slide_ids: input.slideIds }),
			...(input.slideNumbers === undefined ? {} : { slide_numbers: feishuSpecTransforms.parseJson(input.slideNumbers) }),
		};
		return client.slides.listSlideImages({ presentationId: input.presentationId, body }, call);
	},
	renderSlideImage(client, input, { call }) {
		const body = {
			...(input.content === undefined ? {} : { content: input.content }),
		};
		return client.slides.renderSlideImage({ body }, call);
	},
};
