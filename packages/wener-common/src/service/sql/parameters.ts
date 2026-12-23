/** JSON numbers do not preserve wide integer values; bind those as decimal strings instead. */
export const SqlParameterPrecisionError = 'SQL parameters must contain only finite numbers and safe integers; bind wide integers as decimal strings';

export function assertSqlParameterPrecision(params: readonly unknown[] | undefined): void {
	const pending: unknown[] = params ? [params] : [];
	const visited = new WeakSet<object>();
	while (pending.length) {
		const value = pending.pop();
		if (typeof value === 'number' && (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value))))
			throw new TypeError(SqlParameterPrecisionError);
		if (!value || typeof value !== 'object' || visited.has(value)) continue;
		if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) continue;
		visited.add(value);
		for (const entry of Object.values(value)) pending.push(entry);
	}
}

export function assertSqlStatementParameterPrecision(input: unknown): void {
	const params = input && typeof input === 'object' && 'params' in input ? input.params : undefined;
	if (Array.isArray(params)) assertSqlParameterPrecision(params);
}
