import { createLinearHttpAdapter, DefaultLinearBaseUrl, LinearServiceErrorCodes } from '@wener/client/linear';
import { describe, expect, test, vi } from 'vitest';
import { attachment, comment, connection, deleteResult, issue, issueArchiveResult, relation } from '../linear.fixture';
import { linearOperation } from './helper.fixture';
import { linearCliOutputKind, linearCliTable } from './output';

const ALL_NEW_WRITE_COMMANDS = [
	{
		cmd: 'issue archive',
		operation: 'archiveIssue',
		risk: 'high-risk-write' as const,
		args: ['secret-issue-id'],
		options: { trash: true },
		graphqlName: 'LinearIssueArchive',
	},
	{
		cmd: 'issue unarchive',
		operation: 'unarchiveIssue',
		risk: 'high-risk-write' as const,
		args: ['secret-issue-id'],
		options: {},
		graphqlName: 'LinearIssueUnarchive',
	},
	{
		cmd: 'issue delete',
		operation: 'deleteIssue',
		risk: 'high-risk-write' as const,
		args: ['secret-issue-id'],
		options: { 'permanently-delete': true },
		graphqlName: 'LinearIssueDelete',
	},
	{
		cmd: 'issue add-label',
		operation: 'addIssueLabel',
		risk: 'write' as const,
		args: ['secret-issue-id', 'secret-label-id'],
		options: {},
		graphqlName: 'LinearIssueAddLabel',
	},
	{
		cmd: 'issue remove-label',
		operation: 'removeIssueLabel',
		risk: 'write' as const,
		args: ['secret-issue-id', 'secret-label-id'],
		options: {},
		graphqlName: 'LinearIssueRemoveLabel',
	},
	{
		cmd: 'comment update',
		operation: 'updateComment',
		risk: 'write' as const,
		args: ['secret-comment-id', '@secret-body.md'],
		options: {},
		graphqlName: 'LinearCommentUpdate',
	},
	{
		cmd: 'comment resolve',
		operation: 'resolveComment',
		risk: 'write' as const,
		args: ['secret-comment-id'],
		options: { 'resolving-comment-id': 'secret-reply-id' },
		graphqlName: 'LinearCommentResolve',
	},
	{
		cmd: 'comment unresolve',
		operation: 'unresolveComment',
		risk: 'write' as const,
		args: ['secret-comment-id'],
		options: {},
		graphqlName: 'LinearCommentUnresolve',
	},
	{
		cmd: 'comment delete',
		operation: 'deleteComment',
		risk: 'high-risk-write' as const,
		args: ['secret-comment-id'],
		options: {},
		graphqlName: 'LinearCommentDelete',
	},
	{
		cmd: 'issue link',
		operation: 'createAttachment',
		risk: 'write' as const,
		args: ['secret-issue-id', 'https://github.com/org/secret-repo/pull/42'],
		options: { title: 'Secret PR', subtitle: 'Secret subtitle' },
		graphqlName: 'LinearAttachmentCreate',
	},
	{
		cmd: 'attachment update',
		operation: 'updateAttachment',
		risk: 'write' as const,
		args: ['secret-att-id'],
		options: { title: 'Secret Updated Title', subtitle: 'Secret Updated Subtitle' },
		graphqlName: 'LinearAttachmentUpdate',
	},
	{
		cmd: 'attachment delete',
		operation: 'deleteAttachment',
		risk: 'high-risk-write' as const,
		args: ['secret-att-id'],
		options: {},
		graphqlName: 'LinearAttachmentDelete',
	},
	{
		cmd: 'issue relation add',
		operation: 'createIssueRelation',
		risk: 'write' as const,
		args: ['secret-issue-a', 'blocks', 'secret-issue-b'],
		options: {},
		graphqlName: 'LinearIssueRelationCreate',
	},
	{
		cmd: 'issue relation delete',
		operation: 'deleteIssueRelation',
		risk: 'high-risk-write' as const,
		args: ['secret-rel-id'],
		options: {},
		graphqlName: 'LinearIssueRelationDelete',
	},
] as const;

describe('P0-d write operations: 3-tier gate, --dry-run, HTTP adapter, no-retry, and output tables', () => {
	test.each(ALL_NEW_WRITE_COMMANDS)(
		'$cmd enforces 3-tier risk gate (readOnly / --yes / --confirm-high-risk) before reading @file',
		async ({ cmd, risk, args, options }) => {
			const op = linearOperation(cmd);
			const readText = vi.fn(async () => 'Secret file text');

			// 1) readOnly: true is always rejected even with --yes and --confirm-high-risk.
			await expect(
				op.prepare({
					args: [...args],
					options: { ...options, yes: true, 'confirm-high-risk': true },
					readOnly: true,
					readText,
				}),
			).rejects.toThrow('Selected service is read-only');

			// 2) Missing --yes is rejected on writable service.
			await expect(
				op.prepare({
					args: [...args],
					options: { ...options },
					readOnly: false,
					readText,
				}),
			).rejects.toThrow('requires --yes');

			// 3) High-risk writes require --confirm-high-risk in addition to --yes.
			if (risk === 'high-risk-write') {
				await expect(
					op.prepare({
						args: [...args],
						options: { ...options, yes: true },
						readOnly: false,
						readText,
					}),
				).rejects.toThrow('requires --confirm-high-risk');
			}

			// None of the rejected gate paths may touch @file input.
			expect(readText).not.toHaveBeenCalled();

			// Passing required flags succeeds.
			const confirmOpts = risk === 'high-risk-write' ? { yes: true, 'confirm-high-risk': true } : { yes: true };
			const invoke = await op.prepare({
				args: [...args],
				options: { ...options, ...confirmOpts },
				readOnly: false,
				readText,
			});
			expect(invoke).toBeTypeOf('function');
		},
	);

	test.each(ALL_NEW_WRITE_COMMANDS)(
		'$cmd supports zero-network redacted --dry-run preview on read-only service without confirmation',
		async ({ cmd, operation, risk, args, options, graphqlName }) => {
			const op = linearOperation(cmd);
			expect(op.supportsDryRun).toBe(true);
			expect(op.localOptions).toEqual(['dry-run']);

			const prepared = await op.prepare({
				args: [...args],
				options: { ...options, 'dry-run': true },
				readOnly: true,
				readText: vi.fn(async () => 'Top-secret comment body'),
			});
			expect(prepared.local).toBeTypeOf('function');
			const preview = await prepared.local!({});
			expect(preview).toMatchObject({
				dryRun: true,
				operation,
				kind: 'mutation',
				risk,
				endpoint: DefaultLinearBaseUrl,
				query: expect.stringContaining(`mutation ${graphqlName}`),
			});
			const serialized = JSON.stringify(preview);
			expect(serialized).not.toContain('secret');
			expect(serialized).not.toContain('Secret');
			expect(serialized).not.toContain('Top-secret');
		},
	);

	test('issue link rejects non-http URLs and defaults title to URL when omitted', async () => {
		await expect(
			linearOperation('issue link').prepare({
				args: ['LIN-1', 'javascript:alert(1)'],
				options: { yes: true },
				readOnly: false,
				readText: vi.fn(async (v) => v),
			}),
		).rejects.toThrow('Invalid url');

		const seen: Array<{ variables: Record<string, unknown> }> = [];
		const fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
			seen.push(JSON.parse(String(init?.body)));
			return new Response(JSON.stringify({ data: { attachmentCreate: { success: true, attachment } } }), {
				status: 200,
				headers: { 'content-type': 'application/json' },
			});
		});
		const adapter = createLinearHttpAdapter(connection({ apiKey: 'example-key', readOnly: false }), { fetch });
		try {
			await adapter.createAttachment({ issueId: 'LIN-1', url: 'https://github.com/org/repo/pull/42' });
			expect(seen[0]?.variables).toEqual({
				input: {
					issueId: 'LIN-1',
					url: 'https://github.com/org/repo/pull/42',
					title: 'https://github.com/org/repo/pull/42',
				},
			});
		} finally {
			await adapter.close();
		}
	});

	test('all 14 new mutations execute over HTTP adapter and NEVER auto-retry on 503 or 429', async () => {
		const calls: Array<{
			name: string;
			run: (adapter: ReturnType<typeof createLinearHttpAdapter>) => Promise<unknown>;
			responseData: Record<string, unknown>;
		}> = [
			{
				name: 'archiveIssue',
				run: (a) => a.archiveIssue({ id: 'LIN-1', trash: true }),
				responseData: { issueArchive: issueArchiveResult() },
			},
			{
				name: 'unarchiveIssue',
				run: (a) => a.unarchiveIssue({ id: 'LIN-1' }),
				responseData: { issueUnarchive: issueArchiveResult() },
			},
			{
				name: 'deleteIssue',
				run: (a) => a.deleteIssue({ id: 'LIN-1', permanentlyDelete: false }),
				responseData: { issueDelete: issueArchiveResult() },
			},
			{
				name: 'addIssueLabel',
				run: (a) => a.addIssueLabel({ id: 'LIN-1', labelId: 'lbl-1' }),
				responseData: { issueAddLabel: { success: true, issue: issue() } },
			},
			{
				name: 'removeIssueLabel',
				run: (a) => a.removeIssueLabel({ id: 'LIN-1', labelId: 'lbl-1' }),
				responseData: { issueRemoveLabel: { success: true, issue: issue() } },
			},
			{
				name: 'updateComment',
				run: (a) => a.updateComment({ id: 'c-1', body: 'Updated' }),
				responseData: { commentUpdate: { success: true, comment } },
			},
			{
				name: 'resolveComment',
				run: (a) => a.resolveComment({ id: 'c-1', resolvingCommentId: 'c-2' }),
				responseData: { commentResolve: { success: true, comment } },
			},
			{
				name: 'unresolveComment',
				run: (a) => a.unresolveComment({ id: 'c-1' }),
				responseData: { commentUnresolve: { success: true, comment } },
			},
			{
				name: 'deleteComment',
				run: (a) => a.deleteComment({ id: 'c-1' }),
				responseData: { commentDelete: deleteResult },
			},
			{
				name: 'createAttachment',
				run: (a) =>
					a.createAttachment({
						issueId: 'LIN-1',
						url: 'https://github.com/org/repo/pull/42',
						title: 'PR #42',
						subtitle: 'Fixes bug',
					}),
				responseData: { attachmentCreate: { success: true, attachment } },
			},
			{
				name: 'updateAttachment',
				run: (a) => a.updateAttachment({ id: 'att-1', title: 'PR #42', subtitle: 'Merged' }),
				responseData: { attachmentUpdate: { success: true, attachment } },
			},
			{
				name: 'deleteAttachment',
				run: (a) => a.deleteAttachment({ id: 'att-1' }),
				responseData: { attachmentDelete: deleteResult },
			},
			{
				name: 'createIssueRelation',
				run: (a) => a.createIssueRelation({ issueId: 'LIN-1', type: 'blocks', relatedIssueId: 'LIN-2' }),
				responseData: { issueRelationCreate: { success: true, issueRelation: relation } },
			},
			{
				name: 'deleteIssueRelation',
				run: (a) => a.deleteIssueRelation({ id: 'rel-1' }),
				responseData: { issueRelationDelete: deleteResult },
			},
		];

		// Happy path for all 14 mutations.
		for (const item of calls) {
			const fetch = vi.fn(
				async () =>
					new Response(JSON.stringify({ data: item.responseData }), {
						status: 200,
						headers: { 'content-type': 'application/json' },
					}),
			);
			const adapter = createLinearHttpAdapter(connection({ apiKey: 'example-key', readOnly: false }), { fetch });
			try {
				await expect(item.run(adapter), item.name).resolves.toBeTruthy();
				expect(fetch).toHaveBeenCalledTimes(1);
			} finally {
				await adapter.close();
			}
		}

		// Never auto-retry on 503 or 429 even with maxRetries: 5.
		for (const status of [503, 429] as const) {
			for (const item of calls) {
				const fetch = vi.fn(
					async () =>
						new Response(JSON.stringify({ error: 'transient failure' }), {
							status,
							headers: { 'content-type': 'application/json', 'retry-after': '0' },
						}),
				);
				const adapter = createLinearHttpAdapter(connection({ apiKey: 'example-key', readOnly: false, maxRetries: 5 }), {
					fetch,
				});
				try {
					await expect(item.run(adapter), `${item.name} HTTP ${status}`).rejects.toMatchObject({
						code: status === 429 ? LinearServiceErrorCodes.RateLimited : LinearServiceErrorCodes.OperationFailed,
					});
					expect(fetch, `${item.name} HTTP ${status}`).toHaveBeenCalledTimes(1);
				} finally {
					await adapter.close();
				}
			}
		}
	});

	test('output table projections format archiveResult, deleteResult, attachment, and relation cleanly', () => {
		expect(linearCliOutputKind('issue archive')).toBe('archiveResult');
		expect(linearCliOutputKind('issue unarchive')).toBe('archiveResult');
		expect(linearCliOutputKind('issue delete')).toBe('archiveResult');
		expect(linearCliOutputKind('comment delete')).toBe('deleteResult');
		expect(linearCliOutputKind('issue link')).toBe('attachment');
		expect(linearCliOutputKind('attachment update')).toBe('attachment');
		expect(linearCliOutputKind('attachment delete')).toBe('deleteResult');
		expect(linearCliOutputKind('issue relation add')).toBe('relation');
		expect(linearCliOutputKind('issue relation delete')).toBe('deleteResult');

		expect(linearCliTable('archiveResult')(issueArchiveResult()).rows[0]).toEqual([
			true,
			'DEMO-1',
			'Issue',
			'issue-id',
		]);
		expect(linearCliTable('deleteResult')(deleteResult).rows[0]).toEqual([true, 'deleted-id']);
		expect(linearCliTable('attachment')(attachment).rows[0]).toEqual([
			'PR #42',
			'Fixes regression',
			'https://github.com/org/repo/pull/42',
			'github',
			'attachment-id',
		]);
		expect(linearCliTable('relation')(relation).rows[0]).toEqual(['blocks', 'DEMO-1', 'DEMO-2', 'relation-id']);
	});
});
