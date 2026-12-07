import { feishuBrandMismatch, parseFeishuRef } from '@wener/client/feishu/resolve';
import type { FeishuResolveContract } from '../contract/resolve';
import type { FeishuHandlers, FeishuInputChecks } from './types';

export const feishuResolveHandlers: FeishuHandlers<keyof typeof FeishuResolveContract> = {
	/**
	 * Offline first; only a wiki node needs the API (`get_node`), which names the object it holds. Other kinds return
	 * without any request, and a bare token is not guessed at with batch lookups.
	 */
	async resolveRef(client, input, { call }) {
		const ref = parseFeishuRef(input.ref);
		if (ref.kind !== 'wiki' || !ref.token) return { ...ref, resolved: false };
		const { node } = await client.wiki.getNode({ token: ref.token }, call);
		const title = typeof node.title === 'string' ? node.title : undefined;
		return {
			...ref,
			resolved: true,
			target: { kind: node.obj_type, token: node.obj_token },
			...(title !== undefined ? { title } : {}),
			node,
		};
	},
};

export const feishuResolveInputChecks: FeishuInputChecks = {
	/**
	 * A wiki node is looked up on this service's endpoint, so its link must be of the same brand. Links on other hosts
	 * never get here as wiki nodes: they classify as unsupported and are answered without a request.
	 */
	resolveRef(input, { domain }) {
		const ref = parseFeishuRef(input.ref);
		return ref.kind === 'wiki' ? feishuBrandMismatch(ref.brand, domain) : undefined;
	},
};
