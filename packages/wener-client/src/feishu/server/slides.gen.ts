// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { recordPage } from './response';
import { type FeishuCallOptions, type FeishuRecord } from './types';

export class FeishuSlidesApi extends FeishuApiBase {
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

	/** `POST slides_ai/v1/xml_presentations`. */
	createSlidesPresentation(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'slides_ai/v1/xml_presentations', {}, {}, params.body, options);
	}

	/** `GET slides_ai/v1/xml_presentations/{xml_presentation_id}`. */
	getSlidesPresentation(params: { presentationId: string; revisionId?: number; removeAttrId?: boolean }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'slides_ai/v1/xml_presentations/{xml_presentation_id}', { xml_presentation_id: params.presentationId }, { revision_id: params.revisionId, remove_attr_id: params.removeAttrId }, undefined, options);
	}

	/** `GET slides_ai/v1/xml_presentations/{xml_presentation_id}/slide`. */
	getSlide(params: { presentationId: string; slideId?: string; slideNumber?: number; revisionId?: number }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'slides_ai/v1/xml_presentations/{xml_presentation_id}/slide', { xml_presentation_id: params.presentationId }, { slide_id: params.slideId, slide_number: params.slideNumber, revision_id: params.revisionId }, undefined, options);
	}

	/** `POST slides_ai/v1/xml_presentations/{xml_presentation_id}/slide`. */
	createSlide(params: { presentationId: string; revisionId?: number; idempotencyKey?: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'slides_ai/v1/xml_presentations/{xml_presentation_id}/slide', { xml_presentation_id: params.presentationId }, { revision_id: params.revisionId, idempotency_key: params.idempotencyKey }, params.body, options);
	}

	/** `POST slides_ai/v1/xml_presentations/{xml_presentation_id}/slide/replace`. */
	replaceSlide(params: { presentationId: string; slideId: string; revisionId?: number; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'slides_ai/v1/xml_presentations/{xml_presentation_id}/slide/replace', { xml_presentation_id: params.presentationId }, { slide_id: params.slideId, revision_id: params.revisionId }, params.body, options);
	}

	/** `DELETE slides_ai/v1/xml_presentations/{xml_presentation_id}/slide`. */
	deleteSlide(params: { presentationId: string; slideId: string; revisionId?: number; idempotencyKey?: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'slides_ai/v1/xml_presentations/{xml_presentation_id}/slide', { xml_presentation_id: params.presentationId }, { slide_id: params.slideId, revision_id: params.revisionId, idempotency_key: params.idempotencyKey }, undefined, options);
	}

	/** `GET slides_ai/v1/xml_presentations/{xml_presentation_id}/histories`. */
	async listSlidesHistories(params: { presentationId: string; pageSize?: number; pageToken?: string }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'slides_ai/v1/xml_presentations/{xml_presentation_id}/histories', { xml_presentation_id: params.presentationId }, { page_size: params.pageSize, page_token: params.pageToken }, undefined, options);
		return recordPage(data, 'entries');
	}

	/** `POST slides_ai/v1/xml_presentations/{xml_presentation_id}/history/revert`. */
	revertSlidesHistory(params: { presentationId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'slides_ai/v1/xml_presentations/{xml_presentation_id}/history/revert', { xml_presentation_id: params.presentationId }, {}, params.body, options);
	}

	/** `GET slides_ai/v1/xml_presentations/{xml_presentation_id}/history/revert_status`. */
	getSlidesRevertStatus(params: { presentationId: string; taskId: string }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'slides_ai/v1/xml_presentations/{xml_presentation_id}/history/revert_status', { xml_presentation_id: params.presentationId }, { task_id: params.taskId }, undefined, options);
	}

	/** `POST slides_ai/v1/xml_presentations/{xml_presentation_id}/slide_images`. */
	listSlideImages(params: { presentationId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'slides_ai/v1/xml_presentations/{xml_presentation_id}/slide_images', { xml_presentation_id: params.presentationId }, {}, params.body, options);
	}

	/** `POST slides_ai/v1/slide_image/render`. */
	renderSlideImage(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'slides_ai/v1/slide_image/render', {}, {}, params.body, options);
	}
}
