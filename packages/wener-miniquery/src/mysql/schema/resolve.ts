import type { QualifiedName } from '../ast/types';
import { mysqlColumnKey } from './columnKey';
import type { MysqlSchemaKeyPart, MysqlSchemaReference, MysqlSchemaTableItem } from './definitions';
import type { MysqlSchema, MysqlSchemaTableDefinition } from './types';

/** Exact keys in the MySQL or Doris declaration catalog. Omitted database means `unqualified`. */
export type MysqlSchemaTableAddress = { catalog?: string; database?: string; name: string };
export type MysqlSchemaReferenceKind = 'foreign-key' | 'index' | 'like';

/** A column as written in a reference, and its catalog key if it can be matched. */
export type MysqlSchemaColumnLink = { requested: string; column?: string };

export type MysqlSchemaLink = {
	kind: MysqlSchemaReferenceKind;
	/** Index in `schema.statements`, then index of the reference within that statement. */
	statementIndex: number;
	referenceIndex: number;
	name?: string;
	sourceTable?: MysqlSchemaTableAddress;
	/** Declared local FK columns; does not assert that they exist after migrations. */
	sourceColumns?: string[];
	/** An inline REFERENCES attribute, which MySQL 8.4 does not enforce. */
	inline?: true;
	target: MysqlSchemaTableAddress & { definitionIndex: number };
	columns?: MysqlSchemaColumnLink[];
};

export type MysqlSchemaResolutionDiagnostic = {
	kind: MysqlSchemaReferenceKind;
	statementIndex: number;
	referenceIndex: number;
	code:
		| 'missing-table'
		| 'ambiguous-table'
		| 'missing-column'
		| 'ambiguous-column'
		| 'incomplete-columns'
		| 'missing-referenced-columns'
		| 'unsupported-reference'
		| 'opaque-reference';
	message: string;
	target?: QualifiedName;
	column?: string;
};

export type MysqlSchemaResolution = { links: MysqlSchemaLink[]; diagnostics: MysqlSchemaResolutionDiagnostic[] };

type Declaration<T> = { value: T; index: number };
type Reference = Pick<MysqlSchemaLink, 'kind' | 'name' | 'sourceTable' | 'sourceColumns' | 'inline'> & {
	requested?: QualifiedName;
	address?: MysqlSchemaTableAddress;
	columnNames?: string[];
	opaque?: boolean;
	columnsOmitted?: boolean;
	temporarySource?: boolean;
	owner?: Declaration<MysqlSchemaTableDefinition>;
};

function own<T>(record: Readonly<Record<string, T>> | undefined, key: string): T | undefined {
	return record && Object.hasOwn(record, key) ? record[key] : undefined;
}

function tableAddress({ name, db, catalog }: QualifiedName, defaultDatabase?: string, defaultCatalog?: string) {
	const address: MysqlSchemaTableAddress = { name };
	const database = db ?? defaultDatabase;
	const catalogName = catalog ?? defaultCatalog;
	if (database !== undefined) address.database = database;
	if (catalogName !== undefined) address.catalog = catalogName;
	return address;
}

/** Resolve DDL references within the supplied declaration catalog, without mutating it or replaying migrations. */
export function resolveMysqlSchema(schema: Readonly<MysqlSchema>): MysqlSchemaResolution {
	const result: MysqlSchemaResolution = { links: [], diagnostics: [] };
	const offsets = new Map<readonly unknown[], number>();
	const columns = new Map<MysqlSchemaTableDefinition, Map<string, string | null>>();
	const permanentIndexes = new WeakMap<readonly MysqlSchemaTableDefinition[], number | null>();
	const mysql = schema.dialect !== 'doris';
	let defaultDatabase = schema.defaultDatabase;
	let defaultCatalog = schema.defaultCatalog;

	function namespace({ catalog, database }: MysqlSchemaTableAddress) {
		const owner = catalog === undefined ? schema : own(schema.catalogs, catalog);
		return database === undefined ? owner?.unqualified : own(owner?.databases, database);
	}

	function table(address: MysqlSchemaTableAddress) {
		return own(namespace(address)?.tables, address.name);
	}

	function next<T>(list: readonly T[] | undefined): Declaration<T> | undefined {
		if (!list) return undefined;
		// Match the per-name declaration order, not AST identity (which JSON serialization loses).
		const index = offsets.get(list) ?? 0;
		offsets.set(list, index + 1);
		const value = list[index];
		return value === undefined ? undefined : { value, index };
	}

	function columnKeys(definition: MysqlSchemaTableDefinition): Map<string, string | null> {
		let keys = columns.get(definition);
		if (!keys) {
			keys = new Map();
			for (const name of definition.columnOrder) {
				const key = mysqlColumnKey(name, mysql);
				keys.set(key, keys.has(key) ? null : name);
			}
			columns.set(definition, keys);
		}
		return keys;
	}

	function permanentIndex(definitions: readonly MysqlSchemaTableDefinition[]): number | null {
		if (definitions.length <= 1) return definitions[0] && !definitions[0].statement.temporary ? 0 : -1;
		const cached = permanentIndexes.get(definitions);
		if (cached !== undefined) return cached;
		let index: number | null = -1;
		for (const [i, { statement }] of definitions.entries()) {
			if (statement.temporary) continue;
			if (index >= 0) {
				index = null;
				break;
			}
			index = i;
		}
		permanentIndexes.set(definitions, index);
		return index;
	}

	function resolve(statementIndex: number, referenceIndex: number, ref: Reference): void {
		const source = { kind: ref.kind, statementIndex, referenceIndex };
		function report(code: MysqlSchemaResolutionDiagnostic['code'], message: string, column?: string): void {
			const diagnostic: MysqlSchemaResolutionDiagnostic = { ...source, code, message };
			if (ref.requested) {
				const { name, db, catalog } = ref.requested;
				diagnostic.target = { name };
				if (db !== undefined) diagnostic.target.db = db;
				if (catalog !== undefined) diagnostic.target.catalog = catalog;
			}
			if (column !== undefined) diagnostic.column = column;
			result.diagnostics.push(diagnostic);
		}
		if (ref.opaque) report('opaque-reference', 'Some of the reference could not be extracted from the DDL.');
		const permanentOnly = mysql && ref.kind === 'foreign-key' && !ref.inline;
		if (permanentOnly && ref.temporarySource) {
			report('unsupported-reference', 'MySQL does not support table-level foreign keys on temporary tables.');
			return;
		}
		if (permanentOnly && ref.columnsOmitted) {
			report('missing-referenced-columns', 'This MySQL foreign key does not declare its referenced columns.');
		}
		if (!ref.address) return;
		const { address } = ref;
		let declaration = ref.owner;
		if (!declaration) {
			const space = namespace(address);
			const definitions = own(space?.tables, address.name)?.definitions ?? [];
			const index = permanentOnly
				? permanentIndex(definitions)
				: definitions.length > 1
					? null
					: definitions.length - 1;
			if (index === -1) {
				const kind = permanentOnly ? 'permanent table' : 'table';
				report('missing-table', `No ${kind} declaration matches ${JSON.stringify(address)} in the catalog.`);
				return;
			}
			if (index === null || own(space?.views, address.name)?.definitions.length) {
				report('ambiguous-table', `Multiple declarations match ${JSON.stringify(address)} in the catalog.`);
				return;
			}
			declaration = { value: definitions[index]!, index };
		}
		const link: MysqlSchemaLink = { ...source, target: { ...address, definitionIndex: declaration.index } };
		if (ref.name !== undefined) link.name = ref.name;
		if (ref.sourceTable) link.sourceTable = ref.sourceTable;
		if (ref.sourceColumns) link.sourceColumns = ref.sourceColumns;
		if (ref.inline) link.inline = true;
		if (ref.columnNames) {
			const definition = declaration.value;
			link.columns = ref.columnNames.map((requested) => {
				const key = columnKeys(definition).get(mysqlColumnKey(requested, mysql));
				if (typeof key === 'string') return { requested, column: key };
				const name = JSON.stringify(requested);
				if (key === null) report('ambiguous-column', `Multiple column declarations match ${name}.`, requested);
				else if (!definition.columnsComplete) {
					report('incomplete-columns', `The incomplete table declaration does not list ${name}.`, requested);
				} else report('missing-column', `The table declaration does not list ${name}.`, requested);
				return { requested };
			});
		}
		result.links.push(link);
	}

	for (const [statementIndex, statement] of schema.statements.entries()) {
		if (statement.type === 'Use') {
			defaultDatabase = statement.db;
			defaultCatalog = statement.catalog ?? defaultCatalog;
			continue;
		}
		if (statement.type !== 'Create' && statement.type !== 'CreateIndex' && statement.type !== 'AlterTable') continue;
		if (statement.type === 'Create' && statement.object !== 'TABLE') continue;
		const requested = statement.type === 'Create' ? statement.name : statement.table;
		const address = tableAddress(requested, defaultDatabase, defaultCatalog);
		const entry = table(address);
		let referenceIndex = 0;
		const emit = (ref: Reference) => resolve(statementIndex, referenceIndex++, ref);

		function index(
			name: string | undefined,
			parts: readonly MysqlSchemaKeyPart[] | undefined,
			owner?: Reference['owner'],
		): void {
			emit({
				kind: 'index',
				name,
				requested,
				address,
				owner,
				columnNames: parts?.flatMap((part) => (part.kind === 'Column' ? [part.name] : [])),
				opaque: !parts?.length || parts.some((part) => part.kind === 'Raw'),
			});
		}

		function foreignKey(
			ref: MysqlSchemaReference | undefined,
			name: string | undefined,
			sourceColumns: string[] | undefined,
			inline?: true,
		): void {
			emit({
				kind: 'foreign-key',
				name,
				sourceColumns,
				inline,
				sourceTable: address,
				requested: ref?.table,
				// An unqualified REFERENCES target uses the referencing table's database, not USE.
				address: ref && tableAddress(ref.table, address.database, address.catalog),
				columnNames: ref?.columns,
				opaque: !ref || ref.columnsOpaque || !sourceColumns?.length,
				columnsOmitted: !!ref && !ref.columns && !ref.columnsOpaque,
				temporarySource: statement.type === 'Create' && statement.temporary,
			});
		}

		function items(items: readonly MysqlSchemaTableItem[], owner?: Reference['owner']): void {
			for (const item of items) {
				if (item.kind === 'Column') {
					for (const attr of item.attributes) {
						if (attr.kind === 'References') foreignKey(attr.reference, undefined, [item.name], true);
						else if (attr.kind === 'PrimaryKey' || attr.kind === 'Unique') {
							emit({ kind: 'index', requested, address, owner, columnNames: [item.name] });
						}
					}
				} else if (item.kind === 'ForeignKey') {
					const local = item.parts.flatMap((part) => (part.kind === 'Column' ? [part.name] : []));
					foreignKey(
						item.reference,
						item.constraintName ?? item.name,
						local.length === item.parts.length ? local : undefined,
					);
				} else if ('parts' in item) {
					index(item.name ?? item.constraintName, item.parts, owner);
				}
			}
		}

		switch (statement.type) {
			case 'Create': {
				const owner = next(entry?.definitions);
				if (!owner) break;
				if (owner.value.like) {
					const source = owner.value.like;
					emit({
						kind: 'like',
						sourceTable: address,
						requested: source,
						// LIKE uses the statement's current database, even for a qualified destination.
						address: tableAddress(source, defaultDatabase, defaultCatalog),
					});
				}
				items(owner.value.items, owner);
				break;
			}
			case 'CreateIndex':
				index(statement.index, next(own(entry?.indexes, statement.index))?.value.parts);
				break;
			case 'AlterTable': {
				const alteration = next(entry?.alterations)?.value;
				for (const action of alteration?.actions ?? []) if (action.items) items(action.items);
				break;
			}
		}
	}
	return result;
}
