import { createLinearTransport, LinearServiceErrorCodes } from '@wener/client/linear';
import { describe, expect, test, vi } from 'vitest';
import { Cli, type CliContext } from '../../../cli/Cli';
import { createServiceCliCommand } from '../../cli/createServiceCliCommand';
import { SERVICE_CLI_EXIT_MORE_RESULTS } from '../../cli/ServiceCliDefinition';
import { createServiceProviderAdapter } from '../../runtime/createServiceProviderAdapter';
import type { ServiceRuntimeClient } from '../../runtime/types';
import { createLinearServiceToolClient } from '../client';
import { connection, viewer } from '../linear.fixture';
import { LinearServiceProvider } from '../LinearServiceProvider';
import { createLinearService } from '../server';
import { linearReadGraphqlPreflight, linearWriteGraphqlPreflight } from './api';
import { LinearCliDefinition } from './commands';

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

function createEndToEndFixture(
	options: { readOnly?: boolean; files?: Record<string, string>; stdin?: string; fetch?: typeof globalThis.fetch } = {},
) {
	const readOnly = options.readOnly ?? true;
	const fetch = options.fetch ?? vi.fn(async () => jsonResponse({ data: { viewer } }));
	const getEnv = vi.fn((name: string) => (name === 'LINEAR_TEST_KEY' ? 'fixture-api-key' : undefined));
	const readText = vi.fn(async (value: string) => {
		if (value === '-') {
			if (options.stdin === undefined) throw new Error('No fixture stdin');
			return options.stdin;
		}
		if (value.startsWith('@')) {
			const content = options.files?.[value.slice(1)];
			if (content === undefined) throw new Error(`Missing fixture file: ${value}`);
			return content;
		}
		return value;
	});
	const config = {
		provider: 'linear',
		readOnly,
		baseUrl: 'https://example.test/graphql',
		options: { apiKey: '${env.LINEAR_TEST_KEY}' },
	};
	const providerPromise = createServiceProviderAdapter(LinearServiceProvider).create({
		name: 'work',
		config,
		context: { services: { work: config } },
		fetch: fetch as typeof globalThis.fetch,
		getEnv,
	});
	const notice = vi.fn();
	const emitted: unknown[] = [];
	const cli = new Cli('test');
	cli.add(
		createServiceCliCommand(LinearCliDefinition, {
			readText,
			notice,
			async run(operation, runOptions, context: CliContext, prepare) {
				const isLocal = operation.localOptions?.some((name) => runOptions[name] === true) === true;
				if (isLocal) {
					const invoke = await prepare({ readOnly });
					if (!invoke.local) throw new Error('Local preview entry is missing');
					emitted.push(await invoke.local({ signal: context.signal }));
					return;
				}
				const invoke = await prepare({ readOnly });
				const provider = await providerPromise;
				const runtime: ServiceRuntimeClient = {
					getSchema: () => provider.getSchema(),
					call: (req, opts) => provider.call(req.body.toolName, req.body.input, opts),
				};
				const client = await createLinearServiceToolClient(runtime, 'work', {
					signal: context.signal,
				});
				emitted.push(await invoke(client, { signal: context.signal }));
			},
		}),
	);
	const context: CliContext = { stdout: vi.fn(), stderr: vi.fn(), signal: new AbortController().signal };
	return {
		cli,
		fetch,
		getEnv,
		readText,
		notice,
		emitted,
		context,
		async close() {
			const provider = await providerPromise;
			await provider.close?.();
		},
	};
}

describe('Linear Raw GraphQL server-side defense-in-depth', () => {
	test('executeReadGraphql rejects mutations, mixed docs, subscriptions, and malformed docs with zero HTTP', async () => {
		const fetch = vi.fn(async () => jsonResponse({ data: { viewer } }));
		const service = await createLinearService(connection({ apiKey: 'key', readOnly: false }), { fetch });
		try {
			for (const bad of [
				{ query: 'mutation { issueDelete(id: "1") { success } }' },
				{ query: 'mutation Delete($id: String!) { issueDelete(id: $id) { success } }', variables: { id: '1' } },
				{
					query: 'query Q { viewer { id } } mutation M { issueDelete(id: "1") { success } }',
					operationName: 'Q',
				},
				{ query: 'subscription { issueUpdates { id } }' },
				{ query: 'query { issues(filter: { description: { contains: """unclosed' },
				{ query: '# only comment' },
			]) {
				await expect(service.executeReadGraphql(bad)).rejects.toMatchObject({
					code: LinearServiceErrorCodes.InvalidRequest,
				});
			}
			expect(fetch).not.toHaveBeenCalled();

			// Pure query with mutation hidden in comment & block string succeeds
			const ok = await service.executeReadGraphql({
				query: '# mutation { issueDelete(id: "1") { success } }\nquery { viewer { id } }',
			});
			expect(ok).toEqual({ data: { viewer } });
			expect(fetch).toHaveBeenCalledTimes(1);
		} finally {
			await service.close();
		}
	});

	test('executeWriteGraphql enforces readOnly, rejects queries/forbidden docs, and never retries mutations', async () => {
		const roFetch = vi.fn(async () => jsonResponse({ data: { issueDelete: { success: true } } }));
		const roService = await createLinearService(connection({ apiKey: 'key', readOnly: true }), { fetch: roFetch });
		try {
			await expect(
				roService.executeWriteGraphql({ query: 'mutation { issueDelete(id: "1") { success } }' }),
			).rejects.toMatchObject({ code: LinearServiceErrorCodes.ReadOnly });
			expect(roFetch).not.toHaveBeenCalled();
		} finally {
			await roService.close();
		}

		// Writable service: rejects non-mutation & never retries on 503
		const sleep = vi.fn(async () => undefined);
		const rwFetch = vi.fn(async () => jsonResponse({ error: 'service unavailable' }, 503));
		const rwService = await createLinearService(connection({ apiKey: 'key', readOnly: false, maxRetries: 4 }), {
			fetch: rwFetch,
			sleep,
		});
		try {
			await expect(rwService.executeWriteGraphql({ query: '{ viewer { id } }' })).rejects.toMatchObject({
				code: LinearServiceErrorCodes.InvalidRequest,
			});
			await expect(
				rwService.executeWriteGraphql({ query: 'subscription { issueUpdates { id } }' }),
			).rejects.toMatchObject({
				code: LinearServiceErrorCodes.InvalidRequest,
			});
			expect(rwFetch).not.toHaveBeenCalled();

			await expect(
				rwService.executeWriteGraphql({
					query: 'fragment F on DeletePayload { success } mutation M { issueDelete(id: "1") { ...F } }',
					operationName: 'M',
				}),
			).rejects.toMatchObject({ code: LinearServiceErrorCodes.OperationFailed });
			expect(rwFetch).toHaveBeenCalledTimes(1);
			expect(sleep).not.toHaveBeenCalled();
		} finally {
			await rwService.close();
		}

		// Direct transport backup guard: fragment before mutation still never retries even without `retry: false`
		const transportFetch = vi.fn(async () => jsonResponse({ error: 'retry' }, 503));
		const transport = createLinearTransport(connection({ apiKey: 'key', readOnly: false, maxRetries: 3 }), {
			fetch: transportFetch,
			sleep,
		});
		try {
			await expect(
				transport.request('fragment F on DeletePayload { success } mutation M { issueDelete(id: "1") { ...F } }', {}),
			).rejects.toMatchObject({ code: LinearServiceErrorCodes.OperationFailed });
			expect(transportFetch).toHaveBeenCalledTimes(1);
			expect(sleep).not.toHaveBeenCalled();
		} finally {
			await transport.close();
		}
	});

	test('service-call preflight helpers block cross-routing before any runtime call', () => {
		expect(() => linearReadGraphqlPreflight({ query: '{ viewer { id } }' })).not.toThrow();
		expect(() => linearReadGraphqlPreflight({ query: 'mutation { issueDelete(id: "1") { success } }' })).toThrow(
			'executeWriteGraphql',
		);
		expect(() =>
			linearReadGraphqlPreflight({
				query: 'query Q { viewer { id } } mutation M { issueDelete(id: "1") { success } }',
				operationName: 'Q',
			}),
		).toThrow('executeWriteGraphql');
		expect(() => linearWriteGraphqlPreflight({ query: 'mutation { issueDelete(id: "1") { success } }' })).not.toThrow();
		expect(() => linearWriteGraphqlPreflight({ query: '{ viewer { id } }' })).toThrow('executeReadGraphql');
		expect(() => linearWriteGraphqlPreflight({ query: 'subscription { issueUpdates { id } }' })).toThrow(
			'subscriptions are not supported',
		);
	});
});

describe('Linear CLI `api` and `schema` commands over HTTP fixtures', () => {
	test('executes read-only queries (inline, @file, stdin, typed -F, raw -r, --variables-json) on read-only service', async () => {
		const seenBodies: Array<Record<string, unknown>> = [];
		const fixture = createEndToEndFixture({
			readOnly: true,
			files: {
				'q.graphql': 'query GetViewer($n: Int, $label: String, $flag: Boolean) { viewer { id name } }',
				'vars.json': '{"flag": true, "n": 1}',
			},
			stdin: '{ viewer { id } }',
			fetch: vi.fn(async (_url, init) => {
				seenBodies.push(JSON.parse(String(init?.body)));
				return jsonResponse({ data: { viewer } });
			}),
		});
		try {
			await fixture.cli.execute(['linear', 'api', '{ viewer { id } }'], fixture.context);
			expect(fixture.emitted.at(-1)).toEqual({ data: { viewer } });

			// `graphql` alias + @file + typed -F + raw -r + --variables-json merge + --operation-name
			await fixture.cli.execute(
				[
					'linear',
					'graphql',
					'@q.graphql',
					'--operation-name',
					'GetViewer',
					'--variables-json',
					'@vars.json',
					'-F',
					'n=42',
					'-r',
					'label=123',
				],
				fixture.context,
			);
			expect(seenBodies.at(-1)).toEqual({
				query: 'query GetViewer($n: Int, $label: String, $flag: Boolean) { viewer { id name } }',
				operationName: 'GetViewer',
				variables: { flag: true, n: 42, label: '123' },
			});

			// stdin `-`
			await fixture.cli.execute(['linear', 'api', '-'], fixture.context);
			expect(seenBodies.at(-1)).toEqual({ query: '{ viewer { id } }', variables: {} });
		} finally {
			await fixture.close();
		}
	});

	test('blocks @mutation.graphql and inline mutations on read-only or unconfirmed calls with zero HTTP/env', async () => {
		const mutationDoc = 'mutation Delete($id: String!) { issueDelete(id: $id) { success } }';
		const mixedDoc = 'query ReadOnly { viewer { id } } mutation Mut { issueDelete(id: "1") { success } }';

		// Read-only service blocks @mutation.graphql and @mixed.graphql even with --yes --confirm-high-risk
		const ro = createEndToEndFixture({
			readOnly: true,
			files: {
				'mutation.graphql': mutationDoc,
				'mixed.graphql': mixedDoc,
				'vars.json': '{"id":"secret"}',
			},
		});
		try {
			await expect(
				ro.cli.execute(
					['linear', 'api', '@mutation.graphql', '--variables-json', '@vars.json', '--yes', '--confirm-high-risk'],
					ro.context,
				),
			).rejects.toThrow('read-only');
			// Must NOT read --variables-json after gate rejects @mutation.graphql!
			expect(ro.readText).toHaveBeenCalledTimes(1);
			expect(ro.readText).toHaveBeenCalledWith('@mutation.graphql', ro.context, expect.any(Object));

			await expect(
				ro.cli.execute(
					['linear', 'api', '@mixed.graphql', '--operation-name', 'ReadOnly', '--yes', '--confirm-high-risk'],
					ro.context,
				),
			).rejects.toThrow('read-only');

			// Inline mutation fails BEFORE reading @vars.json
			ro.readText.mockClear();
			await expect(
				ro.cli.execute(['linear', 'api', mutationDoc, '--variables-json', '@vars.json'], ro.context),
			).rejects.toThrow('read-only');
			expect(ro.readText).not.toHaveBeenCalled();

			expect(ro.fetch).not.toHaveBeenCalled();
			expect(ro.getEnv).not.toHaveBeenCalled();
		} finally {
			await ro.close();
		}

		// Writable service still enforces --yes and --confirm-high-risk
		const rw = createEndToEndFixture({
			readOnly: false,
			files: { 'mutation.graphql': mutationDoc },
			fetch: vi.fn(async () => jsonResponse({ data: { issueDelete: { success: true } } })),
		});
		try {
			await expect(rw.cli.execute(['linear', 'api', '@mutation.graphql'], rw.context)).rejects.toThrow(
				'requires --yes',
			);
			await expect(rw.cli.execute(['linear', 'api', '@mutation.graphql', '--yes'], rw.context)).rejects.toThrow(
				'--confirm-high-risk',
			);
			expect(rw.fetch).not.toHaveBeenCalled();
			expect(rw.getEnv).not.toHaveBeenCalled();

			// With both confirmations, mutation executes
			await rw.cli.execute(
				['linear', 'api', '@mutation.graphql', '-F', 'id=LIN-1', '--yes', '--confirm-high-risk'],
				rw.context,
			);
			expect(rw.fetch).toHaveBeenCalledTimes(1);
			expect(rw.emitted.at(-1)).toEqual({ data: { issueDelete: { success: true } } });
		} finally {
			await rw.close();
		}
	});

	test('rejects --paginate on mutations and auto-paginates queries with exit code 3 on truncation', async () => {
		const mutationDoc = 'mutation Delete($id: String!) { issueDelete(id: $id) { success } }';
		const pagedQuery =
			'query($after: String) { teams(first: 1, after: $after) { nodes { id } pageInfo { hasNextPage endCursor } } }';
		let pageCall = 0;
		const fixture = createEndToEndFixture({
			readOnly: false,
			files: { 'mutation.graphql': mutationDoc },
			fetch: vi.fn(async () => {
				pageCall += 1;
				return jsonResponse({
					data: {
						teams: {
							nodes: [{ id: `t${pageCall}` }],
							pageInfo: { hasNextPage: true, endCursor: `cur${pageCall}` },
						},
					},
				});
			}),
		});
		try {
			await expect(
				fixture.cli.execute(
					['linear', 'api', mutationDoc, '--paginate', '--yes', '--confirm-high-risk'],
					fixture.context,
				),
			).rejects.toThrow('--paginate is only supported for GraphQL query');
			await expect(
				fixture.cli.execute(
					['linear', 'api', '@mutation.graphql', '--paginate', '--yes', '--confirm-high-risk'],
					fixture.context,
				),
			).rejects.toThrow('--paginate is only supported for GraphQL query');
			expect(fixture.fetch).not.toHaveBeenCalled();

			// Paginated query truncated at --page-limit 2 drives exit code 3 + continuation hint
			const res = await fixture.cli.execute(
				['linear', 'api', pagedQuery, '--paginate', '--page-limit', '2'],
				fixture.context,
			);
			expect(res?.exitCode).toBe(SERVICE_CLI_EXIT_MORE_RESULTS);
			expect(fixture.notice).toHaveBeenCalledWith(expect.stringContaining('--variable after=cur2'), fixture.context);
			expect(fixture.emitted.at(-1)).toMatchObject({
				data: { teams: { nodes: [{ id: 't1' }, { id: 't2' }], pageInfo: { hasNextPage: true, endCursor: 'cur2' } } },
				pages: 2,
				hasMore: true,
				endCursor: 'cur2',
			});
		} finally {
			await fixture.close();
		}
	});

	test('--dry-run previews queries and mutations locally with redacted variables, zero HTTP, and zero env', async () => {
		const fixture = createEndToEndFixture({
			readOnly: true,
			files: {
				'mutation.graphql':
					'mutation Delete($id: String!, $force: Boolean, $note: String) { issueDelete(id: $id) { success } }',
			},
		});
		try {
			await fixture.cli.execute(
				[
					'linear',
					'api',
					'@mutation.graphql',
					'-F',
					'id=secret-issue-id',
					'-F',
					'force=true',
					'-F',
					'note=null',
					'--dry-run',
				],
				fixture.context,
			);
			const mutationPreview = fixture.emitted.at(-1);
			expect(mutationPreview).toEqual({
				dryRun: true,
				operation: 'executeWriteGraphql',
				kind: 'mutation',
				risk: 'high-risk-write',
				endpoint: 'https://api.linear.app/graphql',
				query: expect.stringContaining('mutation Delete'),
				variables: { id: '<redacted>', force: true, note: null },
			});
			expect(JSON.stringify(mutationPreview)).not.toContain('secret-issue-id');

			await fixture.cli.execute(
				[
					'linear',
					'api',
					'query($teamId: String!) { team(id: $teamId) { id } }',
					'-F',
					'teamId=secret-team',
					'--dry-run',
				],
				fixture.context,
			);
			const queryPreview = fixture.emitted.at(-1);
			expect(queryPreview).toEqual({
				dryRun: true,
				operation: 'executeReadGraphql',
				kind: 'query',
				risk: 'read',
				endpoint: 'https://api.linear.app/graphql',
				query: 'query($teamId: String!) { team(id: $teamId) { id } }',
				variables: { teamId: '<redacted>' },
			});
			expect(JSON.stringify(queryPreview)).not.toContain('secret-team');

			expect(fixture.fetch).not.toHaveBeenCalled();
			expect(fixture.getEnv).not.toHaveBeenCalled();
		} finally {
			await fixture.close();
		}
	});

	test('schema command introspects full schema or single --type and renders concise table summaries', async () => {
		const seenQueries: Array<{ query: string; variables: Record<string, unknown> }> = [];
		const issueType = {
			kind: 'OBJECT',
			name: 'Issue',
			description: 'A Linear issue',
			fields: [
				{
					name: 'id',
					description: 'Unique identifier',
					args: [],
					type: { kind: 'NON_NULL', name: null, ofType: { kind: 'SCALAR', name: 'ID', ofType: null } },
				},
				{
					name: 'comments',
					description: 'Issue comments',
					args: [{ name: 'first', type: { kind: 'SCALAR', name: 'Int', ofType: null } }],
					type: { kind: 'NON_NULL', name: null, ofType: { kind: 'OBJECT', name: 'CommentConnection', ofType: null } },
				},
			],
		};
		const fullSchema = {
			queryType: { name: 'Query' },
			mutationType: { name: 'Mutation' },
			types: [{ kind: 'OBJECT', name: '__Schema', fields: [] }, issueType],
		};
		const fixture = createEndToEndFixture({
			readOnly: true,
			fetch: vi.fn(async (_url, init) => {
				const body = JSON.parse(String(init?.body));
				seenQueries.push(body);
				if (body.query.includes('__type')) {
					if (body.variables?.name === 'Missing') return jsonResponse({ data: { __type: null } });
					return jsonResponse({ data: { __type: issueType } });
				}
				return jsonResponse({ data: { __schema: fullSchema } });
			}),
		});
		try {
			await fixture.cli.execute(['linear', 'schema'], fixture.context);
			expect(fixture.emitted.at(-1)).toEqual({ schema: fullSchema });
			const schemaOp = LinearCliDefinition.commands.find((c) => c.name === 'schema')!;
			expect(schemaOp.table?.(fixture.emitted.at(-1))).toMatchObject({
				headers: ['name', 'kind', 'fields', 'description'],
				rows: [['Issue', 'OBJECT', 2, 'A Linear issue']],
			});

			await fixture.cli.execute(['linear', 'schema', '--type', 'Issue'], fixture.context);
			expect(seenQueries.at(-1)?.variables).toEqual({ name: 'Issue' });
			expect(fixture.emitted.at(-1)).toEqual({ type: issueType });
			expect(schemaOp.table?.(fixture.emitted.at(-1))).toMatchObject({
				headers: ['field', 'type', 'args', 'description'],
				rows: [
					['id', 'ID!', '', 'Unique identifier'],
					['comments', 'CommentConnection!', 'first: Int', 'Issue comments'],
				],
			});

			await expect(
				fixture.cli.execute(['linear', 'schema', '--type', 'Missing'], fixture.context),
			).rejects.toMatchObject({
				code: LinearServiceErrorCodes.NotFound,
			});
		} finally {
			await fixture.close();
		}
	});
});
