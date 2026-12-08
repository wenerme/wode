import { resolveMetadata } from './metadata';
import { collectTemporaryRelationNames, own, resolveDeclaration, resolveRelationName } from './names';
import { collectRelationChanges } from './relationChanges';
import type {
	PostgresSchema,
	PostgresSchemaLink,
	PostgresSchemaResolution,
	PostgresSchemaResolutionDiagnostic,
	PostgresSchemaTableDefinition,
} from './types';

type Source = { path: readonly string[]; location: ReturnType<typeof resolveDeclaration> };
type Column = PostgresSchemaTableDefinition['columns'][string];
type ForeignKey = Extract<Column['constraints'][number], { kind: 'ForeignKey' }>;
type Reference = {
	kind: PostgresSchemaLink['kind'];
	path: readonly string[];
	source?: Source;
	name?: string;
	sourceColumns?: readonly string[];
	columns?: readonly string[];
};

function explicitPrimaryKey({ statement }: PostgresSchemaTableDefinition): readonly string[] | null {
	if (statement.kind !== 'Definition') return null;
	let columns: readonly string[] | null = null;
	for (const element of statement.elements) {
		if (element.kind === 'PrimaryKey') {
			if (columns) return null;
			columns = element.columns;
		} else if (element.kind === 'Column') {
			for (const constraint of element.constraints) {
				if (constraint.kind !== 'PrimaryKey') continue;
				if (columns) return null;
				columns = [element.name];
			}
		}
	}
	return columns?.length ? columns : null;
}

/** Resolve DDL links, comments and keys, including forward references, without modifying the catalog. */
export function resolvePostgresSchema(schema: Readonly<PostgresSchema>): PostgresSchemaResolution {
	const links: PostgresSchemaLink[] = [];
	const diagnostics: PostgresSchemaResolutionDiagnostic[] = [];
	const temporaryNames = collectTemporaryRelationNames(schema);
	const relationChanges = collectRelationChanges(schema, temporaryNames);
	// Legacy links use CREATE evidence, even when metadata can bind an ALTER ADD declaration.
	const columnPositions = new WeakMap<PostgresSchemaTableDefinition, ReadonlyMap<string, number | null>>();
	const primaryKeys = new WeakMap<PostgresSchemaTableDefinition, readonly string[] | null>();

	function getColumnPositions(definition: PostgresSchemaTableDefinition): ReadonlyMap<string, number | null> {
		const cached = columnPositions.get(definition);
		if (cached) return cached;
		const names = definition.statement.kind === 'AsQuery' ? definition.statement.columns : definition.columnOrder;
		const positions = new Map<string, number | null>();
		names?.forEach((name, index) => positions.set(name, positions.has(name) ? null : index));
		columnPositions.set(definition, positions);
		return positions;
	}

	function getPrimaryKey(definition: PostgresSchemaTableDefinition): readonly string[] | null {
		const cached = primaryKeys.get(definition);
		if (cached !== undefined) return cached;
		const columns = explicitPrimaryKey(definition);
		primaryKeys.set(definition, columns);
		return columns;
	}

	function resolveReference(statementIndex: number, referenceIndex: number, reference: Reference): void {
		const { kind, path, source, name, sourceColumns } = reference;
		const location = { kind, statementIndex, referenceIndex };
		function diagnose(code: PostgresSchemaResolutionDiagnostic['code'], message: string, column?: string) {
			const diagnostic: PostgresSchemaResolutionDiagnostic = { ...location, code, message, target: [...path] };
			if (column !== undefined) diagnostic.column = column;
			diagnostics.push(diagnostic);
		}

		let sourceTable: PostgresSchemaLink['sourceTable'];
		if (source) {
			if ('reason' in source.location) {
				diagnostics.push({
					...location,
					code: 'unresolved-namespace',
					message: `Source table: ${source.location.reason}`,
					source: [...source.path],
				});
			} else {
				sourceTable = source.location;
			}
		}

		const target = resolveRelationName(path, schema, temporaryNames);
		if ('reason' in target) {
			diagnose('unresolved-namespace', target.reason);
			return;
		}
		const namespace = target.schema === undefined ? schema.unqualified : own(schema.schemas, target.schema);
		const tables = namespace && own(namespace.tables, target.name)?.definitions;
		const tableCount = tables?.length ?? 0;
		const viewCount = (namespace && own(namespace.views, target.name)?.definitions.length) ?? 0;
		if (tableCount > 1 || (tableCount > 0 && viewCount > 0) || (kind === 'like' && viewCount > 1)) {
			diagnose('ambiguous-table', `Multiple declarations match ${JSON.stringify(path)}`);
			return;
		}
		const definition = tables?.[0];
		if (!definition && !(kind === 'like' && viewCount === 1)) {
			diagnose(
				'missing-table',
				`No ${kind === 'like' ? 'table or view' : 'table'} declaration for ${JSON.stringify(path)}`,
			);
			return;
		}
		if (relationChanges.conflicts(target, path, statementIndex)) {
			diagnose('ambiguous-table', `A name change makes the declaration of ${JSON.stringify(path)} uncertain`);
			return;
		}

		const link: PostgresSchemaLink = { ...location, target: { ...target, kind: definition ? 'table' : 'view' } };
		if (sourceTable) link.sourceTable = { ...sourceTable };
		if (name !== undefined) link.name = name;
		if (sourceColumns !== undefined) link.sourceColumns = [...sourceColumns];
		links.push(link);
		if (!definition) return;

		let columns = reference.columns;
		if (kind === 'foreign-key' && columns === undefined) {
			const primaryKey = getPrimaryKey(definition);
			if (!primaryKey) {
				diagnose('implicit-primary-key', `Cannot identify a unique explicit primary key for ${JSON.stringify(path)}`);
				return;
			}
			columns = primaryKey;
		}
		if (columns === undefined) return;
		if (columns.length === 0) {
			link.columns = [];
			return;
		}
		const positions = getColumnPositions(definition);
		link.columns = columns.map((requested) => {
			const position = positions.get(requested);
			if (position === null) {
				diagnose('ambiguous-column', `Multiple declarations match column ${JSON.stringify(requested)}`, requested);
			} else if (definition.statement.kind === 'AsQuery' && position !== undefined) {
				return { requested, column: requested, aliasIndex: position };
			} else if (Object.hasOwn(definition.columns, requested)) {
				return { requested, column: requested };
			} else if (definition.columnsComplete) {
				diagnose('missing-column', `No declaration for column ${JSON.stringify(requested)}`, requested);
			} else {
				diagnose(
					'incomplete-columns',
					`Column ${JSON.stringify(requested)} is absent from an incomplete column list`,
					requested,
				);
			}
			return { requested };
		});
	}

	// Track occurrence positions even if the same AST node was supplied more than once.
	schema.statements.forEach((statement, statementIndex) => {
		let referenceIndex = 0;
		const resolve = (reference: Reference) => resolveReference(statementIndex, referenceIndex++, reference);
		function resolveForeignKey(source: Source, constraint: ForeignKey, sourceColumns: readonly string[]) {
			resolve({
				kind: 'foreign-key',
				path: constraint.references.table,
				source,
				name: constraint.name,
				sourceColumns,
				columns: constraint.references.columns,
			});
		}
		function resolveColumn(source: Source, column: Column) {
			for (const constraint of column.constraints) {
				if (constraint.kind === 'ForeignKey') resolveForeignKey(source, constraint, [column.name]);
			}
		}
		switch (statement.type) {
			case 'CreateTable': {
				if (statement.kind !== 'Definition') break;
				const source = { path: statement.name, location: resolveDeclaration(statement, schema) };
				for (const element of statement.elements) {
					if (element.kind === 'Column') {
						resolveColumn(source, element);
					} else if (element.kind === 'ForeignKey') {
						resolveForeignKey(source, element, element.columns);
					} else if (element.kind === 'Like') {
						resolve({ kind: 'like', path: element.table, source });
					}
				}
				for (const path of statement.inherits ?? []) resolve({ kind: 'inherits', path, source });
				break;
			}
			case 'AlterTable': {
				const source = {
					path: statement.table,
					location: resolveRelationName(statement.table, schema, temporaryNames),
				};
				for (const action of statement.actions) {
					if (action.kind === 'AddColumn') {
						resolveColumn(source, action.column);
					} else if (action.kind === 'AddConstraint' && action.constraint.kind === 'ForeignKey') {
						resolveForeignKey(source, action.constraint, action.constraint.columns);
					}
				}
				break;
			}
			case 'CreateIndex': {
				const columns: string[] = [];
				for (const key of statement.keys) if (key.kind === 'Column') columns.push(key.column);
				for (const column of statement.include ?? []) columns.push(column);
				resolve({ kind: 'index', path: statement.table, name: statement.name, columns });
				break;
			}
		}
	});
	const { comments, keys, diagnostics: metadataDiagnostics } = resolveMetadata(schema, temporaryNames, relationChanges);
	if (!metadataDiagnostics.length) return { links, diagnostics, comments, keys };
	// Keep legacy diagnostics first within the same statement while preserving both streams' order.
	const merged: PostgresSchemaResolutionDiagnostic[] = [];
	let metadataIndex = 0;
	for (const diagnostic of diagnostics) {
		while (
			metadataIndex < metadataDiagnostics.length &&
			metadataDiagnostics[metadataIndex].statementIndex < diagnostic.statementIndex
		) {
			merged.push(metadataDiagnostics[metadataIndex++]);
		}
		merged.push(diagnostic);
	}
	for (; metadataIndex < metadataDiagnostics.length; metadataIndex++) merged.push(metadataDiagnostics[metadataIndex]);
	return { links, diagnostics: merged, comments, keys };
}
