import type { PostgresDdlStatement } from '../types';
import { own, resolveDeclaration, resolveName, resolveRelationName } from './names';
import type { collectRelationChanges } from './relationChanges';
import type {
	PostgresSchema,
	PostgresSchemaComment,
	PostgresSchemaKey,
	PostgresSchemaKeyColumn,
	PostgresSchemaKeyOrigin,
	PostgresSchemaNamespace,
	PostgresSchemaResolutionDiagnostic,
	PostgresSchemaTableDefinition,
} from './types';

type TableDefinition = PostgresSchemaTableDefinition;
type CreateTable = TableDefinition['statement'];
type AlterTable = Extract<PostgresDdlStatement, { type: 'AlterTable' }>;
type View = Extract<PostgresDdlStatement, { type: 'CreateView' }>;
type Column = TableDefinition['columns'][string];
type Constraint = Column['constraints'][number] | TableDefinition['constraints'][number];
type Comment = Extract<PostgresDdlStatement, { type: 'Comment' }>;
type CommentTarget = PostgresSchemaComment['target'];
type Member = NonNullable<CommentTarget['member']>;
type Address = Pick<CommentTarget, 'name' | 'schema'>;
type Diagnose = (code: PostgresSchemaResolutionDiagnostic['code'], message: string, column?: string) => void;
type Columns = Map<string, Pick<PostgresSchemaKeyColumn, 'aliasIndex' | 'alter'> | null>;
type Constraints = Map<string, Pick<Member, 'alter'> | null>;

function declare<T>(members: Map<string, T | null>, name: string, evidence: T): void {
	members.set(name, members.has(name) ? null : evidence);
}

function addAliases(columns: Columns, aliases: readonly string[] | undefined): void {
	aliases?.forEach((name, aliasIndex) => declare(columns, name, { aliasIndex }));
}

function hasRowType(objects: PostgresSchemaNamespace | undefined, name: string): boolean {
	return Boolean(
		objects && (own(objects.tables, name)?.definitions.length || own(objects.views, name)?.definitions.length),
	);
}

function addressableConstraint(constraint: Constraint): boolean {
	return (
		constraint.kind === 'PrimaryKey' ||
		constraint.kind === 'Unique' ||
		constraint.kind === 'ForeignKey' ||
		constraint.kind === 'Check' ||
		constraint.kind === 'NotNull'
	);
}

function resolveColumn(
	columns: Columns,
	complete: boolean,
	requested: string,
	diagnose: Diagnose,
): PostgresSchemaKeyColumn {
	const evidence = columns.get(requested);
	if (evidence) return { requested, column: requested, ...evidence };
	const name = JSON.stringify(requested);
	if (evidence === null) {
		diagnose('ambiguous-column', `Multiple declarations match column ${name}`, requested);
	} else if (complete) {
		diagnose('missing-column', `No declaration for column ${name}`, requested);
	} else {
		diagnose('incomplete-columns', `Column ${name} is absent from an incomplete column list`, requested);
	}
	return { requested };
}

// Use the same occurrence order to index member declarations and to locate key origins in the AST.
function visitMembers(
	statement: CreateTable | AlterTable,
	column: (column: Column, actionIndex?: number) => void,
	constraint: (constraint: Constraint, origin: PostgresSchemaKeyOrigin, column?: string) => void,
): void {
	if (statement.type === 'CreateTable') {
		if (statement.kind !== 'Definition') return;
		statement.elements.forEach((element, elementIndex) => {
			if (element.kind === 'Column') {
				column(element);
				element.constraints.forEach((item, constraintIndex) => {
					constraint(item, { kind: 'create-table-column', elementIndex, constraintIndex }, element.name);
				});
			} else if (element.kind !== 'Like') {
				constraint(element, { kind: 'create-table-constraint', elementIndex });
			}
		});
	} else {
		statement.actions.forEach((action, actionIndex) => {
			if (action.kind === 'AddColumn') {
				column(action.column, actionIndex);
				action.column.constraints.forEach((item, constraintIndex) => {
					constraint(item, { kind: 'alter-table-column', actionIndex, constraintIndex }, action.column.name);
				});
			} else if (action.kind === 'AddConstraint') {
				constraint(action.constraint, { kind: 'alter-table-constraint', actionIndex });
			}
		});
	}
}

export function resolveMetadata(
	schema: Readonly<PostgresSchema>,
	temporaryNames: ReadonlySet<string>,
	relationChanges: ReturnType<typeof collectRelationChanges>,
) {
	const comments: PostgresSchemaComment[] = [];
	const keys: PostgresSchemaKey[] = [];
	const diagnostics: PostgresSchemaResolutionDiagnostic[] = [];
	const temporary = own(schema.schemas, 'pg_temp');
	const viewColumns = new WeakMap<View, Columns>();
	type Members = { columns: Columns; constraints: Constraints; constraintsComplete: boolean };
	const tableMembers = new WeakMap<TableDefinition, Members>();
	// Definitions and source statements need not share object identities after a JSON round trip.
	const definitionPositions = new WeakMap<TableDefinition[], number>();

	function namespace({ schema: name }: Address) {
		return name === undefined ? schema.unqualified : own(schema.schemas, name);
	}

	function locateRelation(
		path: readonly string[],
		statementIndex: number | undefined,
		diagnose: Diagnose | undefined,
		tableOnly = false,
	) {
		const address = resolveRelationName(path, schema, temporaryNames);
		if ('reason' in address) {
			diagnose?.('unresolved-namespace', address.reason);
			return;
		}
		const { name } = address;
		const objects = namespace(address);
		const tables = objects && own(objects.tables, name)?.definitions;
		const views = objects && own(objects.views, name)?.definitions;
		const indexes = objects && own(objects.indexes, name)?.definitions;
		const sequences = objects && own(objects.sequences, name)?.definitions;
		const matches = (tables?.length ?? 0) + (views?.length ?? 0) + (indexes?.length ?? 0) + (sequences?.length ?? 0);
		if (matches > 1) {
			diagnose?.(
				tableOnly ? 'ambiguous-table' : 'ambiguous-object',
				`Multiple declarations match ${JSON.stringify(path)}`,
			);
			return;
		}
		if (
			statementIndex !== undefined &&
			(tables?.length || views?.length) &&
			relationChanges.conflicts(address, path, statementIndex)
		) {
			diagnose?.(
				tableOnly ? 'ambiguous-table' : 'ambiguous-object',
				`A name change makes the declaration of ${JSON.stringify(path)} uncertain`,
			);
			return;
		}
		return { address, objects, table: tables?.[0], view: views?.[0], index: indexes?.[0], sequence: sequences?.[0] };
	}

	function matchesCommentOwner(path: readonly string[], expected: Partial<Address>, diagnose: Diagnose): boolean {
		const description = `ON target ${JSON.stringify(path)}`;
		// This checks namespace consistency only. The index can outlive its table's original name.
		const owner = locateRelation(path, undefined, (code, message) => diagnose(code, `${description}: ${message}`));
		if (!owner) return false;
		if (owner.index || owner.sequence) {
			diagnose('missing-object', `${description} matches an index or sequence`);
			return false;
		}
		const { schema, name } = owner.address;
		if (schema !== expected.schema || (expected.name !== undefined && name !== expected.name)) {
			diagnose('unresolved-namespace', `${description} does not match the catalog owner ${JSON.stringify(expected)}`);
			return false;
		}
		// An index's namespace can be known when its owning relation is outside the input.
		return true;
	}

	function locateTable(path: readonly string[], statementIndex: number, diagnose?: Diagnose) {
		const relation = locateRelation(path, statementIndex, diagnose, true);
		if (!relation) return;
		if (relation.table) return { address: relation.address, definition: relation.table };
		diagnose?.('missing-table', `No table declaration for ${JSON.stringify(path)}`);
		return undefined;
	}

	function getTableMembers(definition: TableDefinition): Members {
		const cached = tableMembers.get(definition);
		if (cached) return cached;
		const members: Members = {
			columns: new Map(),
			constraints: new Map(),
			constraintsComplete: definition.statement.kind === 'AsQuery' || definition.columnsComplete,
		};
		addMembers(definition.statement, members);
		tableMembers.set(definition, members);
		return members;
	}

	function addMembers(statement: CreateTable | AlterTable, members: Members, statementIndex?: number): void {
		if (statement.type === 'CreateTable' && statement.kind === 'AsQuery')
			addAliases(members.columns, statement.columns);
		function evidence(actionIndex: number | undefined) {
			return statementIndex === undefined || actionIndex === undefined
				? {}
				: { alter: { statementIndex, actionIndex } };
		}
		visitMembers(
			statement,
			(column, actionIndex) => declare(members.columns, column.name, evidence(actionIndex)),
			(constraint, origin) => {
				if (!addressableConstraint(constraint)) return;
				if (constraint.name === undefined) members.constraintsComplete = false;
				else
					declare(
						members.constraints,
						constraint.name,
						evidence('actionIndex' in origin ? origin.actionIndex : undefined),
					);
			},
		);
	}

	function getViewColumns(view: View): Columns {
		const cached = viewColumns.get(view);
		if (cached) return cached;
		const columns: Columns = new Map();
		addAliases(columns, view.columns);
		viewColumns.set(view, columns);
		return columns;
	}

	function makeDiagnose(
		location: Pick<PostgresSchemaResolutionDiagnostic, 'kind' | 'statementIndex' | 'referenceIndex'>,
		path: readonly string[],
	): Diagnose {
		return (code, message, column) => {
			const diagnostic: PostgresSchemaResolutionDiagnostic = { ...location, code, message, target: [...path] };
			if (column !== undefined) diagnostic.column = column;
			diagnostics.push(diagnostic);
		};
	}

	function commentTarget(
		target: Comment['target'],
		statementIndex: number,
		diagnose: Diagnose,
	): CommentTarget | undefined {
		function missing(kind: string, name: string | readonly string[]): undefined {
			diagnose('missing-object', `No ${kind} declaration for ${JSON.stringify(name)}`);
			return undefined;
		}
		function declared(
			kind: CommentTarget['kind'],
			address: Address,
			count: number | undefined,
		): CommentTarget | undefined {
			if (count === 1) return { ...address, kind };
			if (count) diagnose('ambiguous-object', `Multiple ${kind} declarations match ${JSON.stringify(address)}`);
			else missing(kind, address.name);
			return undefined;
		}
		switch (target.kind) {
			case 'FUNCTION':
				diagnose('unsupported-comment-target', 'Resolving function comments requires PostgreSQL signature binding');
				return;
			case 'SCHEMA':
			case 'EXTENSION': {
				const [name] = target.name;
				const kind = target.kind === 'SCHEMA' ? 'schema' : 'extension';
				if (target.name.length !== 1) {
					diagnose('unresolved-namespace', `Expected a single ${kind} name, got ${JSON.stringify(target.name)}`);
					return;
				}
				const entry = target.kind === 'SCHEMA' ? own(schema.schemas, name) : own(schema.extensions, name);
				return declared(kind, { name }, entry?.definitions.length);
			}
			case 'TYPE': {
				const address = resolveName(target.name, schema);
				if ('reason' in address) {
					diagnose('unresolved-namespace', address.reason);
					return;
				}
				const { name } = address;
				if (target.name.length === 1 && address.schema !== 'pg_temp' && hasRowType(temporary, name)) {
					diagnose('unresolved-namespace', `Unqualified type ${JSON.stringify(name)} may match a temporary row type`);
					return;
				}
				const objects = namespace(address);
				const count = objects && own(objects.types, name)?.definitions.length;
				if (count && hasRowType(objects, name)) {
					diagnose('ambiguous-object', `Both an enum declaration and a row type match ${JSON.stringify(target.name)}`);
					return;
				}
				return declared('type', address, count);
			}
			case 'TABLE': {
				const found = locateTable(target.name, statementIndex, diagnose);
				if (found) return { ...found.address, kind: 'table' };
				return;
			}
			case 'INDEX': {
				const found = locateRelation(target.name, statementIndex, diagnose);
				if (!found) return;
				if (!found.index) return missing('index', target.name);
				if (!matchesCommentOwner(found.index.table, { schema: found.address.schema }, diagnose)) return;
				return { ...found.address, kind: 'index' };
			}
			case 'VIEW':
			case 'SEQUENCE': {
				const found = locateRelation(target.name, statementIndex, diagnose);
				if (!found) return;
				const kind = target.kind === 'VIEW' ? 'view' : 'sequence';
				if (found[kind]) return { ...found.address, kind };
				return missing(kind, target.name);
			}
			case 'COLUMN': {
				const found = locateRelation(target.name.slice(0, -1), statementIndex, diagnose);
				if (!found) return;
				const { address, table, view } = found;
				if (!table && !view) return missing('table or view', target.name.slice(0, -1));
				const name = target.name.at(-1)!;
				const columns = table ? getTableMembers(table).columns : getViewColumns(view!);
				const {
					column,
					requested: _,
					...evidence
				} = resolveColumn(columns, table?.columnsComplete ?? false, name, diagnose);
				if (column !== undefined)
					return { ...address, kind: table ? 'table' : 'view', member: { kind: 'column', name, ...evidence } };
				return;
			}
			case 'CONSTRAINT': {
				const found = locateTable(target.table, statementIndex, diagnose);
				if (!found) return;
				const { constraints, constraintsComplete } = getTableMembers(found.definition);
				const { name } = target;
				const evidence = constraints.get(name);
				if (evidence) return { ...found.address, kind: 'table', member: { kind: 'constraint', name, ...evidence } };
				if (evidence === null)
					diagnose('ambiguous-constraint', `Multiple declarations match constraint ${JSON.stringify(name)}`);
				else if (constraintsComplete)
					diagnose('missing-constraint', `No declaration for constraint ${JSON.stringify(name)}`);
				else
					diagnose(
						'incomplete-constraints',
						`Constraint ${JSON.stringify(name)} is absent from an incomplete list of explicit names`,
					);
				return;
			}
			case 'TRIGGER': {
				const found = locateRelation(target.table, statementIndex, diagnose);
				if (!found) return;
				const { address, objects, table, view } = found;
				if (!table && !view) return missing('table or view', target.table);
				const triggers = objects && own(objects.triggers, address.name);
				const definitions = triggers && own(triggers, target.name)?.definitions;
				if (definitions?.length === 1) {
					if (relationChanges.triggerOwnerUncertain(address, target.name)) {
						diagnose(
							'ambiguous-object',
							`A name change makes the owner of trigger ${JSON.stringify(target.name)} uncertain`,
						);
						return;
					}
					if (!matchesCommentOwner(definitions[0].table, address, diagnose)) return;
					return { ...address, kind: table ? 'table' : 'view', member: { kind: 'trigger', name: target.name } };
				}
				if (definitions?.length)
					diagnose('ambiguous-object', `Multiple declarations match trigger ${JSON.stringify(target.name)}`);
				else missing('trigger', target.name);
				return;
			}
		}
	}

	// Record evidence from all ALTER ADD occurrences before binding any references, including forward references.
	schema.statements.forEach((statement, statementIndex) => {
		if (statement.type !== 'AlterTable') return;
		const target = locateTable(statement.table, statementIndex);
		if (target) addMembers(statement, getTableMembers(target.definition), statementIndex);
	});

	schema.statements.forEach((statement, statementIndex) => {
		if (statement.type === 'Comment') {
			const referenceIndex = 0;
			const path =
				'table' in statement.target ? [...statement.target.table, statement.target.name] : statement.target.name;
			const target = commentTarget(
				statement.target,
				statementIndex,
				makeDiagnose({ kind: 'comment', statementIndex, referenceIndex }, path),
			);
			if (target) comments.push({ statementIndex, referenceIndex, target, value: statement.value });
			return;
		}
		if (statement.type !== 'CreateTable' && statement.type !== 'AlterTable' && statement.type !== 'CreateIndex') return;
		const path = statement.type === 'CreateTable' ? statement.name : statement.table;
		let definitionIndex: number | undefined;
		let inline: { address: ReturnType<typeof resolveDeclaration>; definition?: TableDefinition } | undefined;
		if (statement.type === 'CreateTable') {
			const address = resolveDeclaration(statement, schema);
			inline = { address };
			if (!('reason' in address)) {
				const objects = namespace(address);
				const definitions = objects && own(objects.tables, address.name)?.definitions;
				if (definitions) {
					const position = definitionPositions.get(definitions) ?? 0;
					definitionPositions.set(definitions, position + 1);
					inline.definition = definitions[position];
					if (definitions.length > 1) definitionIndex = position;
				}
			}
		}

		const positions = { 'primary-key': 0, unique: 0 };
		function key(
			kind: PostgresSchemaKey['kind'],
			origin: PostgresSchemaKeyOrigin,
			name: string | undefined,
			terms: PostgresSchemaKey['terms'],
			options: { include?: string[]; nulls?: PostgresSchemaKey['nulls']; partial?: true },
		) {
			const location = { kind, statementIndex, referenceIndex: positions[kind]++ };
			const diagnose = makeDiagnose(location, path);
			let target: PostgresSchemaKey['target'];
			let definition: TableDefinition;
			if (inline) {
				if ('reason' in inline.address) {
					diagnose('unresolved-namespace', inline.address.reason);
					return;
				}
				if (!inline.definition) {
					diagnose('missing-table', `No owning table declaration for ${JSON.stringify(path)}`);
					return;
				}
				definition = inline.definition;
				target = { ...inline.address, kind: 'table' };
				if (definitionIndex !== undefined) target.definitionIndex = definitionIndex;
			} else {
				const found = locateTable(path, statementIndex, diagnose);
				if (!found) return;
				definition = found.definition;
				target = { ...found.address, kind: 'table' };
			}
			const { columns } = getTableMembers(definition);
			const bind = (requested: string) => resolveColumn(columns, definition.columnsComplete, requested, diagnose);
			const result: PostgresSchemaKey = {
				...location,
				target,
				origin,
				terms: terms.map((term) => (term.kind === 'column' ? { kind: 'column', ...bind(term.requested) } : term)),
			};
			if (name !== undefined) result.name = name;
			if (options.include !== undefined) result.include = options.include.map(bind);
			if (options.nulls !== undefined) result.nulls = options.nulls;
			if (options.partial) result.partial = true;
			keys.push(result);
		}
		if (statement.type === 'CreateIndex') {
			if (statement.unique) {
				key(
					'unique',
					{ kind: 'unique-index' },
					statement.name,
					statement.keys.map((term, index) =>
						term.kind === 'Column' ? { kind: 'column', requested: term.column } : { kind: 'expression', index },
					),
					{
						include: statement.include,
						nulls: statement.nulls,
						partial: statement.where === undefined ? undefined : true,
					},
				);
			}
		} else {
			visitMembers(
				statement,
				() => {},
				(constraint, origin, column) => {
					if (constraint.kind !== 'PrimaryKey' && constraint.kind !== 'Unique') return;
					const kind = constraint.kind === 'PrimaryKey' ? 'primary-key' : 'unique';
					const columns = column === undefined ? ('columns' in constraint ? constraint.columns : []) : [column];
					key(
						kind,
						origin,
						constraint.name,
						columns.map((requested) => ({ kind: 'column', requested })),
						{
							include: constraint.include,
							nulls: constraint.kind === 'Unique' ? constraint.nulls : undefined,
						},
					);
				},
			);
		}
	});
	return { comments, keys, diagnostics };
}
