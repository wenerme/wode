import { definitionCount, describeColumns } from '../../schema/description';
import type {
	SchemaChildDescription,
	SchemaIndexDescription,
	SchemaIndexTerm,
	SchemaNamespace,
	SchemaObjectDescription,
} from '../../schema/types';
import { mysqlColumnKey } from './columnKey';
import { readDdlCommentValue, readDdlOptionComment } from './ddlComments';
import type { MysqlSchemaKeyPart, MysqlSchemaTableItem } from './definitions';
import type { DescribeMysqlSchemaOptions, MysqlSchemaDescription } from './descriptionTypes';
import { resolveMysqlSchema } from './resolve';
import type { MysqlSchema, MysqlSchemaDatabase, MysqlSchemaIndex } from './types';

function own<T>(dict: Readonly<Record<string, T>> | undefined, name: string): T | undefined {
	return dict && Object.hasOwn(dict, name) ? dict[name] : undefined;
}

function sharedNamespace(schema: string | undefined, catalog: string | undefined, previous?: SchemaNamespace) {
	return {
		...(schema !== undefined && (!previous || previous.schema === schema) ? { schema } : {}),
		...(catalog !== undefined && (!previous || previous.catalog === catalog) ? { catalog } : {}),
	};
}

function indexTerms(parts: readonly MysqlSchemaKeyPart[] | undefined): SchemaIndexTerm[] | undefined {
	if (!parts?.length) return undefined;
	const terms: SchemaIndexTerm[] = [];
	for (const part of parts) {
		if (part.kind === 'Raw') return undefined;
		const order = part.direction === undefined ? {} : { direction: part.direction };
		if (part.kind === 'Expression') terms.push({ expression: part.expression, ...order });
		else {
			terms.push({
				column: part.name,
				...(part.prefixLength === undefined ? {} : { prefixLength: part.prefixLength }),
				...order,
			});
		}
	}
	return terms;
}

function inlineChildren(items: readonly MysqlSchemaTableItem[]): SchemaChildDescription[] {
	const children: SchemaChildDescription[] = [];
	for (const item of items) {
		if (item.kind === 'Column') {
			for (const { kind } of item.attributes) {
				if (kind === 'PrimaryKey' || kind === 'Unique') {
					children.push({ type: kind === 'PrimaryKey' ? 'primary-key' : 'unique', columns: [item.name] });
				}
			}
			continue;
		}
		if (!('parts' in item) || item.kind === 'ForeignKey') continue;
		const terms = indexTerms(item.parts);
		const name = item.name ?? item.constraintName;
		const details = { ...(name === undefined ? {} : { name }), ...readDdlOptionComment(item.options) };
		if (item.kind === 'PrimaryKey' || item.kind === 'Unique') {
			children.push({
				type: item.kind === 'PrimaryKey' ? 'primary-key' : 'unique',
				...details,
				columns: terms?.flatMap((term) => ('column' in term ? [term.column] : [])) ?? [],
				...(terms?.some((term) => 'expression' in term || term.prefixLength !== undefined || term.direction)
					? { terms }
					: {}),
			});
		} else children.push({ type: 'index', ...details, ...(terms === undefined ? {} : { terms }) });
	}
	return children;
}

/** Project MySQL or Doris declarations for display. Only written qualifiers and USE add namespace fields. */
export function describeMysqlSchema(
	schema: Readonly<MysqlSchema>,
	{ resolution = resolveMysqlSchema(schema) }: DescribeMysqlSchemaOptions = {},
): MysqlSchemaDescription {
	const objects: SchemaObjectDescription[] = [];
	const sourceNamespaces = new WeakMap<readonly unknown[], SchemaNamespace>();
	const boundIndexes = new WeakSet<readonly MysqlSchemaIndex[]>();
	const indexLinks = new Map(
		resolution.links
			.filter(
				({ kind, statementIndex }) => kind === 'index' && schema.statements[statementIndex]?.type === 'CreateIndex',
			)
			.map((link) => [link.statementIndex, link.target]),
	);
	const mysql = schema.dialect !== 'doris';
	const columnKey = (name: string) => mysqlColumnKey(name, mysql);
	let useDatabase: string | undefined;
	let useCatalog: string | undefined;

	function database(catalog: string | undefined, db: string | undefined): MysqlSchemaDatabase | undefined {
		const owner = catalog === undefined ? schema : own(schema.catalogs, catalog);
		return db === undefined ? owner?.unqualified : own(owner?.databases, db);
	}

	function remember(declarations: readonly unknown[], db: string | undefined, catalog: string | undefined): void {
		// Repeated declarations share a display entry, so show only qualifiers on which they agree.
		sourceNamespaces.set(declarations, sharedNamespace(db, catalog, sourceNamespaces.get(declarations)));
	}

	for (const [position, statement] of schema.statements.entries()) {
		if (statement.type === 'Use') {
			useDatabase = statement.db;
			useCatalog = statement.catalog ?? useCatalog;
			continue;
		}
		if (statement.type !== 'Create' && statement.type !== 'CreateIndex') continue;
		if (statement.type === 'Create' && statement.object === 'DATABASE') {
			const { catalog, db, name } = statement.name;
			if (catalog !== undefined && db !== undefined) continue;
			const statedCatalog = catalog ?? db ?? useCatalog;
			const entry = database(statedCatalog ?? schema.defaultCatalog, name);
			if (entry) remember(entry.definitions, undefined, statedCatalog);
			continue;
		}
		const name = statement.type === 'Create' ? statement.name : statement.table;
		const db = name.db ?? useDatabase;
		const catalog = name.catalog ?? useCatalog;
		// Initial context is used for native catalog lookup, not as source qualification.
		const actualDb = db ?? schema.defaultDatabase;
		const actualCatalog = catalog ?? schema.defaultCatalog;
		const space = database(actualCatalog, actualDb);
		if (!space) continue;
		if (statement.type === 'Create') {
			const relation = statement.object === 'TABLE' ? own(space.tables, name.name) : own(space.views, name.name);
			if (relation) remember(relation.definitions, db, catalog);
		} else {
			const owner = own(space.tables, name.name);
			const indexes = own(owner?.indexes, statement.index);
			if (!indexes) continue;
			remember(indexes, db, catalog);
			const target = indexLinks.get(position);
			if (
				indexes.length === 1 &&
				owner?.definitions.length === 1 &&
				target?.name === name.name &&
				target.database === actualDb &&
				target.catalog === actualCatalog
			) {
				boundIndexes.add(indexes);
			}
		}
	}

	function addDatabase(db: MysqlSchemaDatabase): void {
		if (db.name !== undefined && db.definitions.length) {
			objects.push({
				type: 'schema',
				name: db.name,
				...sourceNamespaces.get(db.definitions),
				...definitionCount(db.definitions.length),
			});
		}
		for (const table of Object.values(db.tables)) {
			const { definitions } = table;
			const definition = definitions.length === 1 ? definitions[0] : undefined;
			const children = definition ? inlineChildren(definition.items) : [];
			type IndexGroup = {
				name: string;
				firstBucket: readonly MysqlSchemaIndex[];
				count: number;
				namespace: SchemaNamespace;
			};
			const indexGroups = new Map<string, IndexGroup>();
			for (const [name, indexes] of Object.entries(table.indexes)) {
				if (!indexes.length) continue;
				// MySQL index names are case-insensitive within one table. Keep the first spelling for display.
				const key = mysql ? columnKey(name) : name;
				const namespace = sourceNamespaces.get(indexes) ?? {};
				const group = indexGroups.get(key);
				if (group) {
					group.count += indexes.length;
					group.namespace = sharedNamespace(namespace.schema, namespace.catalog, group.namespace);
				} else indexGroups.set(key, { name, firstBucket: indexes, count: indexes.length, namespace });
			}
			for (const { name, firstBucket, count, namespace } of indexGroups.values()) {
				const index = count === 1 ? firstBucket[0] : undefined;
				const terms = indexTerms(index?.parts);
				const display: SchemaIndexDescription = {
					type: 'index',
					name,
					...namespace,
					...definitionCount(count),
					...(terms === undefined ? {} : { terms }),
					...(index?.statement.unique ? { unique: true } : {}),
					...readDdlOptionComment(index?.statement.options),
				};
				if (count === 1 && boundIndexes.has(firstBucket)) children.push(display);
				else objects.push({ ...display, relation: table.name });
			}
			if (!definitions.length) continue;
			const columns = describeColumns(
				definition?.columnOrder ?? [],
				(name) => {
					const column = own(definition?.columns, name);
					if (!column) return {};
					return {
						dataType: column.dataType,
						...readDdlCommentValue(column.attributes.findLast(({ kind }) => kind === 'Comment')?.value),
					};
				},
				columnKey,
			);
			objects.push({
				type: 'table',
				name: table.name,
				...sourceNamespaces.get(definitions),
				...definitionCount(definitions.length),
				...readDdlOptionComment(definition?.statement.options),
				columns,
				columnsComplete: !!definition?.columnsComplete && columns.length === definition.columnOrder.length,
				...(children.length ? { children } : {}),
			});
		}
		for (const view of Object.values(db.views)) {
			if (!view.definitions.length) continue;
			const columns = view.definitions.length === 1 ? view.definitions[0]?.columns : undefined;
			objects.push({
				type: 'view',
				name: view.name,
				...sourceNamespaces.get(view.definitions),
				...definitionCount(view.definitions.length),
				columns: describeColumns(columns ?? [], undefined, columnKey),
				columnsComplete: false,
			});
		}
	}

	addDatabase(schema.unqualified);
	for (const db of Object.values(schema.databases)) addDatabase(db);
	for (const catalog of Object.values(schema.catalogs)) {
		addDatabase(catalog.unqualified);
		for (const db of Object.values(catalog.databases)) addDatabase(db);
	}
	return {
		objects,
		diagnostics: resolution.diagnostics.map(({ target, ...diagnostic }) => ({
			...diagnostic,
			...(target === undefined ? {} : { target: { ...target } }),
		})),
	};
}
