import type { SchemaColumnDescription } from './types';

export function definitionCount(count: number): { definitionCount?: number } {
	return count > 1 ? { definitionCount: count } : {};
}

/** Keep first spelling and position, but describe details only for unambiguous column names. */
export function describeColumns(
	names: readonly string[],
	details?: (name: string) => Omit<SchemaColumnDescription, 'name'>,
	keyFor: (name: string) => string = (name) => name,
): SchemaColumnDescription[] {
	const columns = new Map<string, { name: string; repeated?: true }>();
	for (const name of names) {
		const key = keyFor(name);
		const existing = columns.get(key);
		if (existing) existing.repeated = true;
		else columns.set(key, { name });
	}
	return Array.from(columns.values(), ({ name, repeated }) => ({ name, ...(repeated ? undefined : details?.(name)) }));
}
