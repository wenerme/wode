/** Append evidence while scanning the source in order. */
export function recordPosition<K>(positions: Map<K, number[]>, key: K, position: number): void {
	const existing = positions.get(key);
	if (existing) existing.push(position);
	else positions.set(key, [position]);
}

/** Test a half-open range without scanning the history of a frequently reused name. */
export function hasPosition(positions: readonly number[] | undefined, start: number, end: number): boolean {
	if (!positions?.length) return false;
	let low = 0;
	let high = positions.length;
	while (low < high) {
		const mid = low + Math.floor((high - low) / 2);
		if (positions[mid]! < start) low = mid + 1;
		else high = mid;
	}
	return (positions[low] ?? Infinity) < end;
}

/** A forward reference cannot identify its declaration if earlier DDL may already have used that address. */
export function crossesNameChange(positions: readonly number[] | undefined, declaration: number, reference: number) {
	return (
		declaration !== reference &&
		hasPosition(positions, declaration < reference ? declaration + 1 : 0, Math.max(declaration, reference))
	);
}
