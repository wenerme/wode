import { createLinearHttpAdapter, LinearServiceErrorCodes } from '@wener/client/linear';
import { describe, expect, test, vi } from 'vitest';
import { createLinearCliFixture, linearOperation } from './cli/helper.fixture';
import { linearCliOutputKind, linearCliTable } from './cli/output';
import { connection, pageInfo } from './linear.fixture';
import { createLinearService } from './server';

const sampleStage = {
	id: 'stage-1',
	name: 'Production',
	color: '#00AA55',
	type: 'completed',
	position: 2,
};

const sampleRelease = {
	id: 'rel-1',
	name: 'v1.4.0',
	version: '1.4.0',
	commitSha: 'deadbeef',
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-02T00:00:00.000Z',
	archivedAt: null,
	pipeline: { id: 'pipe-1', name: 'Core API', slugId: 'core-api' },
	stage: sampleStage,
	extraReleaseField: true,
};

const samplePipeline = {
	id: 'pipe-1',
	name: 'Core API',
	slugId: 'core-api',
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-02T00:00:00.000Z',
	archivedAt: null,
	stages: {
		nodes: [{ id: 'stage-0', name: 'Staging', color: '#F2994A', type: 'started', position: 1 }, sampleStage],
	},
};

const sampleOrg = {
	id: 'org-1',
	name: 'Acme Corp',
	urlKey: 'acme',
	logoUrl: 'https://example.test/logo.png',
	userCount: 42,
	createdIssueCount: 1234,
	releaseChannel: 'public',
	roadmapEnabled: true,
	samlEnabled: true,
	scimEnabled: false,
	customersEnabled: true,
	createdAt: '2025-01-01T00:00:00.000Z',
	updatedAt: '2026-01-02T00:00:00.000Z',
	upstreamExtra: 'kept',
};

const sampleRateLimit = {
	identifier: 'org-1',
	kind: 'apiKey',
	limits: [
		{
			type: 'request',
			requestedAmount: 1,
			allowedAmount: 1500,
			period: 3600,
			remainingAmount: 1480,
			reset: 1735693200000,
		},
		{
			type: 'complexity',
			requestedAmount: 10,
			allowedAmount: 250000,
			period: 3600,
			remainingAmount: 249900,
			reset: 1735693200000,
		},
	],
};

function graphqlResponse(data: Record<string, unknown>, status = 200) {
	return new Response(JSON.stringify({ data }), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

describe('Linear P1-d Releases & Org', () => {
	test('HTTP adapter executes release, pipeline, org, and rate-limit operations and never retries mutations', async () => {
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
			if (body.query.includes('query LinearReleases')) {
				return graphqlResponse({ releases: { nodes: [sampleRelease], pageInfo } });
			}
			if (body.query.includes('query LinearRelease(')) {
				return graphqlResponse({ release: sampleRelease });
			}
			if (body.query.includes('mutation LinearReleaseCreate')) {
				return graphqlResponse({ releaseCreate: { success: true, release: sampleRelease } });
			}
			if (body.query.includes('mutation LinearReleaseUpdate')) {
				return graphqlResponse({
					releaseUpdate: { success: true, release: { ...sampleRelease, name: 'v1.4.1', version: '1.4.1' } },
				});
			}
			if (body.query.includes('mutation LinearReleaseArchive')) {
				return graphqlResponse({ releaseArchive: { success: true, entity: sampleRelease } });
			}
			if (body.query.includes('query LinearReleasePipelines')) {
				return graphqlResponse({ releasePipelines: { nodes: [samplePipeline], pageInfo } });
			}
			if (body.query.includes('query LinearReleasePipeline(')) {
				return graphqlResponse({ releasePipeline: samplePipeline });
			}
			if (body.query.includes('query LinearOrganization')) {
				return graphqlResponse({ organization: sampleOrg });
			}
			if (body.query.includes('query LinearRateLimitStatus')) {
				return graphqlResponse({ rateLimitStatus: sampleRateLimit });
			}
			throw new Error(`Unexpected query: ${body.query}`);
		});

		const adapter = createLinearHttpAdapter(connection({ apiKey: 'example-key', readOnly: false, maxRetries: 2 }), {
			fetch,
			sleep: async () => undefined,
		});

		const releases = await adapter.listReleases({ first: 10 });
		expect(releases.nodes[0]?.extraReleaseField).toBe(true);
		expect((await adapter.getRelease({ id: 'rel-1' })).name).toBe('v1.4.0');
		expect(
			(
				await adapter.createRelease({
					name: 'v1.4.0',
					pipelineId: 'pipe-1',
					stageId: 'stage-1',
					version: '1.4.0',
					commitSha: 'deadbeef',
					issueIdentifiers: ['ENG-1', 'ENG-2'],
				})
			).id,
		).toBe('rel-1');
		expect(recorded.at(-1)?.variables).toEqual({
			input: {
				name: 'v1.4.0',
				pipelineId: 'pipe-1',
				stageId: 'stage-1',
				version: '1.4.0',
				commitSha: 'deadbeef',
				issueIdentifiers: ['ENG-1', 'ENG-2'],
			},
		});
		expect((await adapter.updateRelease({ id: 'rel-1', name: 'v1.4.1', version: '1.4.1' })).version).toBe('1.4.1');
		expect(await adapter.archiveRelease({ id: 'rel-1' })).toMatchObject({ success: true, entity: { id: 'rel-1' } });
		expect((await adapter.listReleasePipelines()).nodes[0]?.id).toBe('pipe-1');
		expect((await adapter.getReleasePipeline({ id: 'pipe-1' })).slugId).toBe('core-api');

		const org = await adapter.getOrganization();
		expect(org).toMatchObject({ name: 'Acme Corp', urlKey: 'acme', upstreamExtra: 'kept' });
		const rate = await adapter.getRateLimitStatus();
		expect(rate.limits).toHaveLength(2);
		expect(rate.limits[0]?.remainingAmount).toBe(1480);

		// Verify mutations never retry on 5xx even when maxRetries > 0
		const callsBefore = fetch.mock.calls.length;
		failNextMutation = true;
		await expect(adapter.createRelease({ name: 'v2', pipelineId: 'pipe-1' })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.OperationFailed,
		});
		expect(fetch.mock.calls.length).toBe(callsBefore + 1);

		failNextMutation = true;
		await expect(adapter.archiveRelease({ id: 'rel-1' })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.OperationFailed,
		});
		expect(fetch.mock.calls.length).toBe(callsBefore + 2);

		await adapter.close();
	});

	test('LinearService blocks release mutations on readOnly service while allowing redacted dryRun preview', async () => {
		const fetch = vi.fn(async () => {
			throw new Error('HTTP must not be called');
		});
		const service = await createLinearService(connection({ apiKey: 'example-key', readOnly: true }), { fetch });

		await expect(service.createRelease({ name: 'v1', pipelineId: 'pipe-1' })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ReadOnly,
		});
		await expect(service.updateRelease({ id: 'rel-1', name: 'v2' })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ReadOnly,
		});
		await expect(service.archiveRelease({ id: 'rel-1' })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ReadOnly,
		});

		const preview = await service.createRelease({
			dryRun: true,
			name: 'secret-release',
			pipelineId: 'pipe-secret',
			commitSha: '1234567890abcdef',
		});
		expect(preview).toMatchObject({
			dryRun: true,
			operation: 'createRelease',
			kind: 'mutation',
			risk: 'write',
			variables: {
				input: {
					name: '<redacted>',
					pipelineId: '<redacted>',
					commitSha: '<redacted>',
				},
			},
		});
		expect(JSON.stringify(preview)).not.toContain('secret-release');
		expect(JSON.stringify(preview)).not.toContain('1234567890abcdef');

		const archivePreview = await service.archiveRelease({ dryRun: true, id: 'rel-secret' });
		expect(archivePreview).toMatchObject({
			dryRun: true,
			operation: 'archiveRelease',
			kind: 'mutation',
			risk: 'high-risk-write',
			variables: { id: '<redacted>' },
		});
		expect(fetch).not.toHaveBeenCalled();
		await service.close();
	});

	test('CLI gates release mutations, enforces high-risk archive, supports local --dry-run, and routes all commands', async () => {
		const gated = createLinearCliFixture({ readOnly: false });
		await expect(
			gated.cli.execute(['linear', 'release', 'create', 'v1.0', '--pipeline', 'pipe-1'], gated.context),
		).rejects.toThrow('--yes');
		await expect(gated.cli.execute(['linear', 'release', 'archive', 'rel-1', '--yes'], gated.context)).rejects.toThrow(
			'--confirm-high-risk',
		);
		expect(gated.createClient).not.toHaveBeenCalled();

		// Local --dry-run works even on readOnly service without --yes/--confirm-high-risk
		const dry = createLinearCliFixture({ readOnly: true });
		await dry.cli.execute(
			['linear', 'release', 'create', 'v1.4.0', '--pipeline', 'pipe-1', '--version', '1.4.0', '--dry-run'],
			dry.context,
		);
		expect(dry.emit.mock.calls[0]?.[0]).toMatchObject({
			dryRun: true,
			operation: 'createRelease',
			risk: 'write',
			variables: { input: { name: '<redacted>', pipelineId: '<redacted>', version: '<redacted>' } },
		});
		await dry.cli.execute(['linear', 'release', 'archive', 'rel-1', '--dry-run'], dry.context);
		expect(dry.emit.mock.calls[1]?.[0]).toMatchObject({
			dryRun: true,
			operation: 'archiveRelease',
			risk: 'high-risk-write',
		});
		expect(dry.createClient).not.toHaveBeenCalled();

		// Full routing on writable service
		const writable = createLinearCliFixture({ readOnly: false });
		await writable.cli.execute(['linear', 'release', 'list', '--limit', '15', '--include-archived'], writable.context);
		expect(writable.client.listReleases).toHaveBeenCalledWith(
			expect.objectContaining({ first: 15, includeArchived: true }),
			expect.any(Object),
		);

		await writable.cli.execute(['linear', 'release', 'get', 'rel-1'], writable.context);
		expect(writable.client.getRelease).toHaveBeenCalledWith({ id: 'rel-1' }, expect.any(Object));

		await writable.cli.execute(
			[
				'linear',
				'release',
				'create',
				'v1.4.0',
				'--pipeline',
				'pipe-1',
				'--stage',
				'stage-1',
				'--version',
				'1.4.0',
				'--commit-sha',
				'deadbeef',
				'--issue',
				'ENG-1',
				'--issue',
				'ENG-2',
				'--yes',
			],
			writable.context,
		);
		expect(writable.client.createRelease).toHaveBeenCalledWith(
			{
				name: 'v1.4.0',
				pipelineId: 'pipe-1',
				stageId: 'stage-1',
				version: '1.4.0',
				commitSha: 'deadbeef',
				issueIdentifiers: ['ENG-1', 'ENG-2'],
			},
			expect.any(Object),
		);

		await writable.cli.execute(
			['linear', 'release', 'update', 'rel-1', '--clear-version', '--clear-commit-sha', '--yes'],
			writable.context,
		);
		expect(writable.client.updateRelease).toHaveBeenCalledWith(
			{ id: 'rel-1', version: null, commitSha: null },
			expect.any(Object),
		);

		await writable.cli.execute(
			['linear', 'release', 'archive', 'rel-1', '--yes', '--confirm-high-risk'],
			writable.context,
		);
		expect(writable.client.archiveRelease).toHaveBeenCalledWith({ id: 'rel-1' }, expect.any(Object));

		await writable.cli.execute(['linear', 'release-pipeline', 'list', '--limit', '10'], writable.context);
		expect(writable.client.listReleasePipelines).toHaveBeenCalledWith(
			expect.objectContaining({ first: 10 }),
			expect.any(Object),
		);

		await writable.cli.execute(['linear', 'release-pipeline', 'get', 'pipe-1'], writable.context);
		expect(writable.client.getReleasePipeline).toHaveBeenCalledWith({ id: 'pipe-1' }, expect.any(Object));

		await writable.cli.execute(['linear', 'org', 'get'], writable.context);
		expect(writable.client.getOrganization).toHaveBeenCalledWith({}, expect.any(Object));

		await writable.cli.execute(['linear', 'rate-limit'], writable.context);
		expect(writable.client.getRateLimitStatus).toHaveBeenCalledWith({}, expect.any(Object));
	});

	test('paginated release commands support --page-all/exit 3 notices and table projections flatten release/org/rate-limit', async () => {
		const fixture = createLinearCliFixture({ readOnly: true });
		fixture.client.listReleases
			.mockResolvedValueOnce({
				nodes: [sampleRelease],
				pageInfo: { hasNextPage: true, endCursor: 'rel-c1' },
			} as never)
			.mockResolvedValueOnce({
				nodes: [{ ...sampleRelease, id: 'rel-2', name: 'v1.5.0' }],
				pageInfo: { hasNextPage: true, endCursor: 'rel-c2' },
			} as never);

		await fixture.cli.execute(['linear', 'release', 'list', '--page-all', '--page-limit', '2'], fixture.context);
		const collected = fixture.emit.mock.calls[0]?.[0] as {
			nodes: unknown[];
			pageInfo: { hasNextPage: boolean; endCursor: string | null };
		};
		expect(collected.nodes).toHaveLength(2);
		expect(linearOperation('release list').moreResults?.(collected)).toContain('--after rel-c2');
		expect(
			linearOperation('release-pipeline list').moreResults?.({
				pageInfo: { hasNextPage: true, endCursor: 'pipe-c1' },
			}),
		).toContain('--after pipe-c1');

		expect(linearCliOutputKind('release list')).toBe('releases');
		expect(linearCliOutputKind('release-pipeline list')).toBe('releasePipelines');
		expect(linearCliOutputKind('org get')).toBe('organization');
		expect(linearCliOutputKind('rate-limit')).toBe('rateLimit');

		expect(linearCliTable('releases')({ nodes: [sampleRelease], pageInfo }).rows[0]?.slice(0, 5)).toEqual([
			'v1.4.0',
			'1.4.0',
			'Core API',
			'Production',
			'deadbeef',
		]);
		expect(linearCliTable('releasePipelines')({ nodes: [samplePipeline], pageInfo }).rows[0]?.slice(0, 3)).toEqual([
			'Core API',
			'core-api',
			'Staging, Production',
		]);
		expect(linearCliTable('organization')(sampleOrg).rows[0]).toEqual([
			'Acme Corp',
			'acme',
			42,
			1234,
			'public',
			'org-1',
		]);
		const rateTable = linearCliTable('rateLimit')(sampleRateLimit);
		expect(rateTable.rows).toHaveLength(2);
		expect(rateTable.rows[0]).toEqual(['apiKey', 'request', 1480, 1500, 1, 3600, 1735693200000]);
	});
});
