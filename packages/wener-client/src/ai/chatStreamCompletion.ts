import { isRecord } from '../api/generate-message/adapter/utils';

/** Observe wire choices, including role-only deltas and frames forwarded without decoding. */
export function trackChatStreamCompletion() {
	const choices = new Set<number>();
	const finished = new Set<number>();
	return {
		observe(value: unknown) {
			if (!isRecord(value) || !Array.isArray(value.choices)) return;
			for (const [position, item] of value.choices.entries()) {
				if (!isRecord(item)) continue;
				const index = typeof item.index === 'number' ? item.index : position;
				choices.add(index);
				if (typeof item.finish_reason === 'string' && item.finish_reason.trim()) finished.add(index);
			}
		},
		get complete() {
			return choices.size > 0 && choices.size === finished.size;
		},
	};
}
