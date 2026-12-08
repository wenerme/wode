import type { MysqlDialect } from '../ast/const';
import type { QualifiedName } from '../ast/types';
import {
	definitionTokens,
	groupEnd,
	identifier,
	keyword,
	type MysqlDefinitionToken,
	splitDefinitionList,
	symbol,
	tokenText,
} from './definitionTokens';

export type MysqlSchemaKeyPart =
	| { kind: 'Column'; name: string; prefixLength?: string; direction?: 'ASC' | 'DESC'; sql: string }
	| { kind: 'Expression'; expression: string; direction?: 'ASC' | 'DESC'; sql: string }
	| { kind: 'Raw'; sql: string };

export type MysqlSchemaReference = {
	table: QualifiedName;
	columns?: string[];
	/** A column list was present but could not be read. */
	columnsOpaque?: true;
	match?: 'FULL' | 'PARTIAL' | 'SIMPLE';
	onDelete?: string;
	onUpdate?: string;
};

export type MysqlSchemaColumnAttribute = {
	kind:
		| 'Null'
		| 'NotNull'
		| 'Default'
		| 'OnUpdate'
		| 'AutoIncrement'
		| 'SerialDefaultValue'
		| 'Generated'
		| 'PrimaryKey'
		| 'KeyColumn'
		| 'Unique'
		| 'Check'
		| 'References'
		| 'Constraint'
		| 'Comment'
		| 'CharacterSet'
		| 'Collation'
		| 'Visibility'
		| 'Storage'
		| 'ColumnFormat'
		| 'Srid'
		| 'EngineAttribute'
		| 'SecondaryEngineAttribute';
	/** The clause verbatim within the parsed DDL fragment, not a computed value. */
	sql: string;
	value?: string;
	reference?: MysqlSchemaReference;
};

export type MysqlSchemaColumn = {
	kind: 'Column';
	name: string;
	/** Native declared type, including any precision, type arguments and signedness. */
	dataType: string;
	attributes: MysqlSchemaColumnAttribute[];
	sql: string;
};

export type MysqlSchemaKey = {
	kind: 'PrimaryKey' | 'Unique' | 'Index' | 'Fulltext' | 'Spatial' | 'ForeignKey';
	name?: string;
	constraintName?: string;
	parts: MysqlSchemaKeyPart[];
	reference?: MysqlSchemaReference;
	/** Additional clauses (USING, visibility, WITH PARSER, referential actions, etc.). */
	options?: string;
	sql: string;
};

export type MysqlSchemaCheck = {
	kind: 'Check';
	constraintName?: string;
	expression: string;
	options?: string;
	sql: string;
};
export type MysqlSchemaLike = { kind: 'Like'; table: QualifiedName; sql: string };
export type MysqlSchemaTableItem =
	| MysqlSchemaColumn
	| MysqlSchemaKey
	| MysqlSchemaCheck
	| MysqlSchemaLike
	| { kind: 'Raw'; sql: string };

export type MysqlSchemaColumnPosition = { kind: 'First' } | { kind: 'After'; column: string };

function definitionList(sql: string): MysqlDefinitionToken[][] | undefined {
	const tokens = definitionTokens(sql);
	const end = groupEnd(tokens, 0);
	if (end !== tokens.length - 1 || tokens.length < 2) return undefined;
	return splitDefinitionList(tokens.slice(1, end));
}

export function readMysqlTableItems(sql: string, dialect: MysqlDialect): MysqlSchemaTableItem[] {
	const items = definitionList(sql);
	return items ? items.map((item) => readTableItem(sql, item, dialect)) : [{ kind: 'Raw', sql }];
}

export function readMysqlColumnNames(sql: string): string[] | undefined {
	const items = definitionList(sql);
	if (!items) return undefined;
	return readNames(items);
}

export function readMysqlIndexParts(sql: string): MysqlSchemaKeyPart[] | undefined {
	const items = definitionList(sql);
	return items?.map((item) => readKeyPart(sql, item));
}

export function readMysqlAlterAction(
	sql: string,
	dialect: MysqlDialect,
): {
	items?: MysqlSchemaTableItem[];
	position?: MysqlSchemaColumnPosition;
	previousColumn?: string;
} {
	const tokens = definitionTokens(sql);
	const op = keyword(tokens[0]);
	if (op !== 'ADD' && op !== 'MODIFY' && op !== 'CHANGE') return {};
	const start = keyword(tokens[1]) === 'COLUMN' ? 2 : 1;
	if (op === 'ADD') {
		const first = keyword(tokens[start]);
		if (first === 'PARTITION' || first === 'SUBPARTITION' || first === 'PERIOD' || first === 'IF') return {};
		if (groupEnd(tokens, start) === tokens.length - 1) {
			return {
				items: splitDefinitionList(tokens.slice(start + 1, -1)).map((item) => readTableItem(sql, item, dialect)),
			};
		}
		if (isKeyStart(first) || first === 'CONSTRAINT')
			return { items: [readTableItem(sql, tokens.slice(start), dialect)] };
	}
	const previousColumn = op === 'CHANGE' ? identifier(tokens[start]) : undefined;
	if (op === 'CHANGE' && previousColumn === undefined) return {};
	const firstColumnToken = start + (op === 'CHANGE' ? 1 : 0);
	let end = tokens.length;
	let position: MysqlSchemaColumnPosition | undefined;
	const after = identifier(tokens.at(-1));
	if (keyword(tokens.at(-2)) === 'AFTER' && after !== undefined) {
		position = { kind: 'After', column: after };
		end -= 2;
	} else if (keyword(tokens.at(-1)) === 'FIRST') {
		position = { kind: 'First' };
		end--;
	}
	const item = readColumn(sql, tokens.slice(firstColumnToken, end), dialect);
	return item.kind === 'Column' ? { items: [item], position, previousColumn } : {};
}

function readNames(items: MysqlDefinitionToken[][]): string[] | undefined {
	const names: string[] = [];
	for (const item of items) {
		const name = identifier(item[0]);
		if (item.length !== 1 || name === undefined) return undefined;
		names.push(name);
	}
	return names;
}

function readKeyPart(sql: string, input: MysqlDefinitionToken[]): MysqlSchemaKeyPart {
	const raw = tokenText(sql, input);
	const last = keyword(input.at(-1));
	const direction = last === 'ASC' || last === 'DESC' ? last : undefined;
	const tokens = direction ? input.slice(0, -1) : input;
	const name = identifier(tokens[0]);
	if (name !== undefined) {
		if (tokens.length === 1) return { kind: 'Column', name, direction, sql: raw };
		const length = tokens[2]?.value;
		if (tokens.length === 4 && symbol(tokens[1], '(') && symbol(tokens[3], ')') && length && /^\d+$/.test(length)) {
			return { kind: 'Column', name, prefixLength: length, direction, sql: raw };
		}
	}
	if (tokens.length > 2 && groupEnd(tokens, 0) === tokens.length - 1) {
		return { kind: 'Expression', expression: tokenText(sql, tokens), direction, sql: raw };
	}
	return { kind: 'Raw', sql: raw };
}

function isKeyStart(word: string | undefined): boolean {
	return (
		word === 'PRIMARY' ||
		word === 'UNIQUE' ||
		word === 'KEY' ||
		word === 'INDEX' ||
		word === 'FULLTEXT' ||
		word === 'SPATIAL' ||
		word === 'FOREIGN' ||
		word === 'CHECK'
	);
}

function readTableItem(sql: string, tokens: MysqlDefinitionToken[], dialect: MysqlDialect): MysqlSchemaTableItem {
	const raw = tokenText(sql, tokens);
	let cursor = 0;
	let constraintName: string | undefined;
	const constrained = keyword(tokens[0]) === 'CONSTRAINT';
	if (constrained) {
		cursor++;
		if (!isKeyStart(keyword(tokens[cursor]))) {
			constraintName = identifier(tokens[cursor]);
			if (constraintName === undefined) return { kind: 'Raw', sql: raw };
			cursor++;
		}
	}
	const word = keyword(tokens[cursor]);
	if (!constrained && word === 'LIKE') {
		const name = readQualifiedName(tokens, cursor + 1);
		return name?.end === tokens.length ? { kind: 'Like', table: name.name, sql: raw } : { kind: 'Raw', sql: raw };
	}
	if (word === 'CHECK') {
		const end = groupEnd(tokens, cursor + 1);
		if (end < 0) return { kind: 'Raw', sql: raw };
		return {
			kind: 'Check',
			constraintName,
			expression: tokenText(sql, tokens.slice(cursor + 2, end)),
			options: tokenText(sql, tokens.slice(end + 1)) || undefined,
			sql: raw,
		};
	}
	let kind: MysqlSchemaKey['kind'];
	switch (word) {
		case 'PRIMARY':
			kind = 'PrimaryKey';
			break;
		case 'UNIQUE':
			kind = 'Unique';
			break;
		case 'KEY':
		case 'INDEX':
			kind = 'Index';
			break;
		case 'FULLTEXT':
			kind = 'Fulltext';
			break;
		case 'SPATIAL':
			kind = 'Spatial';
			break;
		case 'FOREIGN':
			kind = 'ForeignKey';
			break;
		default:
			return constrained ? { kind: 'Raw', sql: raw } : readColumn(sql, tokens, dialect);
	}
	cursor++;
	if (kind !== 'Index' && ['KEY', 'INDEX'].includes(keyword(tokens[cursor]) ?? '')) cursor++;
	const name = keyword(tokens[cursor]) === 'USING' ? undefined : identifier(tokens[cursor]);
	if (name !== undefined) cursor++;
	let start = cursor;
	if (keyword(tokens[start]) === 'USING' && identifier(tokens[start + 1]) !== undefined) start += 2;
	const end = groupEnd(tokens, start);
	if (end < 0) return { kind: 'Raw', sql: raw };
	const reference = kind === 'ForeignKey' ? readReference(tokens, end + 1)?.reference : undefined;
	const options = [tokenText(sql, tokens.slice(cursor, start)), tokenText(sql, tokens.slice(end + 1))]
		.filter(Boolean)
		.join(' ');
	return {
		kind,
		name,
		constraintName,
		parts: splitDefinitionList(tokens.slice(start + 1, end)).map((part) => readKeyPart(sql, part)),
		reference,
		options: options || undefined,
		sql: raw,
	};
}

type AttributeHead = { kind: MysqlSchemaColumnAttribute['kind']; width: number; hasValue?: true };

const attributeWords: Record<string, AttributeHead> = {
	NULL: { kind: 'Null', width: 1 },
	KEY: { kind: 'PrimaryKey', width: 1 },
	DEFAULT: { kind: 'Default', width: 1, hasValue: true },
	AUTO_INCREMENT: { kind: 'AutoIncrement', width: 1 },
	AS: { kind: 'Generated', width: 1, hasValue: true },
	COMMENT: { kind: 'Comment', width: 1, hasValue: true },
	COLLATE: { kind: 'Collation', width: 1, hasValue: true },
	CHARSET: { kind: 'CharacterSet', width: 1, hasValue: true },
	CHECK: { kind: 'Check', width: 1, hasValue: true },
	CONSTRAINT: { kind: 'Constraint', width: 1, hasValue: true },
	REFERENCES: { kind: 'References', width: 1, hasValue: true },
	SRID: { kind: 'Srid', width: 1, hasValue: true },
	STORAGE: { kind: 'Storage', width: 1, hasValue: true },
	COLUMN_FORMAT: { kind: 'ColumnFormat', width: 1, hasValue: true },
	ENGINE_ATTRIBUTE: { kind: 'EngineAttribute', width: 1, hasValue: true },
	SECONDARY_ENGINE_ATTRIBUTE: { kind: 'SecondaryEngineAttribute', width: 1, hasValue: true },
	VISIBLE: { kind: 'Visibility', width: 1 },
	INVISIBLE: { kind: 'Visibility', width: 1 },
};

function attributeHead(tokens: MysqlDefinitionToken[], i: number): AttributeHead | undefined {
	const word = keyword(tokens[i]);
	const next = keyword(tokens[i + 1]);
	if (word === 'NOT' && next === 'NULL') return { kind: 'NotNull', width: 2 };
	if (word === 'PRIMARY' && next === 'KEY') return { kind: 'PrimaryKey', width: 2 };
	if (word === 'UNIQUE') return { kind: 'Unique', width: next === 'KEY' ? 2 : 1 };
	if (word === 'SERIAL' && next === 'DEFAULT' && keyword(tokens[i + 2]) === 'VALUE') {
		return { kind: 'SerialDefaultValue', width: 3 };
	}
	if (word === 'ON' && next === 'UPDATE') return { kind: 'OnUpdate', width: 2, hasValue: true };
	if (word === 'CHARACTER' && next === 'SET') return { kind: 'CharacterSet', width: 2, hasValue: true };
	if (word === 'GENERATED' && next === 'ALWAYS' && keyword(tokens[i + 2]) === 'AS') {
		return { kind: 'Generated', width: 3, hasValue: true };
	}
	return word && Object.hasOwn(attributeWords, word) ? attributeWords[word] : undefined;
}

function nextAttribute(tokens: MysqlDefinitionToken[], start: number, skipInitialValue = false): number {
	let angles = 0;
	for (let i = start; i < tokens.length; i++) {
		if (symbol(tokens[i], '(')) {
			const end = groupEnd(tokens, i);
			if (end < 0) return tokens.length;
			i = end;
		} else if (
			symbol(tokens[i], '<') &&
			(angles || ['ARRAY', 'MAP', 'STRUCT'].includes(keyword(tokens[i - 1]) ?? ''))
		) {
			angles++;
		} else if (angles && symbol(tokens[i], '>')) {
			angles--;
		} else if (!angles && !(skipInitialValue && i === start) && attributeHead(tokens, i)) {
			return i;
		}
	}
	return tokens.length;
}

function readColumn(sql: string, tokens: MysqlDefinitionToken[], dialect: MysqlDialect): MysqlSchemaTableItem {
	const raw = tokenText(sql, tokens);
	const name = identifier(tokens[0]);
	let cursor = nextAttribute(tokens, 1);
	if (name === undefined || identifier(tokens[1]) === undefined || cursor <= 1) return { kind: 'Raw', sql: raw };
	const dataType = tokenText(sql, tokens.slice(1, cursor));
	const attributes: MysqlSchemaColumnAttribute[] = [];
	while (cursor < tokens.length) {
		const head = attributeHead(tokens, cursor)!;
		const valueStart = cursor + head.width;
		const ref = head.kind === 'References' ? readReference(tokens, cursor) : undefined;
		const end = nextAttribute(tokens, ref?.end ?? valueStart, head.hasValue && !ref);
		attributes.push({
			kind: dialect === 'doris' && keyword(tokens[cursor]) === 'KEY' ? 'KeyColumn' : head.kind,
			sql: tokenText(sql, tokens.slice(cursor, end)),
			value: head.hasValue ? tokenText(sql, tokens.slice(valueStart, end)) || undefined : undefined,
			reference: ref?.reference,
		});
		cursor = end;
	}
	return { kind: 'Column', name, dataType, attributes, sql: raw };
}

function readQualifiedName(
	tokens: MysqlDefinitionToken[],
	start: number,
): { name: QualifiedName; end: number } | undefined {
	const first = identifier(tokens[start]);
	if (first === undefined) return undefined;
	const names = [first];
	let cursor = start + 1;
	while (names.length < 3 && symbol(tokens[cursor], '.')) {
		const part = identifier(tokens[cursor + 1]);
		if (part === undefined) return undefined;
		names.push(part);
		cursor += 2;
	}
	if (symbol(tokens[cursor], '.')) return undefined;
	const name: QualifiedName = { name: names.pop()! };
	if (names.length) name.db = names.pop();
	if (names.length) name.catalog = names[0];
	return { name, end: cursor };
}

function readReference(
	tokens: MysqlDefinitionToken[],
	start: number,
): { reference: MysqlSchemaReference; end: number } | undefined {
	if (keyword(tokens[start]) !== 'REFERENCES') return undefined;
	const relation = readQualifiedName(tokens, start + 1);
	if (!relation) return undefined;
	let cursor = relation.end;
	const reference: MysqlSchemaReference = { table: relation.name };
	if (symbol(tokens[cursor], '(')) {
		const close = groupEnd(tokens, cursor);
		if (close < 0) return { reference: { ...reference, columnsOpaque: true }, end: tokens.length };
		const columns = readNames(splitDefinitionList(tokens.slice(cursor + 1, close)));
		if (columns?.length) reference.columns = columns;
		else reference.columnsOpaque = true;
		cursor = close + 1;
	}
	if (keyword(tokens[cursor]) === 'MATCH') {
		const match = keyword(tokens[cursor + 1]);
		if (match === 'FULL' || match === 'PARTIAL' || match === 'SIMPLE') {
			reference.match = match;
			cursor += 2;
		}
	}
	while (keyword(tokens[cursor]) === 'ON') {
		const event = keyword(tokens[cursor + 1]);
		if (event !== 'DELETE' && event !== 'UPDATE') break;
		const first = keyword(tokens[cursor + 2]);
		const second = keyword(tokens[cursor + 3]);
		const one = first === 'CASCADE' || first === 'RESTRICT';
		if (
			!one &&
			!(first === 'SET' && (second === 'NULL' || second === 'DEFAULT')) &&
			!(first === 'NO' && second === 'ACTION')
		) {
			break;
		}
		const key = event === 'DELETE' ? 'onDelete' : 'onUpdate';
		reference[key] = one ? first : `${first} ${second}`;
		cursor += one ? 3 : 4;
	}
	return { reference, end: cursor };
}
