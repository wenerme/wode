// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { type FeishuCallOptions, type FeishuRecord, type FeishuUserIdType } from './types';

export class FeishuWhiteboardApi extends FeishuApiBase {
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

	/** `GET board/v1/whiteboards/{whiteboard_id}/nodes`. */
	listWhiteboardNodes(params: { whiteboardId: string; userIdType?: FeishuUserIdType }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'board/v1/whiteboards/{whiteboard_id}/nodes', { whiteboard_id: params.whiteboardId }, { user_id_type: params.userIdType }, undefined, options);
	}

	/** `POST board/v1/whiteboards/{whiteboard_id}/nodes`. */
	createWhiteboardNodes(params: { whiteboardId: string; clientToken?: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'board/v1/whiteboards/{whiteboard_id}/nodes', { whiteboard_id: params.whiteboardId }, { client_token: params.clientToken }, params.body, options);
	}

	/** `POST board/v1/whiteboards/{whiteboard_id}/nodes/plantuml`. */
	createWhiteboardDiagram(params: { whiteboardId: string; clientToken?: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'board/v1/whiteboards/{whiteboard_id}/nodes/plantuml', { whiteboard_id: params.whiteboardId }, { client_token: params.clientToken }, params.body, options);
	}

	/** `POST board/v1/whiteboards/{whiteboard_id}/export`. */
	exportWhiteboardSvg(params: { whiteboardId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'board/v1/whiteboards/{whiteboard_id}/export', { whiteboard_id: params.whiteboardId }, {}, params.body, options);
	}
}
