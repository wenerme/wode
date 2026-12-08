import type { PostgresDdlStatement, PostgresStatement } from '../types';
import { collectTemporaryRelationNames, resolveDeclaration, resolveName, resolveRelationName } from './names';
import type {
	BuildPostgresSchemaOptions,
	PostgresSchema,
	PostgresSchemaFunction,
	PostgresSchemaNamespace,
	PostgresSchemaTable,
	PostgresSchemaTableDefinition,
	PostgresSchemaTrigger,
} from './types';

function record<T>(): Record<string, T> {
	return Object.create(null);
}

type ObjectHistory = Pick<PostgresSchemaTable, 'comments' | 'drops'>;
type RelationHistory = Pick<PostgresSchemaTable, 'comments' | 'triggers' | 'grants'>;

function object<T>(): ObjectHistory & { definitions: T[] } {
	return { definitions: [], comments: [], drops: [] };
}

function relation<T>(): ObjectHistory & RelationHistory & { definitions: T[] } {
	return { ...object<T>(), triggers: [], grants: [] };
}

function table(): PostgresSchemaTable {
	return { ...relation(), alterations: [], indexes: [] };
}

function namespace(): PostgresSchemaNamespace {
	return {
		tables: record(),
		views: record(),
		indexes: record(),
		types: record(),
		sequences: record(),
		functions: record(),
		triggers: record(),
	};
}

const schemaStatementTypes = {
	CreateTable: true,
	CreateView: true,
	CreateIndex: true,
	CreateSchema: true,
	CreateExtension: true,
	CreateEnum: true,
	CreateSequence: true,
	CreateFunction: true,
	CreateTrigger: true,
	AlterTable: true,
	GrantTable: true,
	Comment: true,
	Drop: true,
	Do: true,
	Set: true,
	Transaction: true,
} satisfies Record<PostgresDdlStatement['type'], true>;

function isDdl(statement: PostgresStatement): statement is PostgresDdlStatement {
	return Object.hasOwn(schemaStatementTypes, statement.type);
}

function tableDefinition(definition: PostgresSchemaTableDefinition['statement']): PostgresSchemaTableDefinition {
	const result: PostgresSchemaTableDefinition = {
		statement: definition,
		columns: record(),
		columnOrder: [],
		constraints: [],
		columnsComplete:
			definition.kind === 'Definition' &&
			!definition.inherits?.length &&
			definition.elements.every((item) => item.kind !== 'Like'),
	};
	if (definition.kind === 'Definition') {
		for (const item of definition.elements) {
			if (item.kind === 'Column') {
				result.columns[item.name] ??= item;
				result.columnOrder.push(item.name);
			} else if (item.kind !== 'Like') {
				result.constraints.push(item);
			}
		}
	}
	return result;
}

/** Collect PostgreSQL DDL declarations in input order, retaining original AST nodes without replaying migrations. */
export function buildPostgresSchema(
	statements: readonly PostgresStatement[],
	options: BuildPostgresSchemaOptions = {},
): PostgresSchema {
	const result: PostgresSchema = {
		database: options.database,
		...(options.defaultSchema === undefined ? {} : { defaultSchema: options.defaultSchema }),
		schemas: record(),
		unqualified: namespace(),
		extensions: record(),
		statements: statements.filter(isDdl),
		unresolved: [],
	};
	function namedSchema(name: string) {
		return (result.schemas[name] ??= { ...namespace(), ...object() });
	}

	function scope(schema: string | undefined): PostgresSchemaNamespace {
		return schema === undefined ? result.unqualified : namedSchema(schema);
	}

	function unresolved(statement: PostgresDdlStatement, reason: string): void {
		result.unresolved.push({ statement, reason });
	}

	function locate(statement: PostgresDdlStatement, path: readonly string[]) {
		const location = resolveName(path, options);
		if ('reason' in location) {
			unresolved(statement, location.reason);
			return;
		}
		return { objects: scope(location.schema), name: location.name };
	}

	function locateRelation(statement: PostgresDdlStatement, path: readonly string[]) {
		const location = resolveRelationName(path, options, temporaryNames);
		if ('reason' in location) {
			unresolved(statement, location.reason);
			return;
		}
		return { objects: scope(location.schema), name: location.name };
	}

	function locateSchemaOrExtension(
		statement: PostgresDdlStatement,
		kind: 'SCHEMA' | 'EXTENSION',
		path: readonly string[],
	): ObjectHistory | undefined {
		if (path.length === 1) {
			const name = path[0]!;
			return kind === 'SCHEMA' ? namedSchema(name) : (result.extensions[name] ??= object());
		}
		unresolved(statement, `Expected a single ${kind.toLowerCase()} name, got ${JSON.stringify(path)}`);
		return undefined;
	}

	function relationReference(
		statement: PostgresDdlStatement,
		{ objects, name }: NonNullable<ReturnType<typeof locate>>,
	): RelationHistory | undefined {
		const view = objects.views[name];
		const existingTable = objects.tables[name];
		if (view?.definitions.length) {
			if (existingTable?.definitions.length) {
				unresolved(statement, `Both table and view declarations match relation ${JSON.stringify(name)}`);
				return;
			}
			return view;
		}
		return (objects.tables[name] ??= table());
	}

	function trigger(objects: PostgresSchemaNamespace, target: string, name: string): PostgresSchemaTrigger {
		const triggers = (objects.triggers[target] ??= record());
		return (triggers[name] ??= { definitions: [], comments: [] });
	}

	function routine(objects: PostgresSchemaNamespace, name: string): PostgresSchemaFunction {
		return (objects.functions[name] ??= { definitions: [], comments: [], drops: [] });
	}

	// Collect relation declarations first so preceding grants, column comments and triggers can find a view.
	// Name resolution failures are reported in the ordered statement pass below.
	for (const statement of result.statements) {
		if (statement.type !== 'CreateTable' && statement.type !== 'CreateView') continue;
		const location = resolveDeclaration(statement, options);
		if ('reason' in location) continue;
		const { name, schema } = location;
		const objects = scope(schema);
		if (statement.type === 'CreateTable') {
			(objects.tables[name] ??= table()).definitions.push(tableDefinition(statement));
		} else {
			(objects.views[name] ??= relation()).definitions.push(statement);
		}
	}
	const temporaryNames = collectTemporaryRelationNames(result);

	for (const statement of result.statements) {
		switch (statement.type) {
			case 'CreateTable':
			case 'CreateView': {
				const location = resolveDeclaration(statement, options);
				if ('reason' in location) unresolved(statement, location.reason);
				break;
			}
			case 'CreateSchema': {
				const name =
					statement.name ??
					(statement.authorization?.kind === 'identifier' ? statement.authorization.value : undefined);
				if (name === undefined) unresolved(statement, 'Schema name depends on the authorization role');
				else namedSchema(name).definitions.push(statement);
				break;
			}
			case 'CreateExtension':
				(result.extensions[statement.name] ??= object()).definitions.push(statement);
				break;
			case 'CreateEnum': {
				const target = locate(statement, statement.name);
				if (target) (target.objects.types[target.name] ??= object()).definitions.push(statement);
				break;
			}
			case 'CreateSequence': {
				const location = resolveDeclaration(statement, options);
				if ('reason' in location) unresolved(statement, location.reason);
				else (scope(location.schema).sequences[location.name] ??= object()).definitions.push(statement);
				break;
			}
			case 'CreateFunction': {
				const target = locate(statement, statement.name);
				if (target) routine(target.objects, target.name).definitions.push(statement);
				break;
			}
			case 'AlterTable': {
				const target = locateRelation(statement, statement.table);
				if (target) (target.objects.tables[target.name] ??= table()).alterations.push(statement);
				break;
			}
			case 'CreateIndex': {
				const target = locateRelation(statement, statement.table);
				if (!target) break;
				const { objects, name } = target;
				(objects.tables[name] ??= table()).indexes.push(statement);
				if (statement.name === undefined) unresolved(statement, 'Index name is assigned by PostgreSQL');
				else (objects.indexes[statement.name] ??= object()).definitions.push(statement);
				break;
			}
			case 'CreateTrigger': {
				const target = locateRelation(statement, statement.table);
				if (!target) break;
				trigger(target.objects, target.name, statement.name).definitions.push(statement);
				relationReference(statement, target)?.triggers.push(statement);
				break;
			}
			case 'GrantTable': {
				const seen = new Set<RelationHistory>();
				for (const name of statement.tables) {
					const target = locateRelation(statement, name);
					const entry = target && relationReference(statement, target);
					if (!entry || seen.has(entry)) continue;
					seen.add(entry);
					entry.grants.push(statement);
				}
				break;
			}
			case 'Comment':
				attachComment(statement);
				break;
			case 'Drop':
				attachDrop(statement);
				break;
			case 'Do':
				unresolved(statement, 'DO body may define or modify objects at runtime');
				break;
			case 'Set':
				if (
					statement.setting.kind === 'value' &&
					statement.setting.name.length === 1 &&
					statement.setting.name[0]?.toLowerCase() === 'search_path'
				) {
					unresolved(statement, 'SET search_path is recorded without changing name resolution');
				}
				break;
			case 'Transaction':
				break;
			default: {
				const exhaustive: never = statement;
				throw new Error(`Unsupported PostgreSQL schema statement: ${JSON.stringify(exhaustive)}`);
			}
		}
	}

	return result;

	function namedObject(
		statement: Extract<PostgresDdlStatement, { type: 'Comment' | 'Drop' }>,
		kind: 'TABLE' | 'VIEW' | 'INDEX' | 'TYPE' | 'SEQUENCE' | 'SCHEMA' | 'EXTENSION',
		path: readonly string[],
	): ObjectHistory | undefined {
		if (kind === 'SCHEMA' || kind === 'EXTENSION') return locateSchemaOrExtension(statement, kind, path);
		const target = kind === 'TYPE' ? locate(statement, path) : locateRelation(statement, path);
		if (!target) return;
		const { objects, name } = target;
		switch (kind) {
			case 'TABLE':
				return (objects.tables[name] ??= table());
			case 'VIEW':
				return (objects.views[name] ??= relation());
			case 'INDEX':
				return (objects.indexes[name] ??= object());
			case 'TYPE':
				return (objects.types[name] ??= object());
			case 'SEQUENCE':
				return (objects.sequences[name] ??= object());
		}
	}

	function attachComment(statement: Extract<PostgresDdlStatement, { type: 'Comment' }>): void {
		const target = statement.target;
		switch (target.kind) {
			case 'COLUMN': {
				const location = locateRelation(statement, target.name.slice(0, -1));
				if (location) relationReference(statement, location)?.comments.push(statement);
				break;
			}
			case 'CONSTRAINT':
				namedObject(statement, 'TABLE', target.table)?.comments.push(statement);
				break;
			case 'TRIGGER': {
				const location = locateRelation(statement, target.table);
				if (location) {
					trigger(location.objects, location.name, target.name).comments.push(statement);
					relationReference(statement, location)?.comments.push(statement);
				}
				break;
			}
			case 'FUNCTION': {
				const location = locate(statement, target.name);
				if (location) {
					routine(location.objects, location.name).comments.push(statement);
					if (target.parameters === undefined) {
						unresolved(statement, `Function comment omits the overload signature for ${JSON.stringify(target.name)}`);
					}
				}
				break;
			}
			default:
				namedObject(statement, target.kind, target.name)?.comments.push(statement);
		}
	}

	function attachDrop(statement: Extract<PostgresDdlStatement, { type: 'Drop' }>): void {
		if (statement.kind === 'FUNCTION') {
			for (const target of statement.targets) {
				const location = locate(statement, target.name);
				if (!location) continue;
				routine(location.objects, location.name).drops.push({ target, statement });
				if (target.parameters === undefined) {
					unresolved(statement, `Function drop omits the overload signature for ${JSON.stringify(target.name)}`);
				}
			}
		} else {
			const seen = new Set<ObjectHistory>();
			for (const path of statement.names) {
				const entry = namedObject(statement, statement.kind, path);
				if (!entry || seen.has(entry)) continue;
				seen.add(entry);
				entry.drops.push(statement);
			}
		}
	}
}
