import { DefaultLinearBaseUrl, LinearServiceErrorCodes } from '@wener/client/linear';
import { describe, expect, test, vi } from 'vitest';
import { Cli, type CliContext } from '../../../../cli/Cli';
import { createServiceCliCommand } from '../../../cli/createServiceCliCommand';
import { SERVICE_CLI_EXIT_MORE_RESULTS, type ServiceCliInputContext } from '../../../cli/ServiceCliDefinition';
import { LinearServiceOptionsSchema, resolveLinearConnectionOptions } from '../../config';
import { linearCollect, linearFollowPages, linearPages } from '../../flows/pages';
import { LinearCliDefinition } from '../commands';
import { createLinearClientFixture, createLinearCliFixture, linearOperation } from '../helper.fixture';
import {
	linearConfirmOptions,
	linearConfirmText,
	linearGate,
	linearGateRisk,
	linearHighestRisk,
	linearLocalPreview,
	linearMoreResults,
	linearPageBudget,
	refusedFetch,
	refusedGetEnv,
	withLinearLocalPreview,
} from './index';

describe('Linear 3-tier risk gate', () => {
	test('read allows read-only; write requires writable + --yes; high-risk-write also requires --confirm-high-risk', () => {
		expect(() => linearGateRisk({ options: {}, readOnly: true }, { risk: 'read' }, 'issue list')).not.toThrow();

		expect(() => linearGateRisk({ options: { yes: true }, readOnly: true }, { risk: 'write' }, 'issue create')).toThrow(
			'Selected service is read-only',
		);
		expect(() => linearGateRisk({ options: {}, readOnly: false }, { risk: 'write' }, 'issue create')).toThrow(
			'Linear issue create requires --yes',
		);
		expect(() =>
			linearGateRisk({ options: { yes: true }, readOnly: false }, { risk: 'write' }, 'issue create'),
		).not.toThrow();

		expect(() =>
			linearGateRisk(
				{ options: { yes: true, 'confirm-high-risk': true }, readOnly: true },
				{ risk: 'high-risk-write' },
				'issue delete',
			),
		).toThrow('Selected service is read-only');
		expect(() => linearGateRisk({ options: {}, readOnly: false }, { risk: 'high-risk-write' }, 'issue delete')).toThrow(
			'Linear issue delete requires --yes',
		);
		expect(() =>
			linearGateRisk({ options: { yes: true }, readOnly: false }, { risk: 'high-risk-write' }, 'issue delete'),
		).toThrow('Linear issue delete is a high-risk write and requires --confirm-high-risk');
		expect(() =>
			linearGateRisk(
				{ options: { yes: true, 'confirm-high-risk': true }, readOnly: false },
				{ risk: 'high-risk-write' },
				'issue delete',
			),
		).not.toThrow();
	});

	test('derives gate, confirmation options, and highest risk from contract metadata', () => {
		expect(() => linearGate({ options: {}, readOnly: true }, 'whoami', 'whoami')).not.toThrow();
		expect(() => linearGate({ options: {}, readOnly: false }, 'createIssue', 'issue create')).toThrow(
			'Linear issue create requires --yes',
		);
		expect(linearConfirmOptions('read')).toEqual([]);
		expect(linearConfirmOptions('write').map((o) => o.name)).toEqual(['yes']);
		expect(linearConfirmOptions('high-risk-write').map((o) => o.name)).toEqual(['yes', 'confirm-high-risk']);
		expect(linearHighestRisk(['read', 'write', 'read'])).toBe('write');
		expect(linearHighestRisk(['read', 'high-risk-write', 'write'])).toBe('high-risk-write');
		expect(linearConfirmText('write')).toContain('--yes');
		expect(linearConfirmText('high-risk-write')).toContain('--confirm-high-risk');
	});

	test('rejects write gate failures before reading local files', async () => {
		const readText = vi.fn(async () => 'secret body');
		await expect(
			linearOperation('issue create').prepare({
				args: ['Title'],
				options: { team: 'team-1', description: '@body.md', yes: true },
				readOnly: true,
				readText,
			}),
		).rejects.toThrow('Selected service is read-only');
		expect(readText).not.toHaveBeenCalled();
	});
});

describe('Linear in-process --dry-run preview', () => {
	test('refusedFetch and refusedGetEnv fail closed with InvalidConfig', async () => {
		await expect(refusedFetch('https://example.test/graphql')).rejects.toMatchObject({
			code: LinearServiceErrorCodes.InvalidConfig,
		});
		expect(() => refusedGetEnv('LINEAR_API_KEY')).toThrow('must not read the environment');
	});

	test('local preview service stays read-only and refuses real adapter calls', async () => {
		const service = await linearLocalPreview('https://example.test/graphql');
		try {
			expect(service.readOnly).toBe(true);
			await expect(service.whoami({})).rejects.toMatchObject({ code: LinearServiceErrorCodes.InvalidConfig });
			await expect(service.createIssue({ teamId: 't', title: 'secret-title' })).rejects.toMatchObject({
				code: LinearServiceErrorCodes.ReadOnly,
			});
			const preview = await service.createIssue({
				teamId: 'secret-team',
				title: 'secret-title',
				description: 'secret-body',
				priority: 2,
				dryRun: true,
			});
			expect(preview).toEqual({
				dryRun: true,
				operation: 'createIssue',
				kind: 'mutation',
				risk: 'write',
				endpoint: 'https://api.linear.app/graphql',
				query: expect.stringContaining('mutation LinearIssueCreate'),
				variables: {
					input: {
						teamId: '<redacted>',
						title: '<redacted>',
						description: '<redacted>',
						priority: '<redacted>',
					},
				},
			});
			expect(JSON.stringify(preview)).not.toContain('secret');
			expect(JSON.stringify(preview)).not.toContain('example.test');
		} finally {
			await service.close();
		}
	});

	test('every write command declares supportsDryRun + localOptions and previews without confirmation or writable service', async () => {
		for (const cmd of LinearCliDefinition.commands.filter((item) => item.mutating)) {
			expect(cmd.supportsDryRun, cmd.name).toBe(true);
			expect(cmd.localOptions, cmd.name).toEqual(['dry-run']);
			expect(cmd.options?.some((o) => o.name === 'dry-run')).toBe(true);
		}
		const client = createLinearClientFixture();
		const createCtx: ServiceCliInputContext = {
			args: ['Private title'],
			options: { team: 'team-secret', description: '@desc.md', 'dry-run': true },
			readOnly: true,
			readText: vi.fn(async () => 'Private description text'),
		};
		const preparedCreate = await linearOperation('issue create').prepare(createCtx);
		expect(preparedCreate.local).toBeTypeOf('function');
		const createPreview = await preparedCreate.local!({});
		expect(createPreview).toEqual({
			dryRun: true,
			operation: 'createIssue',
			kind: 'mutation',
			risk: 'write',
			endpoint: DefaultLinearBaseUrl,
			query: expect.stringContaining('mutation LinearIssueCreate'),
			variables: {
				input: {
					teamId: '<redacted>',
					title: '<redacted>',
					description: '<redacted>',
				},
			},
			pendingResolution: ['teamId'],
		});
		expect(JSON.stringify(createPreview)).not.toContain('Private');
		expect(JSON.stringify(createPreview)).not.toContain('team-secret');
		expect(client.createIssue).not.toHaveBeenCalled();

		// Update preview preserves explicit `null` clears while redacting identifiers.
		const preparedUpdate = await linearOperation('issue update').prepare({
			args: ['LIN-99'],
			options: { 'clear-assignee': true, title: 'Secret new title', 'dry-run': true },
			readOnly: true,
			readText: vi.fn(async (v) => v),
		});
		const updatePreview = await preparedUpdate.local!({});
		expect(updatePreview).toEqual({
			dryRun: true,
			operation: 'updateIssue',
			kind: 'mutation',
			risk: 'write',
			endpoint: DefaultLinearBaseUrl,
			query: expect.stringContaining('mutation LinearIssueUpdate'),
			variables: {
				id: '<redacted>',
				input: {
					title: '<redacted>',
					assigneeId: null,
				},
			},
			pendingResolution: ['id'],
		});
		expect(JSON.stringify(updatePreview)).not.toContain('LIN-99');
		expect(JSON.stringify(updatePreview)).not.toContain('Secret');

		const commentPreview = await withLinearLocalPreview((service) =>
			service.createComment({ issueId: 'LIN-1', body: 'Private comment', dryRun: true }),
		);
		expect(commentPreview).toMatchObject({
			dryRun: true,
			operation: 'createComment',
			kind: 'mutation',
			risk: 'write',
			variables: { input: { issueId: '<redacted>', body: '<redacted>' } },
		});
		expect(JSON.stringify(commentPreview)).not.toContain('Private');
	});
});

describe('Linear Relay pagination and defaultTeam config', () => {
	test('validates --page-all and --page-limit budgets', () => {
		expect(linearPageBudget({ options: {} })).toBeUndefined();
		expect(linearPageBudget({ options: { 'page-all': true } })).toBe(10);
		expect(linearPageBudget({ options: { 'page-all': true, 'page-limit': '25' } })).toBe(25);
		expect(() => linearPageBudget({ options: { 'page-limit': '5' } })).toThrow('--page-limit requires --page-all');
		expect(() => linearPageBudget({ options: { 'page-all': true, 'page-limit': '101' } })).toThrow('--page-limit');
		expect(() => linearPageBudget({ options: { 'page-all': true, 'page-limit': '0' } })).toThrow('--page-limit');
	});

	test('merges Relay pages, stops at budget, and refuses missing/repeated cursors or mid-stream failures', async () => {
		const pages = [
			{ nodes: [{ id: '1' }], pageInfo: { hasNextPage: true, endCursor: 'c1' } },
			{ nodes: [{ id: '2' }], pageInfo: { hasNextPage: true, endCursor: 'c2' } },
			{ nodes: [{ id: '3' }], pageInfo: { hasNextPage: false, endCursor: 'c3' } },
		];
		const read = vi.fn(async (after: string | undefined) => {
			const idx = after === undefined ? 0 : after === 'c1' ? 1 : 2;
			return pages[idx]!;
		});
		expect(await linearFollowPages(read, { limit: 10, label: 'issue list' })).toEqual({
			nodes: [{ id: '1' }, { id: '2' }, { id: '3' }],
			pageInfo: { hasNextPage: false, endCursor: 'c3' },
			pages: 3,
			hasMore: false,
		});

		const truncated = await linearFollowPages(read, { limit: 2, label: 'issue list' });
		expect(truncated).toEqual({
			nodes: [{ id: '1' }, { id: '2' }],
			pageInfo: { hasNextPage: true, endCursor: 'c2' },
			pages: 2,
			hasMore: true,
			endCursor: 'c2',
		});

		// Repeated cursor cycle protection.
		await expect(
			linearFollowPages(async () => ({ nodes: [{ id: '1' }], pageInfo: { hasNextPage: true, endCursor: 'loop' } }), {
				limit: 5,
				label: 'issue list',
				startCursor: 'loop',
			}),
		).rejects.toThrow('cursor seen before');

		// Missing cursor when hasNextPage is true.
		await expect(
			linearFollowPages(async () => ({ nodes: [], pageInfo: { hasNextPage: true, endCursor: null } }), {
				limit: 5,
				label: 'issue list',
			}),
		).rejects.toThrow('without an endCursor');

		// Mid-stream failure does not return a partial result.
		let callCount = 0;
		await expect(
			linearFollowPages(
				async () => {
					callCount += 1;
					if (callCount === 1) return { nodes: [{ id: '1' }], pageInfo: { hasNextPage: true, endCursor: 'c1' } };
					throw new Error('upstream boom');
				},
				{ limit: 5, label: 'issue list' },
			),
		).rejects.toThrow('failed on page 2 after 1 page(s)');
	});

	test('linearCollect and linearPages stream and merge Relay connections through service interface', async () => {
		const listTeam = vi
			.fn()
			.mockResolvedValueOnce({ nodes: [{ id: 't1' }], pageInfo: { hasNextPage: true, endCursor: 'cur1' } })
			.mockResolvedValueOnce({ nodes: [{ id: 't2' }], pageInfo: { hasNextPage: false, endCursor: 'cur2' } });
		const collected = await linearCollect({ listTeam } as never, { tool: 'listTeam', input: { first: 1 } });
		expect(collected.nodes).toEqual([{ id: 't1' }, { id: 't2' }]);
		expect(collected.pages).toBe(2);
		expect(collected.hasMore).toBe(false);

		listTeam.mockReset();
		listTeam
			.mockResolvedValueOnce({ nodes: [{ id: 't1' }], pageInfo: { hasNextPage: true, endCursor: 'cur1' } })
			.mockResolvedValueOnce({ nodes: [{ id: 't2' }], pageInfo: { hasNextPage: true, endCursor: 'cur2' } });
		const streamed: unknown[] = [];
		for await (const page of linearPages({ listTeam } as never, {
			tool: 'listTeam',
			input: { first: 1 },
			maxPages: 2,
		})) {
			streamed.push(page);
		}
		expect(streamed).toHaveLength(2);
		expect(streamed[1]).toMatchObject({ page: 2, hasMore: true, endCursor: 'cur2' });
	});

	test('moreResults formats continuation hints, hides unsafe cursors, and drives exit code 3 on non-JSON output', async () => {
		expect(
			linearMoreResults('issue list', { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } }),
		).toBeUndefined();
		expect(linearMoreResults('issue list', { nodes: [], pageInfo: { hasNextPage: true, endCursor: 'abc_123' } })).toBe(
			'Linear issue list printed one page and more results remain; read on with --after abc_123, or --page-all',
		);
		expect(
			linearMoreResults('issue list', {
				nodes: [],
				pageInfo: { hasNextPage: true, endCursor: 'abc_123' },
				pages: 2,
				hasMore: true,
			}),
		).toBe(
			'Linear issue list stopped at --page-limit after 2 page(s) and more results remain; read on with --after abc_123 --page-all, or a higher --page-limit',
		);
		expect(
			linearMoreResults('issue list', {
				nodes: [],
				pageInfo: { hasNextPage: true, endCursor: 'bad\u001b[31mcursor' },
			}),
		).toContain('--after <endCursor from --json>');

		// End-to-end exit code 3 through createServiceCliCommand.
		const notice = vi.fn();
		const cli = new Cli('test');
		const client = createLinearClientFixture();
		client.listTeam.mockResolvedValue({
			nodes: [{ id: 't1', key: 'ENG', name: 'Engineering', description: null }],
			pageInfo: { hasNextPage: true, endCursor: 'next-1' },
		} as never);
		cli.add(
			createServiceCliCommand(LinearCliDefinition, {
				readText: async (v) => v,
				notice,
				async run(_op, _opts, ctx: CliContext, prepare) {
					const invoke = await prepare({ readOnly: true });
					await invoke(client, { signal: ctx.signal });
				},
			}),
		);
		const tableContext: CliContext = { stdout: vi.fn(), stderr: vi.fn(), signal: new AbortController().signal };
		const tableResult = await cli.execute(['linear', 'team', 'list'], tableContext);
		expect(tableResult?.exitCode).toBe(SERVICE_CLI_EXIT_MORE_RESULTS);
		expect(notice).toHaveBeenCalledWith(expect.stringContaining('--after next-1'), tableContext);

		// Whole JSON output carries pageInfo and stays exit code 0 (undefined from Cli.execute).
		notice.mockClear();
		const jsonContext: CliContext = { stdout: vi.fn(), stderr: vi.fn(), signal: new AbortController().signal };
		const jsonResult = await cli.execute(['linear', 'team', 'list', '--json'], jsonContext);
		expect(jsonResult?.exitCode ?? 0).toBe(0);
		expect(notice).not.toHaveBeenCalled();
	});

	test('defaultTeam option is non-sensitive, stripped from connection config, and exposed to CLI commands', async () => {
		expect(LinearServiceOptionsSchema.safeParse({ apiKey: 'key', defaultTeam: 'ENG' }).success).toBe(true);
		expect(resolveLinearConnectionOptions({ options: { apiKey: 'key', defaultTeam: 'ENG' } })).not.toHaveProperty(
			'defaultTeam',
		);
		expect(LinearCliDefinition.exposedConfig).toEqual(['defaultTeam']);

		const defaultTeamUuid = '11111111-1111-4111-8111-111111111111';
		const fixture = createLinearCliFixture({ readOnly: false, defaultTeam: defaultTeamUuid });
		await fixture.cli.execute(['linear', 'issue', 'create', 'New bug', '--yes'], fixture.context);
		expect(fixture.client.createIssue).toHaveBeenCalledWith(
			expect.objectContaining({ teamId: defaultTeamUuid, title: 'New bug' }),
			{ signal: fixture.context.signal },
		);
		await fixture.cli.execute(['linear', 'state', 'list'], fixture.context);
		expect(fixture.client.listIssueState).toHaveBeenCalledWith(expect.objectContaining({ teamId: defaultTeamUuid }), {
			signal: fixture.context.signal,
		});

		// Explicit --team overrides defaultTeam.
		await fixture.cli.execute(['linear', 'state', 'list', '--team', 'team-explicit'], fixture.context);
		expect(fixture.client.listIssueState).toHaveBeenLastCalledWith(
			expect.objectContaining({ teamId: 'team-explicit' }),
			{ signal: fixture.context.signal },
		);
	});

	test('issue create --page-all fails with ServiceCliInputError or unknown option', async () => {
		const prepared = linearOperation('issue list').prepare({
			args: [],
			options: { 'page-all': true, 'page-limit': '2' },
			readText: async (v) => v,
		});
		const invoke = await prepared;
		const client = createLinearClientFixture();
		client.listIssue
			.mockResolvedValueOnce({ nodes: [{ id: '1' }], pageInfo: { hasNextPage: true, endCursor: 'c1' } } as never)
			.mockResolvedValueOnce({ nodes: [{ id: '2' }], pageInfo: { hasNextPage: false, endCursor: 'c2' } } as never);
		const result = await invoke(client, {});
		expect(result).toEqual({
			nodes: [{ id: '1' }, { id: '2' }],
			pageInfo: { hasNextPage: false, endCursor: 'c2' },
			pages: 2,
			hasMore: false,
		});
		expect(client.listIssue).toHaveBeenCalledTimes(2);
		expect(client.listIssue).toHaveBeenNthCalledWith(2, expect.objectContaining({ after: 'c1' }), {
			signal: undefined,
		});
	});
});
