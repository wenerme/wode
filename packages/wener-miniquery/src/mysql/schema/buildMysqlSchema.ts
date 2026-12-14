import type { MysqlDialect } from '../ast/const';
import type { CreateStatement, QualifiedName, Statement } from '../ast/types';
import {
	type MysqlSchemaColumn,
	type MysqlSchemaTableItem,
	readMysqlAlterAction,
	readMysqlColumnNames,
	readMysqlIndexParts,
	readMysqlTableItems,
} from './definitions';

import type {
	BuildMysqlSchemaOptions,
	MysqlSchema,
	MysqlSchemaDatabase,
	MysqlSchemaTable,
	MysqlSchemaTableDefinition,
	MysqlSchemaView,
} from './types';

/** Collect declarations from native MySQL AST nodes without modifying them. */
export function buildMysqlSchema(statements: readonly Statement[], options: BuildMysqlSchemaOptions = {}): MysqlSchema {
	const schema: MysqlSchema = {
		databases: record(),
		catalogs: record(),
		unqualified: database(),
		statements: [],
		unresolved: [],
	};
	const dialect = options.dialect ?? 'mysql';
	if (options.dialect !== undefined) schema.dialect = options.dialect;
	if (options.defaultDatabase !== undefined) schema.defaultDatabase = options.defaultDatabase;
	if (options.defaultCatalog !== undefined) schema.defaultCatalog = options.defaultCatalog;
	let defaultDatabase = options.defaultDatabase;
	let defaultCatalog = options.defaultCatalog;

	function namespace(catalogName: string | undefined, name: string | undefined): MysqlSchemaDatabase {
		const owner =
			catalogName === undefined
				? schema
				: (schema.catalogs[catalogName] ??= {
						name: catalogName,
						databases: record(),
						unqualified: database(),
					});
		return name === undefined ? owner.unqualified : (owner.databases[name] ??= database(name));
	}

	function relationNamespace(name: QualifiedName): MysqlSchemaDatabase {
		return namespace(name.catalog ?? defaultCatalog, name.db ?? defaultDatabase);
	}

	function table(name: QualifiedName): MysqlSchemaTable {
		return (relationNamespace(name).tables[name.name] ??= {
			name: name.name,
			definitions: [],
			indexes: record(),
			alterations: [],
		});
	}

	function view(name: QualifiedName): MysqlSchemaView {
		return (relationNamespace(name).views[name.name] ??= { name: name.name, definitions: [], alterations: [] });
	}

	for (const statement of statements) {
		switch (statement.type) {
			case 'Use':
				defaultDatabase = statement.db;
				defaultCatalog = statement.catalog ?? defaultCatalog;
				break;
			case 'Create':
				if (statement.object === 'TABLE') {
					const definition = describeTable(statement, dialect);
					table(statement.name).definitions.push(definition);
					if (definition.items.some(incompleteTableItem)) {
						schema.unresolved.push({ statement, reason: 'Some table definition elements could not be fully indexed.' });
					}
				} else if (statement.object === 'VIEW') {
					const columns = statement.definition !== undefined ? readMysqlColumnNames(statement.definition) : undefined;
					view(statement.name).definitions.push({ statement, columns });
					if (statement.definition !== undefined && !columns) {
						schema.unresolved.push({ statement, reason: 'The view column list could not be indexed.' });
					}
				} else {
					// The parser keeps the database qualifier in `db` for CREATE DATABASE catalog.db.
					const { catalog, db, name } = statement.name;
					if (catalog !== undefined && db !== undefined) {
						schema.unresolved.push({ statement, reason: 'A database declaration has more than two name parts.' });
					} else {
						namespace(catalog ?? db ?? defaultCatalog, name).definitions.push(statement);
					}
				}
				break;
			case 'CreateIndex': {
				const indexes = table(statement.table).indexes;
				const parts = statement.definition !== undefined ? readMysqlIndexParts(statement.definition) : undefined;
				(indexes[statement.index] ??= []).push({ statement, parts });
				if (statement.definition !== undefined && (!parts?.length || parts.some(({ kind }) => kind === 'Raw'))) {
					schema.unresolved.push({ statement, reason: 'The index key list could not be indexed.' });
				}
				break;
			}
			case 'AlterTable': {
				const actions = statement.actions ?? [{ action: statement.action, renameTo: statement.renameTo }];
				table(statement.table).alterations.push({
					statement,
					actions: actions.map((action) => ({ action, ...readMysqlAlterAction(action.action, dialect) })),
				});
				break;
			}
			case 'Alter':
				if (statement.object === 'VIEW') {
					view(statement.name).alterations.push(statement);
				} else {
					const name = statement.name ?? defaultDatabase;
					if (name === undefined) {
						schema.unresolved.push({ statement, reason: 'ALTER DATABASE has no database context.' });
					} else {
						namespace(defaultCatalog, name).alterations.push(statement);
					}
				}
				break;
			case 'Unknown':
				schema.unresolved.push({ statement, reason: 'The SQL parser retained this statement as opaque text.' });
				break;
			case 'Drop':
			case 'DropIndex':
			case 'Rename':
			case 'Set':
				break;
			default:
				continue;
		}
		schema.statements.push(statement);
	}
	return schema;
}

function describeTable(statement: CreateStatement, dialect: MysqlDialect): MysqlSchemaTableDefinition {
	const items = statement.definition === undefined ? [] : readMysqlTableItems(statement.definition, dialect);
	const columns = record<MysqlSchemaColumn>();
	const columnOrder: string[] = [];
	for (const item of items) {
		if (item.kind !== 'Column') continue;
		columns[item.name] ??= item;
		columnOrder.push(item.name);
	}
	return {
		statement,
		items,
		columns,
		columnOrder,
		like: statement.like ?? items.find((item) => item.kind === 'Like')?.table,
		columnsComplete:
			!!statement.definition &&
			!statement.like &&
			!statement.query &&
			items.every((item) => item.kind !== 'Raw' && item.kind !== 'Like'),
	};
}

function incompleteTableItem(item: MysqlSchemaTableItem): boolean {
	if (item.kind === 'Raw' || (item.kind === 'ForeignKey' && !item.reference?.columns)) return true;
	if (item.kind === 'Column') {
		return item.attributes.some(
			(attr) => attr.kind === 'References' && (!attr.reference || attr.reference.columnsOpaque),
		);
	}
	return 'parts' in item && (!item.parts.length || item.parts.some(({ kind }) => kind === 'Raw'));
}

function database(name?: string): MysqlSchemaDatabase {
	return { name, definitions: [], alterations: [], tables: record(), views: record() };
}

function record<T>(): Record<string, T> {
	return Object.create(null);
}
