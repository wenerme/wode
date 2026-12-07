import { LinearServiceError, LinearServiceErrorCodes } from '@wener/client/linear';
import type { ILinearService } from '../ILinearService';
import type { LinearServiceCallOptions, LinearServiceInputs } from '../LinearServiceContract';
import { LINEAR_PAGE_LIMIT_DEFAULT, LINEAR_PAGE_LIMIT_MAX } from './pages';

export type LinearGraphqlOperationKind = 'query' | 'mutation' | 'forbidden';

export interface LinearGraphqlOperationInfo {
	kind: 'query' | 'mutation' | 'subscription';
	name?: string;
}

export interface LinearGraphqlClassification {
	kind: LinearGraphqlOperationKind;
	operations: readonly LinearGraphqlOperationInfo[];
	reason?: string;
}

interface GraphqlToken {
	kind: 'name' | 'punctuator' | 'string' | 'number';
	value: string;
}

class GraphqlLexError extends Error {}

function isNameStart(code: number): boolean {
	return (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a) || code === 0x5f;
}

function isNameContinue(code: number): boolean {
	return isNameStart(code) || (code >= 0x30 && code <= 0x39);
}

function isDigit(code: number): boolean {
	return code >= 0x30 && code <= 0x39;
}

function isIllegalSourceChar(code: number): boolean {
	return (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) || code === 0x7f;
}

/**
 * Lex a GraphQL document according to the GraphQL specification.
 * Skips comments (`#...`), string literals (`"..."` with escapes), and block strings (`"""..."""` with `\"""`).
 * Throws `GraphqlLexError` on any unclosed literal or illegal character (fail-closed).
 */
function tokenizeGraphql(source: string): GraphqlToken[] {
	const tokens: GraphqlToken[] = [];
	const len = source.length;
	let i = 0;

	while (i < len) {
		const code = source.charCodeAt(i);
		// Ignored tokens: BOM, whitespace, line terminators, commas.
		if (code === 0xfeff || code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d || code === 0x2c) {
			i += 1;
			continue;
		}
		if (isIllegalSourceChar(code)) {
			throw new GraphqlLexError('GraphQL document contains an illegal control character');
		}
		// Comment: `#` to end of line (`\n`, `\r`, or EOF).
		if (code === 0x23) {
			i += 1;
			while (i < len) {
				const c = source.charCodeAt(i);
				if (c === 0x0a || c === 0x0d) break;
				if (isIllegalSourceChar(c)) {
					throw new GraphqlLexError('GraphQL comment contains an illegal control character');
				}
				i += 1;
			}
			continue;
		}
		// Block string: `"""..."""` with `\"""` escape sequence.
		if (code === 0x22 && source.startsWith('"""', i)) {
			i += 3;
			const start = i;
			let closed = false;
			while (i < len) {
				const c = source.charCodeAt(i);
				if (isIllegalSourceChar(c)) {
					throw new GraphqlLexError('GraphQL block string contains an illegal control character');
				}
				if (c === 0x5c && source.startsWith('\\"""', i)) {
					i += 4;
					continue;
				}
				if (c === 0x22 && source.startsWith('"""', i)) {
					tokens.push({ kind: 'string', value: source.slice(start, i) });
					i += 3;
					closed = true;
					break;
				}
				i += 1;
			}
			if (!closed) {
				throw new GraphqlLexError('GraphQL document has an unterminated block string');
			}
			continue;
		}
		// Single-line string: `"..."` with `\"` / `\\` escapes; line terminators forbidden.
		if (code === 0x22) {
			i += 1;
			const start = i;
			let closed = false;
			while (i < len) {
				const c = source.charCodeAt(i);
				if (c === 0x0a || c === 0x0d) {
					throw new GraphqlLexError('GraphQL string literal cannot contain an unescaped line terminator');
				}
				if (isIllegalSourceChar(c)) {
					throw new GraphqlLexError('GraphQL string literal contains an illegal control character');
				}
				if (c === 0x5c) {
					if (i + 1 >= len) {
						throw new GraphqlLexError('GraphQL document has an unterminated string escape');
					}
					const escaped = source.charCodeAt(i + 1);
					if (escaped === 0x0a || escaped === 0x0d || isIllegalSourceChar(escaped)) {
						throw new GraphqlLexError('GraphQL string literal contains an invalid escape sequence');
					}
					i += 2;
					continue;
				}
				if (c === 0x22) {
					tokens.push({ kind: 'string', value: source.slice(start, i) });
					i += 1;
					closed = true;
					break;
				}
				i += 1;
			}
			if (!closed) {
				throw new GraphqlLexError('GraphQL document has an unterminated string literal');
			}
			continue;
		}
		// Spread punctuator `...`
		if (code === 0x2e) {
			if (source.startsWith('...', i)) {
				tokens.push({ kind: 'punctuator', value: '...' });
				i += 3;
				continue;
			}
			throw new GraphqlLexError('GraphQL document contains an unexpected "." token');
		}
		// Single-character punctuators: ! $ & ( ) : = @ [ ] { | }
		if (
			code === 0x21 ||
			code === 0x24 ||
			code === 0x26 ||
			code === 0x28 ||
			code === 0x29 ||
			code === 0x3a ||
			code === 0x3d ||
			code === 0x40 ||
			code === 0x5b ||
			code === 0x5d ||
			code === 0x7b ||
			code === 0x7c ||
			code === 0x7d
		) {
			tokens.push({ kind: 'punctuator', value: source[i]! });
			i += 1;
			continue;
		}
		// Name
		if (isNameStart(code)) {
			const start = i;
			i += 1;
			while (i < len && isNameContinue(source.charCodeAt(i))) i += 1;
			tokens.push({ kind: 'name', value: source.slice(start, i) });
			continue;
		}
		// IntValue / FloatValue
		if (code === 0x2d || isDigit(code)) {
			const start = i;
			if (code === 0x2d) i += 1;
			if (i >= len || !isDigit(source.charCodeAt(i))) {
				throw new GraphqlLexError('GraphQL document contains an invalid number token');
			}
			if (source.charCodeAt(i) === 0x30) {
				i += 1;
				if (i < len && isDigit(source.charCodeAt(i))) {
					throw new GraphqlLexError('GraphQL number cannot have leading zeroes');
				}
			} else {
				while (i < len && isDigit(source.charCodeAt(i))) i += 1;
			}
			if (i < len && source.charCodeAt(i) === 0x2e) {
				i += 1;
				if (i >= len || !isDigit(source.charCodeAt(i))) {
					throw new GraphqlLexError('GraphQL float requires digits after decimal point');
				}
				while (i < len && isDigit(source.charCodeAt(i))) i += 1;
			}
			if (i < len && (source.charCodeAt(i) === 0x65 || source.charCodeAt(i) === 0x45)) {
				i += 1;
				if (i < len && (source.charCodeAt(i) === 0x2b || source.charCodeAt(i) === 0x2d)) i += 1;
				if (i >= len || !isDigit(source.charCodeAt(i))) {
					throw new GraphqlLexError('GraphQL float exponent requires digits');
				}
				while (i < len && isDigit(source.charCodeAt(i))) i += 1;
			}
			if (i < len && (isNameStart(source.charCodeAt(i)) || source.charCodeAt(i) === 0x2e)) {
				throw new GraphqlLexError('GraphQL number cannot be immediately followed by a name or "."');
			}
			tokens.push({ kind: 'number', value: source.slice(start, i) });
			continue;
		}
		throw new GraphqlLexError('GraphQL document contains an unexpected character');
	}

	return tokens;
}

const CLOSING_DELIM: Readonly<Record<string, string>> = {
	'{': '}',
	'(': ')',
	'[': ']',
};

/** Consume a balanced `{...}` or `(...)` group, validating all nested delimiters. Returns inner token count. */
function skipBalanced(
	tokens: readonly GraphqlToken[],
	start: number,
	open: '{' | '(',
): { next: number; innerCount: number } {
	const first = tokens[start];
	if (!first || first.kind !== 'punctuator' || first.value !== open) {
		throw new GraphqlLexError(`Expected "${open}" in GraphQL document`);
	}
	const stack: string[] = [CLOSING_DELIM[open]!];
	let i = start + 1;
	while (i < tokens.length && stack.length > 0) {
		const token = tokens[i]!;
		if (token.kind === 'punctuator') {
			const expectedClose = CLOSING_DELIM[token.value];
			if (expectedClose) {
				stack.push(expectedClose);
			} else if (token.value === '}' || token.value === ')' || token.value === ']') {
				const top = stack.pop();
				if (top !== token.value) {
					throw new GraphqlLexError('GraphQL document has mismatched brackets or braces');
				}
			}
		}
		i += 1;
	}
	if (stack.length > 0) {
		throw new GraphqlLexError('GraphQL document has unclosed brackets or braces');
	}
	return { next: i, innerCount: i - start - 2 };
}

function skipDirectives(tokens: readonly GraphqlToken[], start: number): number {
	let i = start;
	while (i < tokens.length && tokens[i]!.kind === 'punctuator' && tokens[i]!.value === '@') {
		i += 1;
		const nameToken = tokens[i];
		if (!nameToken || nameToken.kind !== 'name') {
			throw new GraphqlLexError('GraphQL directive requires a name after "@"');
		}
		i += 1;
		if (i < tokens.length && tokens[i]!.kind === 'punctuator' && tokens[i]!.value === '(') {
			const group = skipBalanced(tokens, i, '(');
			if (group.innerCount === 0) {
				throw new GraphqlLexError('GraphQL directive argument list cannot be empty');
			}
			i = group.next;
		}
	}
	return i;
}

function forbidden(
	reason: string,
	operations: readonly LinearGraphqlOperationInfo[] = [],
): LinearGraphqlClassification {
	return { kind: 'forbidden', operations, reason };
}

/**
 * Browser-safe fail-closed lexical classifier for executable GraphQL documents.
 *
 * Security invariants:
 * - Comments, strings, and block strings are lexically skipped and never influence classification.
 * - Any lexer error, unbalanced delimiter, empty selection set, unknown/SDL top-level definition,
 *   subscription, duplicate operation name, missing target `operationName`, or lone-anonymous violation
 *   returns `{ kind: 'forbidden' }`.
 * - If ANY executable operation in the document is a `mutation` (even alongside a `query` with
 *   `operationName` pointing to the query), the entire document classifies as `'mutation'`.
 * - Only pure query documents (including shorthand `{ ... }` and `fragment` definitions) return `'query'`.
 */
export function classifyGraphqlDocument(document: string, operationName?: string): LinearGraphqlClassification {
	if (typeof document !== 'string' || !document.trim()) {
		return forbidden('GraphQL document must not be empty');
	}
	if (operationName !== undefined && !operationName.trim()) {
		return forbidden('GraphQL operationName must not be empty');
	}

	let tokens: GraphqlToken[];
	try {
		tokens = tokenizeGraphql(document);
	} catch (error) {
		return forbidden(error instanceof Error ? error.message : 'GraphQL document failed lexical validation');
	}

	if (tokens.length === 0) {
		return forbidden('GraphQL document contains no executable operation');
	}

	const operations: LinearGraphqlOperationInfo[] = [];
	const seenFragments = new Set<string>();
	let i = 0;

	try {
		while (i < tokens.length) {
			const token = tokens[i]!;
			// Anonymous shorthand query: `{ ... }`
			if (token.kind === 'punctuator' && token.value === '{') {
				const body = skipBalanced(tokens, i, '{');
				if (body.innerCount === 0) {
					return forbidden('GraphQL selection set must not be empty');
				}
				operations.push({ kind: 'query' });
				i = body.next;
				continue;
			}
			if (token.kind !== 'name') {
				return forbidden('GraphQL document contains an unexpected top-level token');
			}
			if (token.value === 'query' || token.value === 'mutation' || token.value === 'subscription') {
				const kind = token.value;
				i += 1;
				let name: string | undefined;
				if (i < tokens.length && tokens[i]!.kind === 'name') {
					name = tokens[i]!.value;
					i += 1;
				}
				if (i < tokens.length && tokens[i]!.kind === 'punctuator' && tokens[i]!.value === '(') {
					const vars = skipBalanced(tokens, i, '(');
					if (vars.innerCount === 0) {
						return forbidden('GraphQL variable definition list must not be empty');
					}
					i = vars.next;
				}
				i = skipDirectives(tokens, i);
				const body = skipBalanced(tokens, i, '{');
				if (body.innerCount === 0) {
					return forbidden('GraphQL selection set must not be empty');
				}
				operations.push({ kind, ...(name ? { name } : {}) });
				i = body.next;
				continue;
			}
			if (token.value === 'fragment') {
				i += 1;
				const fragName = tokens[i];
				if (!fragName || fragName.kind !== 'name' || fragName.value === 'on') {
					return forbidden('GraphQL fragment definition requires a valid fragment name');
				}
				if (seenFragments.has(fragName.value)) {
					return forbidden('GraphQL document contains duplicate fragment names');
				}
				seenFragments.add(fragName.value);
				i += 1;
				const onToken = tokens[i];
				if (!onToken || onToken.kind !== 'name' || onToken.value !== 'on') {
					return forbidden('GraphQL fragment definition requires "on <TypeName>"');
				}
				i += 1;
				const typeToken = tokens[i];
				if (!typeToken || typeToken.kind !== 'name') {
					return forbidden('GraphQL fragment definition requires a type condition');
				}
				i += 1;
				i = skipDirectives(tokens, i);
				const body = skipBalanced(tokens, i, '{');
				if (body.innerCount === 0) {
					return forbidden('GraphQL fragment selection set must not be empty');
				}
				i = body.next;
				continue;
			}
			return forbidden(`GraphQL top-level definition "${token.value}" is not allowed`);
		}
	} catch (error) {
		return forbidden(error instanceof Error ? error.message : 'GraphQL document has invalid syntax', operations);
	}

	if (operations.length === 0) {
		return forbidden('GraphQL document contains no executable operation');
	}
	if (operations.some((op) => op.kind === 'subscription')) {
		return forbidden('GraphQL subscriptions are not supported', operations);
	}

	const seenNames = new Set<string>();
	for (const op of operations) {
		if (op.name) {
			if (seenNames.has(op.name)) {
				return forbidden('GraphQL document contains duplicate operation names', operations);
			}
			seenNames.add(op.name);
		}
	}

	if (operations.length > 1 && operations.some((op) => !op.name)) {
		return forbidden('Anonymous GraphQL operation must be the only operation in the document', operations);
	}

	if (operationName !== undefined) {
		const target = operationName.trim();
		if (!seenNames.has(target)) {
			return forbidden('Requested GraphQL operationName was not found in document', operations);
		}
	}

	// Fail-closed: any mutation anywhere in the document classifies the whole document as a mutation,
	// even if a query operationName is supplied.
	if (operations.some((op) => op.kind === 'mutation')) {
		return { kind: 'mutation', operations };
	}

	return { kind: 'query', operations };
}

export type LinearGraphqlVariables = NonNullable<LinearServiceInputs['executeReadGraphql']['variables']>;

export interface LinearGraphqlPaginationInput {
	query: string;
	variables?: LinearGraphqlVariables;
	operationName?: string;
}

export interface LinearGraphqlPaginationOptions extends LinearServiceCallOptions {
	maxPages?: number;
	cursorVariable?: string;
	label?: string;
}

export interface LinearPaginatedGraphqlResult {
	data: Record<string, unknown>;
	pageInfo?: {
		hasNextPage: boolean;
		endCursor: string | null;
	};
	pages: number;
	hasMore: boolean;
	endCursor?: string;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

interface RelayConnectionMatch {
	path: string[];
	connection: Record<string, unknown>;
}

/** Find Relay connections (`pageInfo.hasNextPage` boolean + `nodes` or `edges` array) along plain-object paths. */
function findRelayConnections(root: Record<string, unknown>, path: string[] = []): RelayConnectionMatch[] {
	const matches: RelayConnectionMatch[] = [];
	const pageInfo = root.pageInfo;
	const hasNodesOrEdges = Array.isArray(root.nodes) || Array.isArray(root.edges);
	if (isPlainRecord(pageInfo) && typeof pageInfo.hasNextPage === 'boolean' && hasNodesOrEdges) {
		matches.push({ path, connection: root });
		return matches;
	}
	for (const [key, value] of Object.entries(root)) {
		if (isPlainRecord(value)) {
			matches.push(...findRelayConnections(value, [...path, key]));
		}
	}
	return matches;
}

function getAtPath(root: Record<string, unknown>, path: readonly string[]): Record<string, unknown> | undefined {
	let current: unknown = root;
	for (const key of path) {
		if (!isPlainRecord(current)) return undefined;
		current = current[key];
	}
	return isPlainRecord(current) ? current : undefined;
}

function cloneWithUpdatedPath(
	root: Record<string, unknown>,
	path: readonly string[],
	replacement: Record<string, unknown>,
): Record<string, unknown> {
	if (path.length === 0) return replacement;
	const [head, ...rest] = path;
	const nextChild = isPlainRecord(root[head!]) ? (root[head!] as Record<string, unknown>) : {};
	return {
		...root,
		[head!]: cloneWithUpdatedPath(nextChild, rest, replacement),
	};
}

function readPageInfo(connection: Record<string, unknown>): { hasNextPage: boolean; endCursor: string | null } {
	const info = isPlainRecord(connection.pageInfo) ? connection.pageInfo : {};
	return {
		hasNextPage: info.hasNextPage === true,
		endCursor: typeof info.endCursor === 'string' && info.endCursor.length > 0 ? info.endCursor : null,
	};
}

function clampPageBudget(maxPages: number | undefined): number {
	return Math.min(Math.max(1, maxPages ?? LINEAR_PAGE_LIMIT_DEFAULT), LINEAR_PAGE_LIMIT_MAX);
}

/**
 * Auto-paginate a single-connection Relay GraphQL query up to `maxPages`.
 * Refuses mutations and invalid documents before making any service call, guards against
 * missing or repeated cursors, and fails closed on mid-stream errors.
 */
export async function executeGraphqlWithPagination(
	service: Pick<ILinearService, 'executeReadGraphql'>,
	input: LinearGraphqlPaginationInput,
	options: LinearGraphqlPaginationOptions = {},
): Promise<LinearPaginatedGraphqlResult> {
	const classification = classifyGraphqlDocument(input.query, input.operationName);
	if (classification.kind === 'mutation') {
		throw new LinearServiceError(
			LinearServiceErrorCodes.InvalidRequest,
			'GraphQL pagination (--paginate) is only supported for queries, not mutations',
		);
	}
	if (classification.kind !== 'query') {
		throw new LinearServiceError(
			LinearServiceErrorCodes.InvalidRequest,
			classification.reason ?? 'GraphQL document is not a valid read-only query',
		);
	}

	const limit = clampPageBudget(options.maxPages);
	const cursorVariable = options.cursorVariable ?? 'after';
	const label = options.label ?? 'api';
	const baseVariables: LinearGraphqlVariables = input.variables ? { ...input.variables } : {};
	const initialCursor =
		typeof baseVariables[cursorVariable] === 'string' && (baseVariables[cursorVariable] as string).length > 0
			? (baseVariables[cursorVariable] as string)
			: undefined;
	const seen = new Set<string>(initialCursor ? [initialCursor] : []);

	const fetchPage = async (cursor: string | undefined, pageNumber: number): Promise<Record<string, unknown>> => {
		options.signal?.throwIfAborted();
		const variables: LinearGraphqlVariables | undefined =
			cursor === undefined
				? Object.keys(baseVariables).length > 0
					? baseVariables
					: undefined
				: { ...baseVariables, [cursorVariable]: cursor };
		try {
			const response = await service.executeReadGraphql(
				{
					query: input.query,
					...(variables ? { variables } : {}),
					...(input.operationName ? { operationName: input.operationName } : {}),
				},
				{ signal: options.signal },
			);
			if (!isPlainRecord(response) || !isPlainRecord(response.data)) {
				throw new LinearServiceError(LinearServiceErrorCodes.OperationFailed, 'Linear GraphQL response missing data');
			}
			return response.data;
		} catch (error) {
			options.signal?.throwIfAborted();
			if (pageNumber === 1) throw error;
			throw new LinearServiceError(
				LinearServiceErrorCodes.OperationFailed,
				`Linear ${label} failed on page ${pageNumber} after ${pageNumber - 1} page(s)`,
			);
		}
	};

	const firstData = await fetchPage(initialCursor, 1);
	const connections = findRelayConnections(firstData);
	if (connections.length === 0) {
		return { data: firstData, pages: 1, hasMore: false };
	}
	if (connections.length > 1) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.InvalidRequest,
			'GraphQL pagination supports queries with a single Relay connection',
		);
	}

	const { path, connection: firstConnection } = connections[0]!;
	const mergedNodes = Array.isArray(firstConnection.nodes) ? [...firstConnection.nodes] : undefined;
	const mergedEdges = Array.isArray(firstConnection.edges) ? [...firstConnection.edges] : undefined;
	let latestConnection = firstConnection;
	let info = readPageInfo(firstConnection);
	let pages = 1;

	while (info.hasNextPage) {
		const nextCursor = info.endCursor;
		if (!nextCursor) {
			throw new LinearServiceError(
				LinearServiceErrorCodes.OperationFailed,
				`Linear ${label} page ${pages} reported more results without an endCursor`,
			);
		}
		if (seen.has(nextCursor)) {
			throw new LinearServiceError(
				LinearServiceErrorCodes.OperationFailed,
				`Linear ${label} page ${pages} returned a cursor seen before`,
			);
		}
		seen.add(nextCursor);
		if (pages >= limit) {
			const finalConnection: Record<string, unknown> = {
				...latestConnection,
				...(mergedNodes ? { nodes: mergedNodes } : {}),
				...(mergedEdges ? { edges: mergedEdges } : {}),
				pageInfo: {
					...(isPlainRecord(latestConnection.pageInfo) ? latestConnection.pageInfo : {}),
					hasNextPage: true,
					endCursor: nextCursor,
				},
			};
			return {
				data: cloneWithUpdatedPath(firstData, path, finalConnection),
				pageInfo: { hasNextPage: true, endCursor: nextCursor },
				pages,
				hasMore: true,
				endCursor: nextCursor,
			};
		}

		pages += 1;
		const nextData = await fetchPage(nextCursor, pages);
		const nextConnection = getAtPath(nextData, path);
		if (!nextConnection) {
			throw new LinearServiceError(
				LinearServiceErrorCodes.OperationFailed,
				`Linear ${label} page ${pages} did not return the expected connection`,
			);
		}
		if (mergedNodes && Array.isArray(nextConnection.nodes)) {
			for (const item of nextConnection.nodes) mergedNodes.push(item);
		}
		if (mergedEdges && Array.isArray(nextConnection.edges)) {
			for (const item of nextConnection.edges) mergedEdges.push(item);
		}
		latestConnection = nextConnection;
		info = readPageInfo(nextConnection);
	}

	const finalConnection: Record<string, unknown> = {
		...latestConnection,
		...(mergedNodes ? { nodes: mergedNodes } : {}),
		...(mergedEdges ? { edges: mergedEdges } : {}),
		pageInfo: {
			...(isPlainRecord(latestConnection.pageInfo) ? latestConnection.pageInfo : {}),
			hasNextPage: false,
			endCursor: info.endCursor,
		},
	};
	return {
		data: cloneWithUpdatedPath(firstData, path, finalConnection),
		pageInfo: { hasNextPage: false, endCursor: info.endCursor },
		pages,
		hasMore: false,
	};
}
