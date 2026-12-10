import { DefaultLinearBaseUrl, LinearServiceErrorCodes } from '@wener/client/linear';
import { describe, expect, test, vi } from 'vitest';
import { Cli, type CliContext } from '../../cli/Cli';
import { createServiceCliCommand } from '../cli/createServiceCliCommand';
import { SERVICE_CLI_EXIT_MORE_RESULTS } from '../cli/ServiceCliDefinition';
import { LinearCliDefinition } from './cli/commands';
import { createLinearCliFixture, linearOperation } from './cli/helper.fixture';
import { linearCliOutputKind, linearCliTable } from './cli/output';
import { resolveCycleId } from './flows/resolve';
import { connection, cycle, label, pageInfo } from './linear.fixture';
import { LinearHighRiskOperations, LinearWriteOperations } from './LinearServiceContract';
import { createLinearService } from './server';

function createCycleLabelGraphqlFetch() {
	const calls: Array<{ operation: string; query: string; variables: Record<string, unknown> }> = [];
	const fetch = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
		const payload = JSON.parse(String(init?.body)) as { query: string; variables: Record<string, unknown> };
		const opName = /(?:query|mutation)\s+(\w+)/u.exec(payload.query)?.[1] ?? 'Unknown';
		calls.push({ operation: opName, query: payload.query, variables: payload.variables });
		const ok = (data: unknown) => Response.json({ data });

		switch (opName) {
			case 'LinearCycles':
				return ok({
					cycles: {
						nodes: [{ ...cycle, extraMetric: 42 }],
						pageInfo,
					},
				});
			case 'LinearCycle':
				return ok({ cycle });
			case 'LinearCycleCreate':
				return ok({ cycleCreate: { success: true, cycle: { ...cycle, createdExtra: true } } });
			case 'LinearCycleUpdate':
				return ok({ cycleUpdate: { success: true, cycle: { ...cycle, name: 'Sprint 12 Updated' } } });
			case 'LinearCycleArchive':
				return ok({ cycleArchive: { success: true, entity: cycle } });
			case 'LinearLabel':
				return ok({ issueLabel: { ...label, extraTag: 'kept' } });
			case 'LinearLabelCreate':
				return ok({ issueLabelCreate: { success: true, issueLabel: label } });
			case 'LinearLabelUpdate':
				return ok({ issueLabelUpdate: { success: true, issueLabel: { ...label, name: 'P0 Bug' } } });
			case 'LinearLabelDelete':
				return ok({ issueLabelDelete: { success: true, entityId: label.id } });
			default:
				throw new Error(`Unexpected operation: ${opName}`);
		}
	});
	return { fetch, calls };
}

describe('Linear P1-b Cycles & Labels', () => {
	test('executes all 9 GraphQL operations end-to-end with loose DTO preservation', async () => {
		const { fetch, calls } = createCycleLabelGraphqlFetch();
		const service = await createLinearService(connection({ apiKey: 'example-key', readOnly: false }), { fetch });
		try {
			const cyclesByTeam = await service.listCycles({
				teamKey: 'DEMO',
				state: 'active',
				filter: { number: { gte: 10 } },
			});
			expect(cyclesByTeam.nodes[0]).toMatchObject({ id: cycle.id, extraMetric: 42 });
			expect(calls.at(-1)?.variables).toEqual({
				first: 50,
				after: undefined,
				includeArchived: false,
				filter: {
					and: [{ team: { key: { eqIgnoreCase: 'DEMO' } }, isActive: { eq: true } }, { number: { gte: 10 } }],
				},
			});

			expect(await service.getCycle({ id: cycle.id })).toEqual(cycle);

			const createdCycle = await service.createCycle({
				teamId: 'team-1',
				startsAt: '2026-01-01T00:00:00.000Z',
				endsAt: '2026-01-15T00:00:00.000Z',
				name: 'Sprint 12',
			});
			expect(createdCycle).toMatchObject({ id: cycle.id, createdExtra: true });
			expect(calls.at(-1)?.variables).toEqual({
				input: {
					teamId: 'team-1',
					startsAt: '2026-01-01T00:00:00.000Z',
					endsAt: '2026-01-15T00:00:00.000Z',
					name: 'Sprint 12',
				},
			});

			const updatedCycle = await service.updateCycle({ id: cycle.id, name: 'Sprint 12 Updated', completedAt: null });
			expect(updatedCycle.name).toBe('Sprint 12 Updated');
			expect(calls.at(-1)?.variables).toEqual({
				id: cycle.id,
				input: { name: 'Sprint 12 Updated', completedAt: null },
			});

			expect(await service.archiveCycle({ id: cycle.id })).toEqual({ success: true, entity: cycle });

			const gotLabel = await service.getLabel({ id: label.id });
			expect(gotLabel).toMatchObject({ id: label.id, extraTag: 'kept' });

			expect(await service.createLabel({ name: 'Bug', color: '#eb5757', teamId: 'team-1', isGroup: false })).toEqual(
				label,
			);
			expect(await service.updateLabel({ id: label.id, name: 'P0 Bug', parentId: null })).toMatchObject({
				name: 'P0 Bug',
			});
			expect(calls.at(-1)?.variables).toEqual({ id: label.id, input: { name: 'P0 Bug', parentId: null } });

			expect(await service.deleteLabel({ id: label.id })).toEqual({ success: true, entityId: label.id });
		} finally {
			await service.close();
		}
	});

	test('enforces 3-tier risk gates, clear conflicts, and empty update checks before reading @file', async () => {
		for (const op of ['createCycle', 'updateCycle', 'archiveCycle', 'createLabel', 'updateLabel', 'deleteLabel']) {
			expect(LinearWriteOperations.has(op), op).toBe(true);
		}
		for (const op of ['archiveCycle', 'deleteLabel']) {
			expect(LinearHighRiskOperations.has(op), op).toBe(true);
		}

		const readText = vi.fn(async () => 'secret-body');

		await expect(
			linearOperation('cycle create').prepare({
				args: [],
				options: {
					team: 'team-1',
					'starts-at': '2026-01-01T00:00:00.000Z',
					'ends-at': '2026-01-15T00:00:00.000Z',
					description: '@desc.md',
					yes: true,
				},
				readOnly: true,
				readText,
			}),
		).rejects.toThrow('Selected service is read-only');

		await expect(
			linearOperation('label create').prepare({
				args: ['Bug'],
				options: { description: '@desc.md' },
				readOnly: false,
				readText,
			}),
		).rejects.toThrow('requires --yes');

		for (const cmd of ['cycle archive', 'label delete']) {
			await expect(
				linearOperation(cmd).prepare({ args: ['entity-1'], options: {}, readOnly: false, readText }),
			).rejects.toThrow('requires --yes');
			await expect(
				linearOperation(cmd).prepare({ args: ['entity-1'], options: { yes: true }, readOnly: false, readText }),
			).rejects.toThrow('requires --confirm-high-risk');
			await expect(
				linearOperation(cmd).prepare({
					args: ['entity-1'],
					options: { yes: true, 'confirm-high-risk': true },
					readOnly: true,
					readText,
				}),
			).rejects.toThrow('Selected service is read-only');
		}

		await expect(
			linearOperation('cycle update').prepare({
				args: ['cycle-1'],
				options: { yes: true, 'clear-name': true, name: 'Sprint 13', description: '@unread.md' },
				readOnly: false,
				readText,
			}),
		).rejects.toThrow('--clear-name cannot be combined with --name');

		await expect(
			linearOperation('label update').prepare({
				args: ['label-1'],
				options: { yes: true, 'clear-parent': true, parent: 'p-1', description: '@unread.md' },
				readOnly: false,
				readText,
			}),
		).rejects.toThrow('--clear-parent cannot be combined with --parent');

		await expect(
			linearOperation('cycle update').prepare({ args: ['cycle-1'], options: { yes: true }, readOnly: false, readText }),
		).rejects.toThrow('requires at least one change');

		await expect(
			linearOperation('label update').prepare({ args: ['label-1'], options: { yes: true }, readOnly: false, readText }),
		).rejects.toThrow('requires at least one change');

		expect(readText).not.toHaveBeenCalled();
	});

	test('supports zero-network redacted --dry-run preview and defaultTeam fallback on cycle create', async () => {
		const readText = vi.fn(async () => 'Confidential cycle goals');
		const preparedCreate = await linearOperation('cycle create').prepare({
			args: [],
			options: {
				'starts-at': '2026-02-01T00:00:00.000Z',
				'ends-at': '2026-02-15T00:00:00.000Z',
				name: 'Secret Sprint',
				description: '@goals.md',
				'dry-run': true,
			},
			serviceConfig: { defaultTeam: 'team-default-secret' },
			readOnly: true,
			readText,
		});
		const preview = await preparedCreate.local!({});
		expect(preview).toEqual({
			dryRun: true,
			operation: 'createCycle',
			kind: 'mutation',
			risk: 'write',
			endpoint: DefaultLinearBaseUrl,
			query: expect.stringContaining('mutation LinearCycleCreate'),
			variables: {
				input: {
					teamId: '<redacted>',
					startsAt: '<redacted>',
					endsAt: '<redacted>',
					name: '<redacted>',
					description: '<redacted>',
				},
			},
		});
		expect(JSON.stringify(preview)).not.toContain('Secret');
		expect(JSON.stringify(preview)).not.toContain('Confidential');
		expect(JSON.stringify(preview)).not.toContain('team-default-secret');

		const updateLabelPrepared = await linearOperation('label update').prepare({
			args: ['secret-label-id'],
			options: { 'clear-parent': true, color: '#ffffff', 'dry-run': true },
			readOnly: true,
			readText,
		});
		expect(await updateLabelPrepared.local!({})).toMatchObject({
			dryRun: true,
			operation: 'updateLabel',
			risk: 'write',
			variables: {
				id: '<redacted>',
				input: { color: '<redacted>', parentId: null },
			},
		});

		for (const [cmd, op] of [
			['cycle archive', 'archiveCycle'],
			['label delete', 'deleteLabel'],
		] as const) {
			const prepared = await linearOperation(cmd).prepare({
				args: ['secret-id'],
				options: { 'dry-run': true },
				readOnly: true,
				readText,
			});
			const hrPreview = await prepared.local!({});
			expect(hrPreview).toMatchObject({
				dryRun: true,
				operation: op,
				kind: 'mutation',
				risk: 'high-risk-write',
			});
			expect(JSON.stringify(hrPreview)).not.toContain('secret-id');
		}
	});

	test('supports --page-all and exits with code 3 when cycle list has more pages', async () => {
		const fixture = createLinearCliFixture({ readOnly: true });
		fixture.client.listCycles
			.mockResolvedValueOnce({ nodes: [cycle], pageInfo: { hasNextPage: true, endCursor: 'cyc-1' } } as never)
			.mockResolvedValueOnce({
				nodes: [{ ...cycle, id: 'cycle-2', number: 13 }],
				pageInfo: { hasNextPage: false, endCursor: null },
			} as never);
		const runAll = await linearOperation('cycle list').prepare({
			args: [],
			options: { team: 'team-1', 'page-all': true },
			readOnly: true,
			readText: async (v) => v,
		});
		const collected = (await runAll(fixture.client, {})) as { nodes: unknown[]; pageInfo: { hasNextPage: boolean } };
		expect(collected.nodes).toHaveLength(2);
		expect(collected.pageInfo.hasNextPage).toBe(false);

		const notice = vi.fn();
		const cli = new Cli('test');
		cli.add(
			createServiceCliCommand(LinearCliDefinition, {
				readText: async (v) => v,
				notice,
				async run(_op, _opts, ctx, prepare) {
					const invoke = await prepare({ readOnly: true });
					await invoke(fixture.client, { signal: ctx.signal });
				},
			}),
		);
		fixture.client.listCycles.mockResolvedValueOnce({
			nodes: [cycle],
			pageInfo: { hasNextPage: true, endCursor: 'cyc-next' },
		} as never);
		const ctx: CliContext = { stdout: vi.fn(), stderr: vi.fn(), signal: new AbortController().signal };
		const outcome = await cli.execute(['linear', 'cycle', 'list'], ctx);
		expect(outcome?.exitCode).toBe(SERVICE_CLI_EXIT_MORE_RESULTS);
		expect(notice).toHaveBeenLastCalledWith(expect.stringContaining('--after cyc-next'), ctx);
	});

	test('never retries cycle or label mutations on HTTP 500 or 429', async () => {
		const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response('Server error', { status: 500 }));
		const sleep = vi.fn(async () => undefined);
		const service = await createLinearService(connection({ apiKey: 'example-key', readOnly: false, maxRetries: 3 }), {
			fetch,
			sleep,
		});
		try {
			await expect(service.archiveCycle({ id: 'cyc-1' })).rejects.toMatchObject({
				code: LinearServiceErrorCodes.OperationFailed,
			});
			expect(fetch).toHaveBeenCalledTimes(1);

			fetch.mockClear();
			fetch.mockResolvedValueOnce(new Response('Too many requests', { status: 429 }));
			await expect(service.deleteLabel({ id: 'lbl-1' })).rejects.toMatchObject({
				code: LinearServiceErrorCodes.RateLimited,
			});
			expect(fetch).toHaveBeenCalledTimes(1);
			expect(sleep).not.toHaveBeenCalled();
		} finally {
			await service.close();
		}
	});

	test('resolveCycleId uses canonical listCycles and rejects ambiguity and truncated pagination', async () => {
		const teamUuid = '11111111-1111-4111-8111-111111111111';
		const cycleUuid1 = '77777777-7777-4777-8777-777777777771';
		const cycleUuid2 = '77777777-7777-4777-8777-777777777772';
		const listTeam = vi.fn(async () => ({
			nodes: [{ id: teamUuid, key: 'WEN', name: 'Wener Core', description: null }],
			pageInfo,
		}));
		const listCycles = vi.fn(async () => ({
			nodes: [{ ...cycle, id: cycleUuid1, number: 12, name: 'Sprint 12' }],
			pageInfo: pageInfo as { hasNextPage: boolean; endCursor: string | null },
		}));

		await expect(resolveCycleId({ listTeam, listCycles }, 'WEN', '12')).resolves.toBe(cycleUuid1);
		await expect(resolveCycleId({ listTeam, listCycles }, 'WEN', 'sprint 12')).resolves.toBe(cycleUuid1);
		expect(listCycles).toHaveBeenCalledWith({ first: 100, teamId: teamUuid }, { signal: undefined });

		// Ambiguous cycle names fail closed.
		listCycles.mockResolvedValueOnce({
			nodes: [
				{ ...cycle, id: cycleUuid1, number: 12, name: 'Sprint' },
				{ ...cycle, id: cycleUuid2, number: 13, name: 'sprint' },
			],
			pageInfo,
		});
		await expect(resolveCycleId({ listTeam, listCycles }, teamUuid, 'Sprint')).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ValidationFailed,
		});

		// Truncated cycle pages fail closed.
		listCycles.mockResolvedValueOnce({
			nodes: [{ ...cycle, id: cycleUuid1, number: 12, name: 'Sprint 12' }],
			pageInfo: { hasNextPage: true, endCursor: 'cyc-cur-1' },
		});
		await expect(resolveCycleId({ listTeam, listCycles }, teamUuid, '12', { maxPages: 1 })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.OperationFailed,
		});
	});

	test('renders table rows and output kinds for all P1-b commands', () => {
		expect(linearCliOutputKind('cycle list')).toBe('cycles');
		expect(linearCliOutputKind('cycle get')).toBe('cycle');
		expect(linearCliOutputKind('cycle archive')).toBe('entityArchiveResult');
		expect(linearCliOutputKind('label get')).toBe('label');
		expect(linearCliOutputKind('label create')).toBe('label');
		expect(linearCliOutputKind('label delete')).toBe('deleteResult');

		expect(linearCliTable('cycles')({ nodes: [cycle], pageInfo }).rows[0]).toEqual([
			12,
			'Sprint 12',
			'DEMO',
			cycle.startsAt,
			cycle.endsAt,
			0.4,
			true,
			cycle.id,
		]);
		expect(linearCliTable('label')(label).rows[0]).toEqual(['Bug', '#eb5757', 'DEMO', false, 'Defect', label.id]);
	});
});
