import { LinearServiceErrorCodes } from '@wener/client/linear';
import { describe, expect, test, vi } from 'vitest';
import { classifyGraphqlDocument, executeGraphqlWithPagination } from './graphql';

describe('Linear GraphQL lexical classifier (fail-closed)', () => {
	test('classifies valid pure query documents including shorthand, fragments, variables, directives, and BOM', () => {
		expect(classifyGraphqlDocument('{ viewer { id } }')).toEqual({
			kind: 'query',
			operations: [{ kind: 'query' }],
		});
		expect(classifyGraphqlDocument('\uFEFF{ viewer { id } }')).toEqual({
			kind: 'query',
			operations: [{ kind: 'query' }],
		});
		expect(
			classifyGraphqlDocument(
				'query GetIssues($first: Int = 10, $after: String) @cached { issues(first: $first, after: $after) { nodes { ...F } } } fragment F on Issue { id title }',
				'GetIssues',
			),
		).toEqual({
			kind: 'query',
			operations: [{ kind: 'query', name: 'GetIssues' }],
		});
		expect(classifyGraphqlDocument('fragment F on User { id } { viewer { ...F } }')).toEqual({
			kind: 'query',
			operations: [{ kind: 'query' }],
		});
	});

	test('ignores mutation/subscription keywords hidden inside comments, strings, and block strings', () => {
		// Comment hiding mutation before a query
		expect(
			classifyGraphqlDocument('# mutation { issueDelete(id: "1") { success } }\nquery { viewer { id } }'),
		).toMatchObject({ kind: 'query' });
		expect(classifyGraphqlDocument('{ viewer { id # subscription { issueUpdates { id } }\n } }')).toMatchObject({
			kind: 'query',
		});

		// Single-line string with escaped quotes and escaped backslashes
		expect(
			classifyGraphqlDocument(
				'query { issues(filter: { title: { eq: "mutation { issueDelete(id: \\"1\\") { success } }" } }) { nodes { id } } }',
			),
		).toMatchObject({ kind: 'query' });
		expect(
			classifyGraphqlDocument('query { issues(filter: { title: { eq: "trailing-backslash\\\\" } }) { nodes { id } } }'),
		).toMatchObject({ kind: 'query' });

		// Block string hiding mutation and escaped triple-quote \"""
		expect(
			classifyGraphqlDocument(
				'query { issues(filter: { description: { contains: """mutation { issueDelete(id: "1") { success } }""" } }) { nodes { id } } }',
			),
		).toMatchObject({ kind: 'query' });
		expect(
			classifyGraphqlDocument(
				'query { issues(filter: { description: { contains: """prefix \\""" mutation { issueDelete(id: "1") { success } }""" } }) { nodes { id } } }',
			),
		).toMatchObject({ kind: 'query' });

		// Block string hiding query inside an actual mutation must still classify as mutation
		expect(
			classifyGraphqlDocument(
				'mutation CreateWithDoc { issueCreate(input: { teamId: "t", title: """query { viewer { id } }""" }) { success } }',
			),
		).toMatchObject({ kind: 'mutation' });

		// CR (\r) terminates comment per GraphQL spec, exposing the real mutation on the next line
		expect(classifyGraphqlDocument('# harmless comment\rmutation { issueDelete(id: "1") { success } }')).toMatchObject({
			kind: 'mutation',
		});
	});

	test('classifies any document containing a mutation as mutation even when mixed with a named query', () => {
		const mixed =
			'query ReadViewer { viewer { id } } mutation DeleteIssue($id: String!) { issueDelete(id: $id) { success } }';
		expect(classifyGraphqlDocument(mixed)).toMatchObject({ kind: 'mutation' });
		// Even when operationName points at the query, fail-closed classifies the mixed document as mutation.
		expect(classifyGraphqlDocument(mixed, 'ReadViewer')).toMatchObject({ kind: 'mutation' });
		expect(classifyGraphqlDocument(mixed, 'DeleteIssue')).toMatchObject({ kind: 'mutation' });

		// Fragment preceding a mutation
		expect(
			classifyGraphqlDocument(
				'fragment Out on IssuePayload { success } mutation M($id: String!) { issueArchive(id: $id) { ...Out } }',
			),
		).toMatchObject({ kind: 'mutation' });
	});

	test('rejects subscriptions, empty/malformed documents, unclosed strings/block strings, and syntax bypasses', () => {
		const forbiddenCases: Array<[string, string | undefined, string]> = [
			['', undefined, 'empty string'],
			['   \n\t  ', undefined, 'whitespace only'],
			['# only a comment\n# second line', undefined, 'comments only'],
			['fragment F on Issue { id }', undefined, 'fragment without operation'],
			['subscription { issueUpdates { id } }', undefined, 'bare subscription'],
			['query Q { viewer { id } } subscription S { issueUpdates { id } }', 'Q', 'mixed query + subscription'],
			[
				'mutation M { issueDelete(id: "1") { success } } subscription S { issueUpdates { id } }',
				'M',
				'mixed mutation + subscription',
			],
			['query { viewer { id }', undefined, 'unclosed brace'],
			['{ viewer { id } } }', undefined, 'extra closing brace'],
			['query Q($id: String! { viewer { id } }', undefined, 'unclosed paren'],
			['query Q($ids: [String!) { viewer { id } }', undefined, 'mismatched bracket'],
			['{}', undefined, 'empty shorthand selection set'],
			['query Q {}', undefined, 'empty operation selection set'],
			['query { issues(filter: { title: { eq: "unclosed } }) { nodes { id } } }', undefined, 'unclosed string'],
			['query { issues(filter: { title: { eq: "line1\nline2" } }) { nodes { id } } }', undefined, 'newline in string'],
			[
				'query { issues(filter: { description: { contains: """unclosed block string } }) { nodes { id } } }',
				undefined,
				'unclosed block string',
			],
			[
				'query { issues(filter: { description: { contains: """escaped only \\"""',
				undefined,
				'block string ending with escaped triple quote',
			],
			['type Query { viewer: User }', undefined, 'SDL type definition'],
			['schema { query: Query }', undefined, 'SDL schema definition'],
			['extend type Query { x: String }', undefined, 'SDL extend'],
			['unknownOp { viewer { id } }', undefined, 'unknown top-level keyword'],
			['{ viewer { id } }; mutation { issueDelete(id: "1") { success } }', undefined, 'semicolon injection'],
			['query { viewer { id }\u0000 }', undefined, 'null byte'],
			['query A { viewer { id } } query A { viewer { name } }', 'A', 'duplicate operation name'],
			[
				'query A { viewer { id } } mutation A { issueDelete(id: "1") { success } }',
				'A',
				'duplicate cross-kind operation name',
			],
			['{ viewer { id } } query B { teams { nodes { id } } }', 'B', 'lone anonymous violation with query'],
			[
				'{ viewer { id } } mutation M { issueDelete(id: "1") { success } }',
				undefined,
				'lone anonymous violation with mutation',
			],
			['query A { viewer { id } }', 'Missing', 'missing operationName'],
			['{ viewer { id } }', 'Named', 'operationName on anonymous shorthand'],
			['query A { viewer { id } }', '   ', 'whitespace operationName'],
			['fragment on on Issue { id } { viewer { id } }', undefined, 'invalid fragment name "on"'],
			[
				'fragment F on Issue { id } fragment F on Issue { title } { viewer { id } }',
				undefined,
				'duplicate fragment name',
			],
		];

		for (const [doc, opName, label] of forbiddenCases) {
			const res = classifyGraphqlDocument(doc, opName);
			expect(res.kind, label).toBe('forbidden');
			expect(res.reason, label).toBeTruthy();
		}
	});
});

describe('Linear GraphQL auto-pagination flow', () => {
	const pagedQuery =
		'query ListTeams($after: String) { teams(first: 1, after: $after) { nodes { id key } pageInfo { hasNextPage endCursor } } }';

	test('merges single-connection Relay pages and stops cleanly at end or maxPages budget', async () => {
		const executeReadGraphql = vi
			.fn()
			.mockResolvedValueOnce({
				data: { teams: { nodes: [{ id: '1', key: 'A' }], pageInfo: { hasNextPage: true, endCursor: 'c1' } } },
			})
			.mockResolvedValueOnce({
				data: { teams: { nodes: [{ id: '2', key: 'B' }], pageInfo: { hasNextPage: true, endCursor: 'c2' } } },
			})
			.mockResolvedValueOnce({
				data: { teams: { nodes: [{ id: '3', key: 'C' }], pageInfo: { hasNextPage: false, endCursor: 'c3' } } },
			});

		const full = await executeGraphqlWithPagination({ executeReadGraphql }, { query: pagedQuery });
		expect(full).toEqual({
			data: {
				teams: {
					nodes: [
						{ id: '1', key: 'A' },
						{ id: '2', key: 'B' },
						{ id: '3', key: 'C' },
					],
					pageInfo: { hasNextPage: false, endCursor: 'c3' },
				},
			},
			pageInfo: { hasNextPage: false, endCursor: 'c3' },
			pages: 3,
			hasMore: false,
		});
		expect(executeReadGraphql).toHaveBeenCalledTimes(3);
		expect(executeReadGraphql).toHaveBeenNthCalledWith(2, expect.objectContaining({ variables: { after: 'c1' } }), {
			signal: undefined,
		});

		// Truncated at maxPages budget
		executeReadGraphql.mockReset();
		executeReadGraphql
			.mockResolvedValueOnce({
				data: { teams: { nodes: [{ id: '1' }], pageInfo: { hasNextPage: true, endCursor: 'c1' } } },
			})
			.mockResolvedValueOnce({
				data: { teams: { nodes: [{ id: '2' }], pageInfo: { hasNextPage: true, endCursor: 'c2' } } },
			});
		const capped = await executeGraphqlWithPagination({ executeReadGraphql }, { query: pagedQuery }, { maxPages: 2 });
		expect(capped).toEqual({
			data: {
				teams: {
					nodes: [{ id: '1' }, { id: '2' }],
					pageInfo: { hasNextPage: true, endCursor: 'c2' },
				},
			},
			pageInfo: { hasNextPage: true, endCursor: 'c2' },
			pages: 2,
			hasMore: true,
			endCursor: 'c2',
		});
		expect(executeReadGraphql).toHaveBeenCalledTimes(2);
	});

	test('supports nested single Relay connection with edges', async () => {
		const nestedQuery =
			'query TeamIssues($id: String!, $after: String) { team(id: $id) { id issues(after: $after) { edges { cursor node { id } } pageInfo { hasNextPage endCursor } } } }';
		const executeReadGraphql = vi
			.fn()
			.mockResolvedValueOnce({
				data: {
					team: {
						id: 't1',
						issues: { edges: [{ cursor: 'e1', node: { id: 'i1' } }], pageInfo: { hasNextPage: true, endCursor: 'e1' } },
					},
				},
			})
			.mockResolvedValueOnce({
				data: {
					team: {
						id: 't1',
						issues: {
							edges: [{ cursor: 'e2', node: { id: 'i2' } }],
							pageInfo: { hasNextPage: false, endCursor: 'e2' },
						},
					},
				},
			});

		const res = await executeGraphqlWithPagination(
			{ executeReadGraphql },
			{ query: nestedQuery, variables: { id: 't1' } },
		);
		expect(res.data).toEqual({
			team: {
				id: 't1',
				issues: {
					edges: [
						{ cursor: 'e1', node: { id: 'i1' } },
						{ cursor: 'e2', node: { id: 'i2' } },
					],
					pageInfo: { hasNextPage: false, endCursor: 'e2' },
				},
			},
		});
		expect(res.pages).toBe(2);
		expect(res.hasMore).toBe(false);
	});

	test('rejects mutations and forbidden documents before invoking service', async () => {
		const executeReadGraphql = vi.fn();
		await expect(
			executeGraphqlWithPagination({ executeReadGraphql }, { query: 'mutation { issueDelete(id: "1") { success } }' }),
		).rejects.toMatchObject({ code: LinearServiceErrorCodes.InvalidRequest });
		await expect(
			executeGraphqlWithPagination({ executeReadGraphql }, { query: 'subscription { issueUpdates { id } }' }),
		).rejects.toMatchObject({ code: LinearServiceErrorCodes.InvalidRequest });
		expect(executeReadGraphql).not.toHaveBeenCalled();
	});

	test('refuses repeated cursors, missing endCursor, multiple connections, and mid-stream failures', async () => {
		// Repeated cursor cycle
		await expect(
			executeGraphqlWithPagination(
				{
					executeReadGraphql: vi.fn(async () => ({
						data: { teams: { nodes: [{ id: '1' }], pageInfo: { hasNextPage: true, endCursor: 'loop' } } },
					})),
				},
				{ query: pagedQuery, variables: { after: 'loop' } },
			),
		).rejects.toThrow('cursor seen before');

		// Missing endCursor when hasNextPage is true
		await expect(
			executeGraphqlWithPagination(
				{
					executeReadGraphql: vi.fn(async () => ({
						data: { teams: { nodes: [], pageInfo: { hasNextPage: true, endCursor: null } } },
					})),
				},
				{ query: pagedQuery },
			),
		).rejects.toThrow('without an endCursor');

		// Multiple connections in one query
		await expect(
			executeGraphqlWithPagination(
				{
					executeReadGraphql: vi.fn(async () => ({
						data: {
							teams: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
							projects: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
						},
					})),
				},
				{
					query:
						'{ teams { nodes { id } pageInfo { hasNextPage } } projects { nodes { id } pageInfo { hasNextPage } } }',
				},
			),
		).rejects.toThrow('single Relay connection');

		// Mid-stream failure does not return partial results
		const failing = vi
			.fn()
			.mockResolvedValueOnce({
				data: { teams: { nodes: [{ id: '1' }], pageInfo: { hasNextPage: true, endCursor: 'c1' } } },
			})
			.mockRejectedValueOnce(new Error('upstream failure'));
		await expect(executeGraphqlWithPagination({ executeReadGraphql: failing }, { query: pagedQuery })).rejects.toThrow(
			'failed on page 2 after 1 page(s)',
		);
	});
});
