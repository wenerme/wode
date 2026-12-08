import type { SqliteIdentifier, SqliteName, SqliteStatement } from '../ast/types';

export function identifierKey(identifier: SqliteIdentifier): string {
	return identifier.name.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

export function declarationDatabase(name: SqliteName, temporary?: true): string | undefined {
	if (name.length > 2) return undefined;
	const database = name.length === 2 ? identifierKey(name[0]) : temporary ? 'temp' : 'main';
	return temporary && database !== 'temp' ? undefined : database;
}

export function explicitDatabase(name: SqliteName): string | undefined {
	return name.length === 2 ? identifierKey(name[0]) : undefined;
}

type BuiltinDatabase = 'temp' | 'main';
type Observation = { tableAt: number; viewAt: number };
type ForwardObservation = Partial<Record<BuiltinDatabase, number>> & { blockedAt?: number };
type ScopedObservation = { firstTableAt?: number; blockers: number[] };

function hasEvent(events: readonly number[] | undefined, start: number, end: number): boolean {
	if (!events?.length) return false;
	let low = 0;
	let high = events.length;
	while (low < high) {
		const mid = low + Math.floor((high - low) / 2);
		if (events[mid]! < start) low = mid + 1;
		else high = mid;
	}
	return (events[low] ?? Infinity) < end;
}

/** Shared declaration evidence for unqualified table lookups, in statement order. */
export function createRelationEvidence(trackForward = false) {
	const observations = { temp: new Map<string, Observation>(), main: new Map<string, Observation>() };
	const changedNames = new Map<string, number>();
	const forward = trackForward ? new Map<string, ForwardObservation>() : undefined;
	const scoped = trackForward ? new Map<string, Map<string, ScopedObservation>>() : undefined;
	const unscopedBlockers = trackForward ? new Map<string, number[]>() : undefined;
	const rollbacks: number[] = [];
	let rollbackAt = -1;

	function firstObservation(key: string): ForwardObservation | undefined {
		if (!forward) return undefined;
		let value = forward.get(key);
		if (!value) forward.set(key, (value = {}));
		return value;
	}

	function observe(database: string, key: string, kind: keyof Observation, position: number): void {
		if (database !== 'main' && database !== 'temp') return;
		const entries = observations[database];
		let value = entries.get(key);
		if (!value) entries.set(key, (value = { tableAt: -1, viewAt: -1 }));
		value[kind] = position;
	}

	function scopedObservation(database: string, key: string): ScopedObservation | undefined {
		if (!scoped) return undefined;
		let entries = scoped.get(database);
		if (!entries) scoped.set(database, (entries = new Map()));
		let observation = entries.get(key);
		if (!observation) entries.set(key, (observation = { blockers: [] }));
		return observation;
	}

	function invalidate(key: string, position: number, database?: string): void {
		changedNames.set(key, position);
		const first = firstObservation(key);
		if (first) first.blockedAt ??= position;
		if (database !== undefined) scopedObservation(database, key)?.blockers.push(position);
		else if (unscopedBlockers) {
			let blockers = unscopedBlockers.get(key);
			if (!blockers) unscopedBlockers.set(key, (blockers = []));
			blockers.push(position);
		}
	}

	return {
		databaseFor(name: SqliteIdentifier): BuiltinDatabase | 'blocked' | undefined {
			const key = identifierKey(name);
			const boundary = Math.max(rollbackAt, changedNames.get(key) ?? -1);
			for (const candidate of ['temp', 'main'] as const) {
				const observed = observations[candidate].get(key);
				if (!observed) continue;
				if (observed.viewAt <= boundary && observed.tableAt > boundary) return candidate;
				// A view or an invalidated declaration may still shadow the next database.
				return 'blocked';
			}
			return changedNames.has(key) ? 'blocked' : undefined;
		},
		// Call after recording the whole stream, and only when there was no prior evidence.
		forwardDatabaseFor(name: SqliteIdentifier, position: number): BuiltinDatabase | undefined {
			const first = forward?.get(identifierKey(name));
			if (!first || (first.main !== undefined && first.temp !== undefined)) return undefined;
			const database = first.temp !== undefined ? 'temp' : 'main';
			const declaredAt = first[database];
			const boundary = first.blockedAt ?? Infinity;
			if (
				declaredAt !== undefined &&
				declaredAt > position &&
				declaredAt < boundary &&
				!hasEvent(rollbacks, position + 1, declaredAt)
			) {
				return database;
			}
			return undefined;
		},
		// Qualification pins the database, but not which object a reused name addressed.
		hasScopedConflict(database: string, name: SqliteIdentifier, position: number): boolean {
			const key = identifierKey(name);
			const observation = scoped?.get(database)?.get(key);
			if (observation?.firstTableAt === undefined) return false;
			const first = observation.firstTableAt;
			// Earlier same-name changes can introduce an object, but an earlier rollback alone cannot.
			const start = first <= position ? first + 1 : 0;
			const end = Math.max(first, position);
			return (
				hasEvent(observation.blockers, start, end) ||
				hasEvent(unscopedBlockers?.get(key), start, end) ||
				hasEvent(rollbacks, Math.min(first, position) + 1, end)
			);
		},
		record(statement: SqliteStatement, position: number, alterDatabase?: string): void {
			switch (statement.type) {
				case 'CreateTable':
				case 'CreateView': {
					const database = declarationDatabase(statement.name, statement.temporary);
					if (database === undefined) break;
					const key = identifierKey(statement.name[statement.name.length - 1]);
					const isTable = statement.type === 'CreateTable';
					observe(database, key, isTable ? 'tableAt' : 'viewAt', position);
					const exact = scopedObservation(database, key);
					if (exact) {
						if (isTable) exact.firstTableAt ??= position;
						else exact.blockers.push(position);
					}
					const first = firstObservation(key);
					if (first) {
						// A preceding attached declaration is evidence against guessing a later built-in table.
						if (isTable && (database === 'main' || database === 'temp')) first[database] ??= position;
						else first.blockedAt ??= position;
					}
					break;
				}
				case 'AlterTable': {
					if (statement.action.type !== 'RenameTable' || statement.table.length > 2) break;
					const renamed = identifierKey(statement.action.name);
					invalidate(identifierKey(statement.table[statement.table.length - 1]), position, alterDatabase);
					invalidate(renamed, position, alterDatabase);
					// A rename destination may shadow main without a CREATE declaration.
					observe(alterDatabase ?? 'temp', renamed, 'tableAt', position);
					break;
				}
				case 'Drop':
					if (statement.name.length <= 2 && (statement.object === 'TABLE' || statement.object === 'VIEW')) {
						const database = statement.name.length === 2 ? identifierKey(statement.name[0]) : undefined;
						invalidate(identifierKey(statement.name[statement.name.length - 1]), position, database);
					}
					break;
				case 'Rollback':
					rollbackAt = position;
					if (trackForward) rollbacks.push(position);
					break;
			}
		},
	};
}

/** Observe unqualified reference targets before each statement changes the available evidence. */
export function scanRelationEvidence(statements: readonly SqliteStatement[], trackForward = false) {
	const evidence = createRelationEvidence(trackForward);
	const earlierDatabases = new Map<number, BuiltinDatabase | 'blocked'>();
	for (const [position, statement] of statements.entries()) {
		let alterDatabase: string | undefined;
		if (statement.type === 'CreateIndex' || statement.type === 'AlterTable') {
			const name = statement.type === 'CreateIndex' ? statement.name : statement.table;
			const table = statement.type === 'CreateIndex' ? statement.table : name[0];
			if (name.length === 1) {
				const observed = evidence.databaseFor(table);
				if (observed !== undefined) earlierDatabases.set(position, observed);
				if (observed !== 'blocked') alterDatabase = observed;
			} else alterDatabase = explicitDatabase(name);
		}
		evidence.record(statement, position, alterDatabase);
	}
	return { evidence, earlierDatabases };
}
