import type { ApiType } from '../../schema/ApiType';
import type { GenerateMessagePart, GenerateMessageResponse } from './types';
import { getHint, withHint } from './utils';

const placements = new WeakMap<GenerateMessagePart, { api: ApiType; key: string }>();

/** A position hint that survives a one-to-one, same-kind replacement. */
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

function uniqueChoices<T extends { index: number }>(choices: T[]) {
	const byIndex = new Map<number, T | undefined>();
	for (const choice of choices) byIndex.set(choice.index, byIndex.has(choice.index) ? undefined : choice);
	return byIndex;
}

/** Snapshot positions before onResponse can mutate arrays in place. Never restore part values. */
export function snapshotResponsePlacements(response: GenerateMessageResponse) {
	if (!response.choices.some(({ message }) => message.content.some((part) => placements.has(part)))) return;
	const originals = new Set<GenerateMessagePart>();
	const before = uniqueChoices(
		response.choices.map(({ index, message }) => ({
			index,
			parts: message.content.map((part) => {
				originals.add(part);
				return { part, type: part.type };
			}),
		})),
	);
	return (next: GenerateMessageResponse) => {
		const after = uniqueChoices(next.choices);
		const surviving = new Set(next.choices.flatMap(({ message }) => message.content));
		let choices: GenerateMessageResponse['choices'] | undefined;
		for (const [i, choice] of next.choices.entries()) {
			const previous = before.get(choice.index);
			if (!previous || !after.get(choice.index)) continue;
			const { content } = choice.message;
			let parts: GenerateMessagePart[] | undefined;
			for (const [j, { part, type }] of previous.parts.entries()) {
				const placement = placements.get(part);
				if (!placement || getHint(part, placement.api, placement.key) !== true) continue;
				const current = content[j];
				if (!current || current.type !== type || current === part) continue;
				// Check only same-kind slots: unrelated edits must not invalidate a refusal replacement.
				if (content.some((p, k) => p.type === type && previous.parts[k]?.type !== type)) continue;
				const ambiguous = previous.parts.some((old, k) => {
					if (old.type !== type || old.part === content[k]) return false;
					const candidate = content[k];
					return candidate?.type !== type || originals.has(candidate) || surviving.has(old.part);
				});
				if (ambiguous) continue;
				const replacement = inheritPartPlacement(part, current);
				if (replacement === current) continue;
				parts ??= content.slice();
				parts[j] = replacement;
			}
			if (parts) {
				choices ??= next.choices.slice();
				choices[i] = { ...choice, message: { ...choice.message, content: parts } };
			}
		}
		return choices ? { ...next, choices } : next;
	};
}
