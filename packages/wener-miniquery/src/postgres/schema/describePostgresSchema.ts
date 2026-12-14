import { definitionCount, describeColumns } from '../../schema/description';
import type { SchemaNamespace } from '../../schema/types';
import { quotedCompactPostgresDataFormatter } from '../formatDataStatement';
import type { PostgresDdlStatement } from '../types';
import type {
	DescribePostgresSchemaOptions,
	PostgresSchemaColumnDescription,
	PostgresSchemaDescription,
	PostgresSchemaObjectDescription,
} from './descriptionTypes';
import { collectTemporaryRelationNames, own, resolveRelationName } from './names';
import { collectRelationChanges } from './relationChanges';
import { resolvePostgresSchema } from './resolve';
import type { PostgresSchema, PostgresSchemaComment, PostgresSchemaNamespace } from './types';

const { formatPostgresExpr, formatPostgresName, formatPostgresType } = quotedCompactPostgresDataFormatter;

type Relation = Extract<PostgresSchemaObjectDescription, { type: 'table' | 'view' }>;
type Index = Extract<PostgresSchemaObjectDescription, { type: 'index' }>;
type Trigger = Extract<PostgresSchemaObjectDescription, { type: 'trigger' }>;
type IndexStatement = Extract<PostgresDdlStatement, { type: 'CreateIndex' }>;
type Address = SchemaNamespace & { name: string };
type CommentTarget = PostgresSchemaComment['target'];

function addressKey({ schema, name }: Address): string {
	return JSON.stringify([schema, name]);
}

function commentKey({ kind, schema, name, member }: CommentTarget): string {
	return JSON.stringify([kind, schema, name, member?.kind, member?.name]);
}

/** Project declarations and resolved metadata for display, without modifying the catalog or replaying schema changes. */
export function describePostgresSchema(
	schema: Readonly<PostgresSchema>,
	{ resolution = resolvePostgresSchema(schema) }: DescribePostgresSchemaOptions = {},
): PostgresSchemaDescription {
	const objects: PostgresSchemaObjectDescription[] = [];
	const comments = new Map<string, PostgresSchemaComment>();
	const detachedIndexes = new Map<string, Index>();
	const attachedAnonymousIndexes = new Set<number>();
	const relations = new Map<string, Relation | null>();
	const temporaryNames = collectTemporaryRelationNames(schema);
	let relationChanges: ReturnType<typeof collectRelationChanges> | undefined;

	for (const comment of resolution.comments) {
		const key = commentKey(comment.target);
		if ((comments.get(key)?.statementIndex ?? -1) <= comment.statementIndex) comments.set(key, comment);
	}

	function definedAddress(namespace: string | undefined, name: string): Address {
		return {
			name,
			...(namespace === undefined ? {} : { schema: namespace }),
			...(schema.database === undefined ? {} : { catalog: schema.database }),
		};
	}

	function commentFor(target: CommentTarget): { comment?: string | null } {
		const comment = comments.get(commentKey(target));
		return comment ? { comment: comment.value } : {};
	}

	function addRelation(value: Relation): void {
		const key = addressKey(value);
		relations.set(key, relations.has(key) || value.definitionCount ? null : value);
		objects.push(value);
	}

	function columnsFor(
		address: Address,
		kind: 'table' | 'view',
		names: readonly string[],
		typeOf?: (name: string) => string | undefined,
	): PostgresSchemaColumnDescription[] {
		return describeColumns(names, (name) => {
			const dataType = typeOf?.(name);
			return {
				...(dataType === undefined ? {} : { dataType }),
				...commentFor({ ...address, kind, member: { kind: 'column', name } }),
			};
		});
	}

	function describeIndex(statement: IndexStatement, address: Address | undefined): Index {
		const result: Index = {
			type: 'index',
			...(statement.name === undefined ? {} : { name: statement.name }),
			...address,
			terms: statement.keys.map((key) => ({
				...(key.kind === 'Column' ? { column: key.column } : { expression: formatPostgresExpr(key.expr) }),
				...(key.collation === undefined ? {} : { collation: formatPostgresName(key.collation) }),
				...(key.direction === undefined ? {} : { direction: key.direction }),
			})),
		};
		if (statement.unique) result.unique = true;
		if (statement.where) result.partial = true;
		if (statement.include) result.include = [...statement.include];
		if (statement.nulls) result.nulls = statement.nulls;
		if (address) Object.assign(result, commentFor({ ...address, kind: 'index' }));
		return result;
	}

	function addNamedObjects(
		type: 'schema' | 'extension' | 'sequence' | 'function',
		entries: Readonly<Record<string, { definitions: readonly unknown[] }>>,
		namespace?: string,
	): void {
		for (const [name, entry] of Object.entries(entries)) {
			if (!entry.definitions.length) continue;
			const address = definedAddress(namespace, name);
			objects.push({
				type,
				...address,
				...definitionCount(entry.definitions.length),
				...(type === 'function' ? {} : commentFor({ ...address, kind: type })),
			});
		}
	}

	function addNamespace(namespace: PostgresSchemaNamespace, name?: string): void {
		for (const [tableName, table] of Object.entries(namespace.tables)) {
			if (!table.definitions.length) continue;
			const address = definedAddress(name, tableName);
			const definition = table.definitions.length === 1 ? table.definitions[0] : undefined;
			const statement = definition?.statement;
			const columns =
				statement?.kind === 'AsQuery'
					? columnsFor(address, 'table', statement.columns ?? [])
					: columnsFor(address, 'table', definition?.columnOrder ?? [], (columnName) => {
							const column = definition && own(definition.columns, columnName);
							return column && formatPostgresType(column.dataType);
						});
			addRelation({
				type: 'table',
				...address,
				...definitionCount(table.definitions.length),
				...commentFor({ ...address, kind: 'table' }),
				columns,
				columnsComplete: !!definition?.columnsComplete && columns.length === definition.columnOrder.length,
			});
		}
		for (const [viewName, view] of Object.entries(namespace.views)) {
			if (!view.definitions.length) continue;
			const address = definedAddress(name, viewName);
			const columns = view.definitions.length === 1 ? view.definitions[0]?.columns : undefined;
			addRelation({
				type: 'view',
				...address,
				...definitionCount(view.definitions.length),
				...commentFor({ ...address, kind: 'view' }),
				columns: columnsFor(address, 'view', columns ?? []),
				// A partial alias list does not prove the number of columns produced by the query.
				columnsComplete: false,
			});
		}
		for (const [typeName, entry] of Object.entries(namespace.types)) {
			if (!entry.definitions.length) continue;
			const address = definedAddress(name, typeName);
			const values = entry.definitions.length === 1 ? entry.definitions[0]?.values : undefined;
			objects.push({
				type: 'enum',
				...address,
				...definitionCount(entry.definitions.length),
				...commentFor({ ...address, kind: 'type' }),
				...(values === undefined ? {} : { values: [...values] }),
			});
		}
		addNamedObjects('sequence', namespace.sequences, name);
		addNamedObjects('function', namespace.functions, name);
		for (const [indexName, entry] of Object.entries(namespace.indexes)) {
			if (!entry.definitions.length) continue;
			const address = definedAddress(name, indexName);
			const index: Index =
				entry.definitions.length === 1
					? describeIndex(entry.definitions[0]!, address)
					: { type: 'index', ...address, ...definitionCount(entry.definitions.length) };
			detachedIndexes.set(addressKey(address), index);
		}
	}

	function safeOwner(path: readonly string[], target: Address): boolean {
		const owner = resolveRelationName(path, schema, temporaryNames);
		if ('reason' in owner || owner.name !== target.name || owner.schema !== target.schema) return false;
		// Tables, views, sequences and indexes share the relation namespace in PostgreSQL.
		const namespace = owner.schema === undefined ? schema.unqualified : own(schema.schemas, owner.schema);
		return (
			!!namespace &&
			!own(namespace.indexes, owner.name)?.definitions.length &&
			!own(namespace.sequences, owner.name)?.definitions.length
		);
	}

	const namespaces: [string | undefined, PostgresSchemaNamespace][] = [
		[undefined, schema.unqualified],
		...Object.entries(schema.schemas),
	];
	addNamedObjects('schema', schema.schemas);
	addNamedObjects('extension', schema.extensions);
	for (const [name, namespace] of namespaces) addNamespace(namespace, name);

	for (const key of resolution.keys) {
		// Unique indexes are represented by their index declarations, not repeated as constraints.
		if (key.origin.kind === 'unique-index') continue;
		const parent = relations.get(addressKey(key.target));
		if (parent?.type !== 'table') continue;
		const name = key.name;
		(parent.children ??= []).push({
			type: key.kind,
			columns: key.terms.flatMap((term) => (term.kind === 'column' ? [term.requested] : [])),
			...(name === undefined ? {} : { name, ...commentFor({ ...key.target, member: { kind: 'constraint', name } }) }),
			...(key.include === undefined ? {} : { include: key.include.map(({ requested }) => requested) }),
			...(key.nulls === undefined ? {} : { nulls: key.nulls }),
		});
	}

	for (const link of resolution.links) {
		if (link.kind !== 'index' || link.target.kind !== 'table') continue;
		const statement = schema.statements[link.statementIndex];
		if (statement?.type !== 'CreateIndex') continue;
		const parent = relations.get(addressKey(link.target));
		if (parent?.type !== 'table' || !safeOwner(statement.table, link.target)) continue;
		if (statement.name === undefined) {
			(parent.children ??= []).push(describeIndex(statement, undefined));
			attachedAnonymousIndexes.add(link.statementIndex);
			continue;
		}
		const id = addressKey({ schema: link.target.schema, name: statement.name });
		const index = detachedIndexes.get(id);
		if (index && !index.definitionCount) {
			(parent.children ??= []).push(index);
			detachedIndexes.delete(id);
		}
	}

	for (const [name, namespace] of namespaces) {
		for (const [relationName, triggers] of Object.entries(namespace.triggers)) {
			const owner = definedAddress(name, relationName);
			const parent = relations.get(addressKey(owner));
			for (const [triggerName, entry] of Object.entries(triggers)) {
				if (!entry.definitions.length) continue;
				const trigger: Trigger = {
					type: 'trigger',
					...definedAddress(name, triggerName),
					relation: relationName,
					...definitionCount(entry.definitions.length),
				};
				if (
					parent &&
					entry.definitions.every((definition) => safeOwner(definition.table, owner)) &&
					!(relationChanges ??= collectRelationChanges(schema, temporaryNames)).triggerOwnerUncertain(
						owner,
						triggerName,
					)
				) {
					Object.assign(
						trigger,
						commentFor({ ...owner, kind: parent.type, member: { kind: 'trigger', name: triggerName } }),
					);
					(parent.children ??= []).push(trigger);
				} else objects.push(trigger);
			}
		}
	}
	for (const index of detachedIndexes.values()) objects.push(index);
	for (const { statement } of schema.unresolved) {
		if (statement.type !== 'CreateIndex' && statement.type !== 'CreateTrigger') continue;
		// A trigger on a colliding table and view may already be indexed at the known address.
		if (!('reason' in resolveRelationName(statement.table, schema, temporaryNames))) continue;
		if (statement.type === 'CreateIndex') {
			if (statement.name !== undefined) objects.push(describeIndex(statement, undefined));
		} else {
			const relation = statement.table.at(-1);
			objects.push({ type: 'trigger', name: statement.name, ...(relation === undefined ? {} : { relation }) });
		}
	}
	// Anonymous declarations cannot be recovered by index name; use occurrence positions even after a JSON round trip.
	for (const [position, statement] of schema.statements.entries()) {
		if (statement.type !== 'CreateIndex' || statement.name !== undefined || attachedAnonymousIndexes.has(position)) {
			continue;
		}
		const relation = statement.table.at(-1);
		objects.push({ ...describeIndex(statement, undefined), ...(relation === undefined ? {} : { relation }) });
	}

	return {
		...(schema.database === undefined ? {} : { database: schema.database }),
		objects,
		diagnostics: resolution.diagnostics.map(({ source, target, ...diagnostic }) => ({
			...diagnostic,
			...(source === undefined ? {} : { source: [...source] }),
			...(target === undefined ? {} : { target: [...target] }),
		})),
	};
}
