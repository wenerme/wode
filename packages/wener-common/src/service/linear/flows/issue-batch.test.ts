import { LinearServiceError, LinearServiceErrorCodes } from '@wener/client/linear';
import { describe, expect, test, vi } from 'vitest';
import { createLinearCliFixture, linearOperation } from '../cli/helper.fixture';
import { linearCliTable } from '../cli/output';
import { issue, pageInfo, viewer } from '../linear.fixture';
import {
	batchArchiveIssues,
	batchUpdateIssues,
	LINEAR_BATCH_MAX_IDS,
	type LinearIssueBatchArchiveService,
	type LinearIssueBatchUpdateService,
	normalizeLinearBatchIds,
} from './issue-batch';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';

function mockBatchUpdateService(overrides: Partial<LinearIssueBatchUpdateService> = {}) {
	const updateIssue = vi.fn(async (input: { id: string }) => {
		if (input.id === UUID_2) {
			throw new LinearServiceError(LinearServiceErrorCodes.NotFound, 'Issue not found');
		}
		return { ...issue(), id: input.id, identifier: input.id === UUID_1 ? 'ENG-1' : 'ENG-3' };
	});
	const service: LinearIssueBatchUpdateService = {
		readOnly: false,
		whoami: vi.fn(async () => viewer) as never,
		listTeam: vi.fn(async () => ({ nodes: [], pageInfo })) as never,
		listIssueState: vi.fn(async () => ({ nodes: [], pageInfo })) as never,
		listUser: vi.fn(async () => ({ nodes: [], pageInfo })) as never,
		listProject: vi.fn(async () => ({ nodes: [], pageInfo })) as never,
		listLabels: vi.fn(async () => ({ nodes: [], pageInfo })) as never,
		listCycles: vi.fn(async () => ({ nodes: [], pageInfo })) as never,
		listMilestones: vi.fn(async () => ({ nodes: [], pageInfo })) as never,
		getIssue: vi.fn(async () => issue()) as never,
		createIssue: vi.fn(async () => issue()) as never,
		updateIssue: updateIssue as never,
		...overrides,
	};
	return { service, updateIssue };
}

function mockBatchArchiveService(overrides: Partial<LinearIssueBatchArchiveService> = {}) {
	const archiveIssue = vi.fn(async (input: { id: string }) => {
		if (input.id === 'ENG-2') {
			throw new LinearServiceError(LinearServiceErrorCodes.Forbidden, 'No permission');
		}
		return { success: true, entity: { ...issue(), identifier: input.id } };
	});
	const service: LinearIssueBatchArchiveService = {
		readOnly: false,
		archiveIssue: archiveIssue as never,
		...overrides,
	};
	return { service, archiveIssue };
}

describe('Linear batch issue flows (P2-a)', () => {
	test('normalizes, deduplicates, and caps batch IDs at 50', () => {
		expect(normalizeLinearBatchIds(['ENG-1, ENG-2', 'ENG-1', UUID_1])).toEqual(['ENG-1', 'ENG-2', UUID_1]);
		expect(() => normalizeLinearBatchIds([])).toThrow('at least one issue ID');
		const fiftyOne = Array.from({ length: LINEAR_BATCH_MAX_IDS + 1 }, (_, idx) => `ENG-${idx + 1}`);
		expect(() => normalizeLinearBatchIds(fiftyOne)).toThrow('at most 50');
	});

	test('batchUpdateIssues aggregates succeeded and failed without swallowing per-item errors', async () => {
		const { service, updateIssue } = mockBatchUpdateService();
		const report = await batchUpdateIssues(service, {
			ids: [UUID_1, UUID_2, UUID_3],
			priority: 1,
		});
		expect('dryRun' in report).toBe(false);
		if (!('dryRun' in report)) {
			expect(report.total).toBe(3);
			expect(report.succeededCount).toBe(2);
			expect(report.failedCount).toBe(1);
			expect(report.succeeded.map((item) => item.id)).toEqual([UUID_1, UUID_3]);
			expect(report.failed).toEqual([
				{ id: UUID_2, code: LinearServiceErrorCodes.NotFound, message: 'Issue not found' },
			]);
		}
		expect(updateIssue).toHaveBeenCalledTimes(3);

		// Rejects empty changes and read-only services before any network call.
		await expect(batchUpdateIssues(service, { ids: [UUID_1] })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ValidationFailed,
		});
		const ro = mockBatchUpdateService({ readOnly: true });
		await expect(batchUpdateIssues(ro.service, { ids: [UUID_1], priority: 2 })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ReadOnly,
		});
		expect(ro.updateIssue).not.toHaveBeenCalled();
	});

	test('batchArchiveIssues aggregates succeeded and failed and respects cancellation', async () => {
		const { service, archiveIssue } = mockBatchArchiveService();
		const report = await batchArchiveIssues(service, {
			ids: ['ENG-1', 'ENG-2', 'ENG-3'],
			trash: true,
		});
		expect('dryRun' in report).toBe(false);
		if (!('dryRun' in report)) {
			expect(report.total).toBe(3);
			expect(report.succeededCount).toBe(2);
			expect(report.failedCount).toBe(1);
			expect(report.failed[0]).toMatchObject({ id: 'ENG-2', code: LinearServiceErrorCodes.Forbidden });
		}
		expect(archiveIssue).toHaveBeenCalledWith({ id: 'ENG-1', trash: true }, { signal: undefined });

		const aborted = new AbortController();
		aborted.abort(new Error('cancelled'));
		await expect(batchArchiveIssues(service, { ids: ['ENG-1'] }, { signal: aborted.signal })).rejects.toThrow(
			'cancelled',
		);
	});

	test('CLI issue batch-update and batch-archive require --yes --confirm-high-risk, support --dry-run, and set exitCode 1 on partial failure', async () => {
		const gated = createLinearCliFixture({ readOnly: false });
		await expect(
			gated.cli.execute(['linear', 'issue', 'batch-update', 'ENG-1', 'ENG-2', '--priority', '1'], gated.context),
		).rejects.toThrow('--yes');
		await expect(
			gated.cli.execute(
				['linear', 'issue', 'batch-update', 'ENG-1', 'ENG-2', '--priority', '1', '--yes'],
				gated.context,
			),
		).rejects.toThrow('--confirm-high-risk');
		await expect(
			gated.cli.execute(['linear', 'issue', 'batch-archive', 'ENG-1', '--yes'], gated.context),
		).rejects.toThrow('--confirm-high-risk');
		expect(gated.createClient).not.toHaveBeenCalled();

		// Local --dry-run works on readOnly service with zero client calls.
		const dry = createLinearCliFixture({ readOnly: true });
		await dry.cli.execute(
			['linear', 'issue', 'batch-update', '--ids', 'ENG-1,ENG-2', '--priority', '2', '--dry-run'],
			dry.context,
		);
		expect(dry.emit.mock.calls[0]?.[0]).toMatchObject({
			dryRun: true,
			operation: 'batchUpdateIssues',
			risk: 'high-risk-write',
			count: 2,
		});
		await dry.cli.execute(['linear', 'issue', 'batch-archive', 'ENG-1', 'ENG-2', '--trash', '--dry-run'], dry.context);
		expect(dry.emit.mock.calls[1]?.[0]).toMatchObject({
			dryRun: true,
			operation: 'batchArchiveIssues',
			risk: 'high-risk-write',
			count: 2,
		});
		expect(dry.createClient).not.toHaveBeenCalled();

		// Partial failure sets exitCode = 1; full success sets exitCode = 0.
		const partial = {
			total: 2,
			succeededCount: 1,
			failedCount: 1,
			succeeded: [{ id: UUID_1, identifier: 'ENG-1', issue: issue() }],
			failed: [{ id: UUID_2, code: 'NOT_FOUND', message: 'Issue not found' }],
		};
		expect(linearOperation('issue batch-update').exitCode?.(partial)).toBe(1);
		expect(linearOperation('issue batch-archive').exitCode?.({ ...partial, failed: [], failedCount: 0 })).toBe(0);
		const table = linearCliTable('batchResult')(partial);
		expect(table.rows).toEqual([
			['ok', 'ENG-1', 'Issue'],
			['failed', UUID_2, 'Issue not found'],
		]);
	});
});
