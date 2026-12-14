import {
	type LinearDryRunPreview,
	type LinearIssue,
	type LinearIssueArchiveResult,
	LinearServiceError,
	LinearServiceErrorCodes,
} from '@wener/client/linear';
import type { ILinearServiceContract, LinearServiceCallOptions } from '../LinearServiceContract';
import {
	type LinearIssueFlowOptions,
	type LinearIssueFlowService,
	type LinearUpdateIssueFriendlyInput,
	updateIssueFriendly,
} from './issue';
import { createLinearResolveContext, parseLinearIssueRef } from './resolve';

/** Maximum number of issue IDs accepted by a single batch operation (matches Linear API limit). */
export const LINEAR_BATCH_MAX_IDS = 50;

export interface LinearBatchFailureItem {
	id: string;
	code: string;
	message: string;
}

export interface LinearBatchUpdateSuccessItem {
	id: string;
	identifier: string;
	issue: LinearIssue;
}

export interface LinearBatchArchiveSuccessItem {
	id: string;
	success: boolean;
	result: LinearIssueArchiveResult;
}

export interface LinearBatchReport<S> {
	total: number;
	succeededCount: number;
	failedCount: number;
	succeeded: S[];
	failed: LinearBatchFailureItem[];
}

export interface LinearBatchDryRunPreview extends LinearDryRunPreview {
	count: number;
	pendingResolution?: string[];
}

export type LinearBatchUpdateInput = Omit<LinearUpdateIssueFriendlyInput, 'id'> & {
	ids: string | readonly string[];
};

export interface LinearBatchArchiveInput {
	ids: string | readonly string[];
	trash?: boolean;
	dryRun?: boolean;
}

export interface LinearIssueBatchUpdateService extends LinearIssueFlowService {}

export interface LinearIssueBatchArchiveService extends Pick<ILinearServiceContract, 'archiveIssue'> {
	readonly readOnly?: boolean;
}

function isDryRunPreview(value: unknown): value is LinearDryRunPreview {
	return value !== null && typeof value === 'object' && (value as { dryRun?: unknown }).dryRun === true;
}

function isReadOnly(service: { readonly readOnly?: boolean }): boolean {
	return 'readOnly' in service && service.readOnly === true;
}

/**
 * Parse, normalize, and deduplicate issue references (UUIDs, `ENG-123` identifiers, or Linear URLs)
 * for batch operations, enforcing `1 <= ids.length <= LINEAR_BATCH_MAX_IDS`.
 */
export function normalizeLinearBatchIds(rawIds: string | readonly string[]): string[] {
	const rawList = typeof rawIds === 'string' ? [rawIds] : rawIds;
	const tokens: string[] = [];
	const seen = new Set<string>();
	for (const entry of rawList) {
		for (const part of entry.split(',')) {
			const trimmed = part.trim();
			if (!trimmed) continue;
			const parsed = parseLinearIssueRef(trimmed).value;
			if (!seen.has(parsed)) {
				seen.add(parsed);
				tokens.push(parsed);
			}
		}
	}
	if (tokens.length === 0) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			'Linear batch operation requires at least one issue ID',
		);
	}
	if (tokens.length > LINEAR_BATCH_MAX_IDS) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			`Linear batch operation accepts at most ${LINEAR_BATCH_MAX_IDS} issue IDs (received ${tokens.length})`,
		);
	}
	return tokens;
}

/**
 * High-risk batch issue update flow (up to 50 issues).
 * Shares a resolution cache across items and returns a structured `{ succeeded, failed }` report
 * without silently swallowing individual item failures.
 */
export async function batchUpdateIssues(
	service: LinearIssueBatchUpdateService,
	input: LinearBatchUpdateInput,
	options: LinearIssueFlowOptions = {},
): Promise<LinearBatchReport<LinearBatchUpdateSuccessItem> | LinearBatchDryRunPreview> {
	if (input.dryRun !== true && isReadOnly(service)) {
		throw new LinearServiceError(LinearServiceErrorCodes.ReadOnly, 'Linear service is read-only');
	}
	options.signal?.throwIfAborted();

	const ids = normalizeLinearBatchIds(input.ids);
	const { ids: _ids, ...changes } = input;
	const hasAnyChange =
		changes.title !== undefined ||
		changes.description !== undefined ||
		changes.state !== undefined ||
		changes.stateId !== undefined ||
		changes.assignee !== undefined ||
		changes.assigneeId !== undefined ||
		changes.project !== undefined ||
		changes.projectId !== undefined ||
		changes.labels !== undefined ||
		changes.labelIds !== undefined ||
		changes.parent !== undefined ||
		changes.parentId !== undefined ||
		changes.cycle !== undefined ||
		changes.cycleId !== undefined ||
		changes.milestone !== undefined ||
		changes.projectMilestoneId !== undefined ||
		changes.priority !== undefined ||
		changes.estimate !== undefined ||
		changes.dueDate !== undefined;
	if (!hasAnyChange) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			'Linear batch issue update requires at least one change',
		);
	}

	if (input.dryRun === true) {
		const sample = await updateIssueFriendly(service, { ...changes, id: ids[0]!, dryRun: true }, options);
		if (!isDryRunPreview(sample)) {
			throw new LinearServiceError(
				LinearServiceErrorCodes.OperationFailed,
				'Linear batch update dry-run did not return a preview',
			);
		}
		return {
			...sample,
			operation: 'batchUpdateIssues',
			risk: 'high-risk-write',
			count: ids.length,
		};
	}

	const cache = options.cache ?? createLinearResolveContext();
	const flowOptions: LinearIssueFlowOptions = { ...options, cache };
	const succeeded: LinearBatchUpdateSuccessItem[] = [];
	const failed: LinearBatchFailureItem[] = [];

	for (const id of ids) {
		options.signal?.throwIfAborted();
		try {
			const updated = await updateIssueFriendly(service, { ...changes, id }, flowOptions);
			if (isDryRunPreview(updated)) {
				throw new LinearServiceError(
					LinearServiceErrorCodes.OperationFailed,
					'Unexpected dry-run preview during live batch update',
				);
			}
			succeeded.push({ id, identifier: updated.identifier, issue: updated });
		} catch (error) {
			if (options.signal?.aborted) throw error;
			failed.push({
				id,
				code: error instanceof LinearServiceError ? error.code : LinearServiceErrorCodes.OperationFailed,
				message: error instanceof Error ? error.message : 'Linear issue update failed',
			});
		}
	}

	return {
		total: ids.length,
		succeededCount: succeeded.length,
		failedCount: failed.length,
		succeeded,
		failed,
	};
}

/**
 * High-risk batch issue archive flow (up to 50 issues).
 * Archives issues sequentially and returns a structured `{ succeeded, failed }` report
 * without silently swallowing individual item failures.
 */
export async function batchArchiveIssues(
	service: LinearIssueBatchArchiveService,
	input: LinearBatchArchiveInput,
	options: LinearServiceCallOptions = {},
): Promise<LinearBatchReport<LinearBatchArchiveSuccessItem> | LinearBatchDryRunPreview> {
	if (input.dryRun !== true && isReadOnly(service)) {
		throw new LinearServiceError(LinearServiceErrorCodes.ReadOnly, 'Linear service is read-only');
	}
	options.signal?.throwIfAborted();

	const ids = normalizeLinearBatchIds(input.ids);

	if (input.dryRun === true) {
		const sample = await service.archiveIssue(
			{
				dryRun: true,
				id: ids[0]!,
				...(input.trash !== undefined ? { trash: input.trash } : {}),
			},
			{ signal: options.signal },
		);
		if (!isDryRunPreview(sample)) {
			throw new LinearServiceError(
				LinearServiceErrorCodes.OperationFailed,
				'Linear batch archive dry-run did not return a preview',
			);
		}
		return {
			...sample,
			operation: 'batchArchiveIssues',
			risk: 'high-risk-write',
			count: ids.length,
		};
	}

	const succeeded: LinearBatchArchiveSuccessItem[] = [];
	const failed: LinearBatchFailureItem[] = [];

	for (const id of ids) {
		options.signal?.throwIfAborted();
		try {
			const archived = await service.archiveIssue(
				{
					id,
					...(input.trash !== undefined ? { trash: input.trash } : {}),
				},
				{ signal: options.signal },
			);
			if (isDryRunPreview(archived)) {
				throw new LinearServiceError(
					LinearServiceErrorCodes.OperationFailed,
					'Unexpected dry-run preview during live batch archive',
				);
			}
			succeeded.push({ id, success: archived.success, result: archived });
		} catch (error) {
			if (options.signal?.aborted) throw error;
			failed.push({
				id,
				code: error instanceof LinearServiceError ? error.code : LinearServiceErrorCodes.OperationFailed,
				message: error instanceof Error ? error.message : 'Linear issue archive failed',
			});
		}
	}

	return {
		total: ids.length,
		succeededCount: succeeded.length,
		failedCount: failed.length,
		succeeded,
		failed,
	};
}
