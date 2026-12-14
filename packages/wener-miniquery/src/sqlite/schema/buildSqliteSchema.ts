import type { SqliteIdentifier, SqliteName, SqliteStatement } from '../ast/types';
import type { SqliteColumnDefinition } from '../ddl/types';
import { createRelationEvidence, identifierKey } from './relation-evidence';
import type { SqliteSchema, SqliteSchemaDatabase, SqliteSchemaStatement, SqliteSchemaTable } from './types';

function dictionary<T>(): Record<string, T> {
	return Object.create(null);
}

/** Catalog SQLite DDL AST nodes without mutating the input. */
export function buildSqliteSchema(statements: readonly SqliteStatement[]): SqliteSchema {
	const databases = dictionary<SqliteSchemaDatabase>();
	function getDatabase(name: SqliteIdentifier): SqliteSchemaDatabase {
		return (databases[identifierKey(name)] ??= {
			name,
			tables: dictionary(),
			views: dictionary(),
			indexes: dictionary(),
		});
	}

	const main = getDatabase({ name: 'main' });
	const temp = getDatabase({ name: 'temp' });
	const implicitNames = new Set([main, temp]);
	const schema: SqliteSchema = {
		databases: databases as SqliteSchema['databases'],
		statements: [],
		unresolved: [],
	};
	const evidence = createRelationEvidence();

	function address(statement: SqliteSchemaStatement, name: SqliteName) {
		if (name.length === 1) return { name: name[0] };
		if (name.length === 2) {
			const database = getDatabase(name[0]);
			if (implicitNames.delete(database)) database.name = name[0];
			return { database, name: name[1] };
		}
		schema.unresolved.push({ statement, reason: 'Expected an object name with an optional database qualifier' });
		return undefined;
	}

	function table(database: SqliteSchemaDatabase, name: SqliteIdentifier): SqliteSchemaTable {
		return (database.tables[identifierKey(name)] ??= { name, definitions: [], indexes: [], alterations: [] });
	}

	function relationDatabase(
		statement: SqliteSchemaStatement,
		name: SqliteIdentifier,
	): SqliteSchemaDatabase | undefined {
		const database = evidence.databaseFor(name);
		if (database === 'main') return main;
		if (database === 'temp') return temp;
		schema.unresolved.push({
			statement,
			reason: 'The unqualified relation needs a known database; qualify the target.',
		});
		return undefined;
	}

	for (const [position, statement] of statements.entries()) {
		switch (statement.type) {
			case 'CreateTable':
			case 'CreateView': {
				schema.statements.push(statement);
				const target = address(statement, statement.name);
				if (!target) break;
				const { database = statement.temporary ? temp : main, name } = target;
				if (statement.temporary && database !== temp) {
					schema.unresolved.push({ statement, reason: 'TEMP declaration has a non-temp database qualifier' });
					break;
				}
				const key = identifierKey(name);
				evidence.record(statement, position);
				if (statement.type === 'CreateView') {
					const view = (database.views[key] ??= { name, definitions: [] });
					view.definitions.push(statement);
					break;
				}
				const columns = dictionary<SqliteColumnDefinition>();
				const columnOrder: string[] = [];
				for (const column of statement.columns ?? []) {
					columns[identifierKey(column.name)] ??= column;
					columnOrder.push(column.name.name);
				}
				table(database, name).definitions.push({
					statement,
					columns,
					columnOrder,
					columnsComplete: !!statement.columns,
				});
				break;
			}
			case 'CreateIndex': {
				schema.statements.push(statement);
				const target = address(statement, statement.name);
				if (!target) break;
				const database = target.database ?? relationDatabase(statement, statement.table);
				if (!database) break;
				const { name } = target;
				const index = (database.indexes[identifierKey(name)] ??= { name, definitions: [] });
				index.definitions.push(statement);
				table(database, statement.table).indexes.push(statement);
				break;
			}
			case 'AlterTable': {
				schema.statements.push(statement);
				const target = address(statement, statement.table);
				if (!target) break;
				const database = target.database ?? relationDatabase(statement, target.name);
				if (database) table(database, target.name).alterations.push(statement);
				evidence.record(statement, position, database && identifierKey(database.name));
				break;
			}
			case 'Drop': {
				schema.statements.push(statement);
				address(statement, statement.name);
				evidence.record(statement, position);
				break;
			}
			case 'Pragma':
				schema.statements.push(statement);
				address(statement, statement.name);
				break;
			case 'Begin':
			case 'Commit':
			case 'Savepoint':
			case 'Release':
				schema.statements.push(statement);
				break;
			case 'Rollback':
				evidence.record(statement, position);
				schema.statements.push(statement);
				break;
			case 'Select':
			case 'Values':
			case 'SetOperation':
			case 'Insert':
			case 'Update':
			case 'Delete':
			case 'Explain':
				break;
			default:
				statement satisfies never;
		}
	}
	return schema;
}
