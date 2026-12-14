import { createLinearHttpAdapter, LinearServiceErrorCodes } from '@wener/client/linear';
import { describe, expect, test, vi } from 'vitest';
import { createLinearCliFixture, linearOperation } from './cli/helper.fixture';
import { linearCliOutputKind, linearCliTable } from './cli/output';
import { connection, pageInfo, viewer } from './linear.fixture';
import { createLinearService } from './server';

const sampleDocument = {
	id: 'doc-1',
	title: 'Architecture Spec',
	slugId: 'arch-spec',
	content: '# Architecture\nDetails',
	icon: 'file',
	color: '#123456',
	url: 'https://linear.app/acme/document/arch-spec',
	trashed: false,
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-02T00:00:00.000Z',
	archivedAt: null,
	creator: viewer,
	updatedBy: viewer,
	project: { id: 'proj-1', name: 'Platform' },
	initiative: { id: 'init-1', name: 'Q1 Roadmap' },
	issue: { id: 'issue-1', identifier: 'ENG-1', title: 'Track spec' },
	extraUpstreamField: 'preserved',
};

const sampleInitiative = {
	id: 'init-1',
	name: 'Q1 Roadmap',
	description: 'Core platform goals',
	content: '# Q1',
	slugId: 'q1-roadmap',
	status: 'Active',
	health: 'onTrack',
	color: '#00AA88',
	icon: 'target',
	targetDate: '2026-03-31',
	url: 'https://linear.app/acme/initiative/q1-roadmap',
	trashed: false,
	startedAt: '2026-01-01T00:00:00.000Z',
	completedAt: null,
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-02T00:00:00.000Z',
	archivedAt: null,
	owner: viewer,
	creator: viewer,
	upstreamExtra: 42,
};

const sampleInitiativeProject = {
	id: 'i2p-1',
	sortOrder: '0',
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-02T00:00:00.000Z',
	initiative: { id: 'init-1', name: 'Q1 Roadmap' },
	project: { id: 'proj-1', name: 'Platform' },
};

const sampleInitiativeUpdate = {
	id: 'iupd-1',
	body: 'Milestone 1 shipped',
	health: 'onTrack',
	slugId: 'upd-1',
	url: 'https://linear.app/acme/initiative-update/upd-1',
	isDiffHidden: false,
	isStale: false,
	createdAt: '2026-01-02T00:00:00.000Z',
	updatedAt: '2026-01-02T00:00:00.000Z',
	editedAt: null,
	archivedAt: null,
	user: viewer,
	initiative: { id: 'init-1', name: 'Q1 Roadmap' },
};

function graphqlResponse(data: Record<string, unknown>, status = 200) {
	return new Response(JSON.stringify({ data }), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

describe('Linear P1-c Documents & Initiatives', () => {
	test('HTTP adapter executes document & initiative GraphQL operations, preserves loose fields, and never retries mutations', async () => {
		const recorded: Array<{ query: string; variables: Record<string, unknown> }> = [];
		let failNextMutation = false;
		const fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
			const body = JSON.parse(String(init?.body ?? '{}')) as {
				query: string;
				variables: Record<string, unknown>;
			};
			recorded.push(body);
			if (failNextMutation) {
				failNextMutation = false;
				return new Response('server error', { status: 500 });
			}
			if (body.query.includes('query LinearDocuments')) {
				return graphqlResponse({ documents: { nodes: [sampleDocument], pageInfo } });
			}
			if (body.query.includes('query LinearSearchDocuments')) {
				return graphqlResponse({ searchDocuments: { nodes: [sampleDocument], pageInfo, totalCount: 1 } });
			}
			if (body.query.includes('query LinearDocument(')) {
				return graphqlResponse({ document: sampleDocument });
			}
			if (body.query.includes('mutation LinearDocumentCreate')) {
				return graphqlResponse({ documentCreate: { success: true, document: sampleDocument } });
			}
			if (body.query.includes('mutation LinearDocumentUpdate')) {
				return graphqlResponse({
					documentUpdate: { success: true, document: { ...sampleDocument, title: 'Updated' } },
				});
			}
			if (body.query.includes('mutation LinearDocumentDelete')) {
				return graphqlResponse({ documentDelete: { success: true, entity: sampleDocument } });
			}
			if (body.query.includes('query LinearInitiatives')) {
				return graphqlResponse({ initiatives: { nodes: [sampleInitiative], pageInfo } });
			}
			if (body.query.includes('query LinearInitiative(')) {
				return graphqlResponse({ initiative: sampleInitiative });
			}
			if (body.query.includes('mutation LinearInitiativeCreate')) {
				return graphqlResponse({ initiativeCreate: { success: true, initiative: sampleInitiative } });
			}
			if (body.query.includes('mutation LinearInitiativeUpdate(')) {
				return graphqlResponse({
					initiativeUpdate: { success: true, initiative: { ...sampleInitiative, name: 'Q2 Roadmap' } },
				});
			}
			if (body.query.includes('mutation LinearInitiativeArchive')) {
				return graphqlResponse({ initiativeArchive: { success: true, entity: sampleInitiative } });
			}
			if (body.query.includes('mutation LinearInitiativeUnarchive')) {
				return graphqlResponse({ initiativeUnarchive: { success: true, entity: sampleInitiative } });
			}
			if (body.query.includes('mutation LinearInitiativeDelete')) {
				return graphqlResponse({ initiativeDelete: { success: true, entityId: 'init-1' } });
			}
			if (body.query.includes('mutation LinearInitiativeToProjectCreate')) {
				return graphqlResponse({
					initiativeToProjectCreate: { success: true, initiativeToProject: sampleInitiativeProject },
				});
			}
			if (body.query.includes('mutation LinearInitiativeToProjectDelete')) {
				return graphqlResponse({ initiativeToProjectDelete: { success: true, entityId: 'i2p-1' } });
			}
			if (body.query.includes('query LinearInitiativeUpdates')) {
				return graphqlResponse({
					initiative: { initiativeUpdates: { nodes: [sampleInitiativeUpdate], pageInfo } },
				});
			}
			if (body.query.includes('mutation LinearInitiativeUpdateCreate')) {
				return graphqlResponse({
					initiativeUpdateCreate: { success: true, initiativeUpdate: sampleInitiativeUpdate },
				});
			}
			throw new Error(`Unexpected query: ${body.query}`);
		});

		const adapter = createLinearHttpAdapter(connection({ apiKey: 'example-key', readOnly: false, maxRetries: 2 }), {
			fetch,
			sleep: async () => undefined,
		});

		const docs = await adapter.listDocuments({
			projectId: 'proj-1',
			query: 'Arch',
			filter: { slugId: { eq: 'arch-spec' } },
		});
		expect(docs.nodes[0]?.extraUpstreamField).toBe('preserved');
		expect(recorded.at(-1)?.variables).toMatchObject({
			first: 50,
			includeArchived: false,
			filter: {
				and: [
					{ project: { id: { eq: 'proj-1' } }, title: { containsIgnoreCase: 'Arch' } },
					{ slugId: { eq: 'arch-spec' } },
				],
			},
		});

		const searched = await adapter.searchDocuments({ term: 'architecture', teamId: 'team-1', includeComments: true });
		expect(searched.nodes).toHaveLength(1);
		expect(searched.totalCount).toBe(1);
		expect(recorded.at(-1)?.variables).toMatchObject({
			term: 'architecture',
			teamId: 'team-1',
			includeComments: true,
		});

		expect((await adapter.getDocument({ id: 'doc-1' })).title).toBe('Architecture Spec');
		expect((await adapter.createDocument({ title: 'Architecture Spec', content: '# Hi' })).id).toBe('doc-1');
		expect((await adapter.updateDocument({ id: 'doc-1', title: 'Updated' })).title).toBe('Updated');
		expect(await adapter.deleteDocument({ id: 'doc-1' })).toMatchObject({
			success: true,
			entity: { id: 'doc-1' },
		});

		const inits = await adapter.listInitiatives({ status: 'Active', ownerId: 'user-id', query: 'Q1' });
		expect(inits.nodes[0]?.upstreamExtra).toBe(42);
		expect(recorded.at(-1)?.variables.filter).toEqual({
			status: { eqIgnoreCase: 'Active' },
			owner: { id: { eq: 'user-id' } },
			name: { containsIgnoreCase: 'Q1' },
		});
		expect((await adapter.getInitiative({ id: 'init-1' })).name).toBe('Q1 Roadmap');
		expect((await adapter.createInitiative({ name: 'Q1 Roadmap', status: 'Active' })).id).toBe('init-1');
		expect((await adapter.updateInitiative({ id: 'init-1', name: 'Q2 Roadmap' })).name).toBe('Q2 Roadmap');
		expect(await adapter.archiveInitiative({ id: 'init-1' })).toMatchObject({ success: true });
		expect(await adapter.unarchiveInitiative({ id: 'init-1' })).toMatchObject({ success: true });
		expect(await adapter.deleteInitiative({ id: 'init-1' })).toEqual({ success: true, entityId: 'init-1' });
		expect(await adapter.addInitiativeProject({ initiativeId: 'init-1', projectId: 'proj-1' })).toMatchObject({
			id: 'i2p-1',
		});
		expect(await adapter.removeInitiativeProject({ id: 'i2p-1' })).toEqual({ success: true, entityId: 'i2p-1' });
		expect((await adapter.listInitiativeUpdates({ initiativeId: 'init-1' })).nodes[0]?.id).toBe('iupd-1');
		expect(
			(await adapter.createInitiativeUpdate({ initiativeId: 'init-1', body: 'On track', health: 'onTrack' })).id,
		).toBe('iupd-1');

		// Verify mutations never retry on 5xx even with maxRetries > 0
		const callsBefore = fetch.mock.calls.length;
		failNextMutation = true;
		await expect(adapter.createDocument({ title: 'No retry' })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.OperationFailed,
		});
		expect(fetch.mock.calls.length).toBe(callsBefore + 1);

		failNextMutation = true;
		await expect(adapter.deleteInitiative({ id: 'init-1' })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.OperationFailed,
		});
		expect(fetch.mock.calls.length).toBe(callsBefore + 2);

		await adapter.close();
	});

	test('LinearService blocks writes on readOnly service while allowing dryRun previews without HTTP', async () => {
		const fetch = vi.fn(async () => {
			throw new Error('HTTP must not be touched during readOnly rejection or dryRun');
		});
		const service = await createLinearService(connection({ apiKey: 'example-key', readOnly: true }), { fetch });

		await expect(service.createDocument({ title: 'Blocked' })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ReadOnly,
		});
		await expect(service.deleteDocument({ id: 'doc-1' })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ReadOnly,
		});
		await expect(service.archiveInitiative({ id: 'init-1' })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ReadOnly,
		});
		await expect(service.removeInitiativeProject({ id: 'i2p-1' })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ReadOnly,
		});

		const preview = await service.createDocument({
			dryRun: true,
			title: 'Secret Title',
			content: 'Top secret body content',
		});
		expect(preview).toMatchObject({
			dryRun: true,
			operation: 'createDocument',
			kind: 'mutation',
			risk: 'write',
			variables: { input: { title: '<redacted>', content: '<redacted>' } },
		});
		expect(JSON.stringify(preview)).not.toContain('Secret Title');
		expect(JSON.stringify(preview)).not.toContain('Top secret body content');

		const hrPreview = await service.deleteInitiative({ dryRun: true, id: 'init-secret' });
		expect(hrPreview).toMatchObject({
			dryRun: true,
			operation: 'deleteInitiative',
			kind: 'mutation',
			risk: 'high-risk-write',
			variables: { id: '<redacted>' },
		});
		expect(fetch).not.toHaveBeenCalled();
		await service.close();
	});

	test('CLI enforces write/high-risk gates before reading @file and supports redacted local --dry-run', async () => {
		// 1) Gate blocks writes before reading @file
		const gated = createLinearCliFixture({ readOnly: false, files: { 'doc.md': 'Secret markdown' } });
		await expect(
			gated.cli.execute(['linear', 'document', 'create', 'Design', '--content', '@doc.md'], gated.context),
		).rejects.toThrow('--yes');
		expect(gated.readText).not.toHaveBeenCalled();
		expect(gated.createClient).not.toHaveBeenCalled();

		// 2) Gate blocks high-risk writes unless --confirm-high-risk is provided
		const highRiskCommands = [
			['linear', 'document', 'delete', 'doc-1', '--yes'],
			['linear', 'initiative', 'archive', 'init-1', '--yes'],
			['linear', 'initiative', 'unarchive', 'init-1', '--yes'],
			['linear', 'initiative', 'delete', 'init-1', '--yes'],
			['linear', 'initiative', 'remove-project', 'i2p-1', '--yes'],
		];
		for (const argv of highRiskCommands) {
			const hr = createLinearCliFixture({ readOnly: false });
			await expect(hr.cli.execute(argv, hr.context)).rejects.toThrow('--confirm-high-risk');
			expect(hr.createClient).not.toHaveBeenCalled();
		}

		// 3) Read-only service blocks mutations even with --yes --confirm-high-risk
		const ro = createLinearCliFixture({ readOnly: true, files: { 'doc.md': 'Secret' } });
		await expect(
			ro.cli.execute(['linear', 'document', 'update', 'doc-1', '--content', '@doc.md', '--yes'], ro.context),
		).rejects.toThrow('read-only');
		expect(ro.readText).not.toHaveBeenCalled();

		// 4) Local --dry-run succeeds on readOnly service without --yes/--confirm-high-risk and redacts content
		const dry = createLinearCliFixture({ readOnly: true, files: { 'doc.md': 'Confidential body text' } });
		await dry.cli.execute(
			['linear', 'document', 'create', 'Confidential Title', '--content', '@doc.md', '--dry-run'],
			dry.context,
		);
		expect(dry.createClient).not.toHaveBeenCalled();
		const dryResult = dry.emit.mock.calls[0]?.[0];
		expect(dryResult).toMatchObject({
			dryRun: true,
			operation: 'createDocument',
			kind: 'mutation',
			risk: 'write',
			variables: { input: { title: '<redacted>', content: '<redacted>' } },
		});
		expect(JSON.stringify(dryResult)).not.toContain('Confidential');

		await dry.cli.execute(['linear', 'initiative', 'delete', 'init-99', '--dry-run'], dry.context);
		expect(dry.emit.mock.calls[1]?.[0]).toMatchObject({
			dryRun: true,
			operation: 'deleteInitiative',
			risk: 'high-risk-write',
			variables: { id: '<redacted>' },
		});
		expect(dry.createClient).not.toHaveBeenCalled();
	});

	test('CLI routes all document & initiative commands including @file, clear options, and high-risk confirmations', async () => {
		const fixture = createLinearCliFixture({
			readOnly: false,
			files: { 'doc.md': '# Markdown Body', 'upd.md': 'Weekly status' },
		});
		await fixture.cli.execute(['linear', 'document', 'list', '--project', 'proj-1', '--limit', '10'], fixture.context);
		expect(fixture.client.listDocuments).toHaveBeenCalledWith(
			expect.objectContaining({ projectId: 'proj-1', first: 10 }),
			expect.any(Object),
		);

		await fixture.cli.execute(
			['linear', 'document', 'search', 'arch', '--team', 'team-1', '--include-comments'],
			fixture.context,
		);
		expect(fixture.client.searchDocuments).toHaveBeenCalledWith(
			expect.objectContaining({ term: 'arch', teamId: 'team-1', includeComments: true }),
			expect.any(Object),
		);

		await fixture.cli.execute(['linear', 'document', 'get', 'doc-1'], fixture.context);
		expect(fixture.client.getDocument).toHaveBeenCalledWith({ id: 'doc-1' }, expect.any(Object));

		await fixture.cli.execute(
			['linear', 'document', 'create', 'Spec', '--content', '@doc.md', '--project', 'proj-1', '--yes'],
			fixture.context,
		);
		expect(fixture.client.createDocument).toHaveBeenCalledWith(
			expect.objectContaining({ title: 'Spec', content: '# Markdown Body', projectId: 'proj-1' }),
			expect.any(Object),
		);

		await fixture.cli.execute(
			['linear', 'document', 'update', 'doc-1', '--content', '@doc.md', '--clear-project', '--yes'],
			fixture.context,
		);
		expect(fixture.client.updateDocument).toHaveBeenCalledWith(
			expect.objectContaining({ id: 'doc-1', content: '# Markdown Body', projectId: null }),
			expect.any(Object),
		);

		await fixture.cli.execute(
			['linear', 'document', 'delete', 'doc-1', '--yes', '--confirm-high-risk'],
			fixture.context,
		);
		expect(fixture.client.deleteDocument).toHaveBeenCalledWith({ id: 'doc-1' }, expect.any(Object));

		await fixture.cli.execute(['linear', 'initiative', 'list', '--status', 'Active'], fixture.context);
		expect(fixture.client.listInitiatives).toHaveBeenCalledWith(
			expect.objectContaining({ status: 'Active' }),
			expect.any(Object),
		);

		await fixture.cli.execute(['linear', 'initiative', 'get', 'init-1'], fixture.context);
		expect(fixture.client.getInitiative).toHaveBeenCalledWith({ id: 'init-1' }, expect.any(Object));

		await fixture.cli.execute(
			['linear', 'initiative', 'create', 'Q1', '--status', 'Planned', '--target-date', '2026-06-30', '--yes'],
			fixture.context,
		);
		expect(fixture.client.createInitiative).toHaveBeenCalledWith(
			expect.objectContaining({ name: 'Q1', status: 'Planned', targetDate: '2026-06-30' }),
			expect.any(Object),
		);

		await fixture.cli.execute(
			['linear', 'initiative', 'update', 'init-1', '--clear-owner', '--clear-target-date', '--yes'],
			fixture.context,
		);
		expect(fixture.client.updateInitiative).toHaveBeenCalledWith(
			expect.objectContaining({ id: 'init-1', ownerId: null, targetDate: null }),
			expect.any(Object),
		);

		await fixture.cli.execute(
			['linear', 'initiative', 'archive', 'init-1', '--yes', '--confirm-high-risk'],
			fixture.context,
		);
		expect(fixture.client.archiveInitiative).toHaveBeenCalledWith({ id: 'init-1' }, expect.any(Object));

		await fixture.cli.execute(
			['linear', 'initiative', 'unarchive', 'init-1', '--yes', '--confirm-high-risk'],
			fixture.context,
		);
		expect(fixture.client.unarchiveInitiative).toHaveBeenCalledWith({ id: 'init-1' }, expect.any(Object));

		await fixture.cli.execute(
			['linear', 'initiative', 'delete', 'init-1', '--yes', '--confirm-high-risk'],
			fixture.context,
		);
		expect(fixture.client.deleteInitiative).toHaveBeenCalledWith({ id: 'init-1' }, expect.any(Object));

		await fixture.cli.execute(['linear', 'initiative', 'add-project', 'init-1', 'proj-1', '--yes'], fixture.context);
		expect(fixture.client.addInitiativeProject).toHaveBeenCalledWith(
			{ initiativeId: 'init-1', projectId: 'proj-1' },
			expect.any(Object),
		);

		await fixture.cli.execute(
			['linear', 'initiative', 'remove-project', 'i2p-1', '--yes', '--confirm-high-risk'],
			fixture.context,
		);
		expect(fixture.client.removeInitiativeProject).toHaveBeenCalledWith({ id: 'i2p-1' }, expect.any(Object));

		await fixture.cli.execute(['linear', 'initiative-update', 'list', 'init-1', '--limit', '5'], fixture.context);
		expect(fixture.client.listInitiativeUpdates).toHaveBeenCalledWith(
			expect.objectContaining({ initiativeId: 'init-1', first: 5 }),
			expect.any(Object),
		);

		await fixture.cli.execute(
			['linear', 'initiative-update', 'create', 'init-1', '--body', '@upd.md', '--health', 'onTrack', '--yes'],
			fixture.context,
		);
		expect(fixture.client.createInitiativeUpdate).toHaveBeenCalledWith(
			expect.objectContaining({ initiativeId: 'init-1', body: 'Weekly status', health: 'onTrack' }),
			expect.any(Object),
		);
	});

	test('paginated document & initiative commands support --page-all and emit moreResults truncation notice', async () => {
		const fixture = createLinearCliFixture({ readOnly: true });
		fixture.client.listDocuments
			.mockResolvedValueOnce({
				nodes: [sampleDocument],
				pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
			} as never)
			.mockResolvedValueOnce({
				nodes: [{ ...sampleDocument, id: 'doc-2', title: 'Second Doc' }],
				pageInfo: { hasNextPage: true, endCursor: 'cursor-2' },
			} as never);

		await fixture.cli.execute(['linear', 'document', 'list', '--page-all', '--page-limit', '2'], fixture.context);
		const collected = fixture.emit.mock.calls[0]?.[0] as {
			nodes: unknown[];
			pageInfo: { hasNextPage: boolean; endCursor: string | null };
		};
		expect(collected.nodes).toHaveLength(2);
		expect(collected.pageInfo).toEqual({ hasNextPage: true, endCursor: 'cursor-2' });

		const docListOp = linearOperation('document list');
		expect(docListOp.moreResults?.(collected)).toContain('--after cursor-2');
		expect(
			linearOperation('document search').moreResults?.({ pageInfo: { hasNextPage: true, endCursor: 'c-s' } }),
		).toContain('--after c-s');
		expect(
			linearOperation('initiative list').moreResults?.({ pageInfo: { hasNextPage: true, endCursor: 'c-i' } }),
		).toContain('--after c-i');
		expect(
			linearOperation('initiative-update list').moreResults?.({ pageInfo: { hasNextPage: true, endCursor: 'c-u' } }),
		).toContain('--after c-u');

		// Table projections
		expect(linearCliOutputKind('document list')).toBe('documents');
		expect(linearCliOutputKind('initiative add-project')).toBe('initiativeProject');
		expect(linearCliOutputKind('initiative-update list')).toBe('initiativeUpdates');
		expect(linearCliTable('documents')({ nodes: [sampleDocument], pageInfo }).rows[0]?.slice(0, 4)).toEqual([
			'Architecture Spec',
			'Platform',
			'Q1 Roadmap',
			'Example User',
		]);
		expect(linearCliTable('archiveResult')({ success: true, entity: sampleInitiative }).rows[0]).toEqual([
			true,
			undefined,
			'Q1 Roadmap',
			'init-1',
		]);
	});
});
