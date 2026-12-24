import type { ApiType } from '../../schema/ApiType';
import type { GenerateMessagePart } from './types';
import { getHint, withHint } from './utils';

const placements = new WeakMap<GenerateMessagePart, { api: ApiType; key: string }>();

/** A position hint that survives a one-to-one, same-kind onPart replacement. */
export function markPartPlacement<T extends GenerateMessagePart>(part: T, api: ApiType, key: string): T {
	placements.set(part, { api, key });
	return withHint(part, api, key, true);
}

export function inheritPartPlacement(part: GenerateMessagePart, replacement: GenerateMessagePart): GenerateMessagePart {
	const placement = placements.get(part);
	if (!placement || part === replacement || part.type !== replacement.type) return replacement;
	const { api, key } = placement;
	if (getHint(replacement, api, key) === false) return replacement;
	// Do not transfer values or extensions, or mutate/reuse a processor-owned replacement.
	return markPartPlacement({ ...replacement }, api, key);
}
