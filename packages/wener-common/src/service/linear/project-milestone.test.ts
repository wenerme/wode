import { DefaultLinearBaseUrl, LinearServiceErrorCodes } from '@wener/client/linear';
import { describe, expect, test, vi } from 'vitest';
import { Cli, type CliContext } from '../../cli/Cli';
import { createServiceCliCommand } from '../cli/createServiceCliCommand';
import { SERVICE_CLI_EXIT_MORE_RESULTS } from '../cli/ServiceCliDefinition';
import { LinearCliDefinition } from './cli/commands';
import { createLinearCliFixture, linearOperation } from './cli/helper.fixture';
import { linearCliOutputKind, linearCliTable } from './cli/output';
import { resolveMilestoneId } from './flows/resolve';
import { connection, milestone, pageInfo, project, projectUpdate, viewer } from './linear.fixture';
import { LinearHighRiskOperations, LinearWriteOperations } from './LinearServiceContract';
import { createLinearService } from './server';

const projectStatus = {
	id: 'status-1',
	name: 'In Progress',
	type: 'started',
	color: '#f2c94c',
	description: 'Active work',
	position: 2,
	indefinite: false,
};

const projectLabel = {
	id: 'plabel-1',
	name: 'Q4',
	description: 'Fourth quarter',
	color: '#5e6ad2',
	isGroup: false,
	parent: { id: 'plabel-parent', name: 'Roadmap' },
};

function createProjectGraphqlFetch() {
	const calls: Array<{ operation: string; query: string; variables: Record<string, unknown> }> = [];
	const fetch = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
		const payload = JSON.parse(String(init?.body)) as { query: string; variables: Record<string, unknown> };
		const opName = /(?:query|mutation)\s+(\w+)/u.exec(payload.query)?.[1] ?? 'Unknown';
		calls.push({ operation: opName, query: payload.query, variables: payload.variables });
		const ok = (data: unknown) => Response.json({ data });

		switch (opName) {
			case 'LinearProjectCreate':
				return ok({ projectCreate: { success: true, project: { ...project, extraField: 'kept' } } });
			case 'LinearProjectUpdate':
				return ok({ projectUpdate: { success: true, project: { ...project, name: 'Renamed Project' } } });
			case 'LinearProjectArchive':
				return ok({ projectArchive: { success: true, entity: project } });
			case 'LinearProjectUnarchive':
				return ok({ projectUnarchive: { success: true, entity: project } });
			case 'LinearProjectDelete':
				return ok({ projectDelete: { success: true, entity: null } });
			case 'LinearSearchProjects':
				return ok({
					searchProjects: {
						nodes: [{ ...project, score: 0.98 }],
						pageInfo: { hasNextPage: true, endCursor: 'proj-cur-1' },
						totalCount: 2,
					},
				});
			case 'LinearProjectStatuses':
				return ok({
					projectStatuses: {
						nodes: [{ ...projectStatus, custom: true }],
						pageInfo,
					},
				});
			case 'LinearProjectLabels':
				return ok({
					projectLabels: {
						nodes: [projectLabel],
						pageInfo,
					},
				});
			case 'LinearProjectUpdates':
				return ok({
					projectUpdates: {
						nodes: [{ ...projectUpdate, customMeta: 1 }],
						pageInfo,
					},
				});
			case 'LinearProjectUpdateGet':
				return ok({ projectUpdate });
			case 'LinearProjectUpdateCreate':
				return ok({ projectUpdateCreate: { success: true, projectUpdate } });
			case 'LinearProjectUpdateUpdate':
				return ok({ projectUpdateUpdate: { success: true, projectUpdate: { ...projectUpdate, health: 'atRisk' } } });
			case 'LinearProjectUpdateArchive':
				return ok({ projectUpdateArchive: { success: true, entity: projectUpdate } });
			case 'LinearProjectMilestones':
				return ok({
					project: {
						projectMilestones: {
							nodes: [{ ...milestone, customTag: 'v1' }],
							pageInfo,
						},
					},
				});
			case 'LinearProjectMilestone':
				return ok({ projectMilestone: milestone });
			case 'LinearProjectMilestoneCreate':
				return ok({ projectMilestoneCreate: { success: true, projectMilestone: milestone } });
			case 'LinearProjectMilestoneUpdate':
				return ok({
					projectMilestoneUpdate: { success: true, projectMilestone: { ...milestone, name: 'Beta Release' } },
				});
			case 'LinearProjectMilestoneDelete':
				return ok({ projectMilestoneDelete: { success: true, entityId: milestone.id } });
			default:
				throw new Error(`Unexpected operation: ${opName}`);
		}
	});
	return { fetch, calls };
}

describe('Linear P1-a Projects, Project Updates & Milestones', () => {
	test('executes all 18 GraphQL operations end-to-end with loose DTO preservation', async () => {
		const { fetch, calls } = createProjectGraphqlFetch();
		const service = await createLinearService(connection({ apiKey: 'example-key', readOnly: false }), { fetch });
		try {
			const createdProj = await service.createProject({
				name: 'Alpha',
				teamIds: ['team-1'],
				description: 'Desc',
				priority: 2,
				startDate: '2026-01-01',
				targetDate: '2026-06-01',
			});
			expect(createdProj).toMatchObject({ id: project.id, extraField: 'kept' });
			expect(calls.at(-1)?.variables).toEqual({
				input: {
					name: 'Alpha',
					teamIds: ['team-1'],
					description: 'Desc',
					priority: 2,
					startDate: '2026-01-01',
					targetDate: '2026-06-01',
				},
			});

			const updatedProj = await service.updateProject({ id: project.id, name: 'Renamed Project', leadId: null });
			expect(updatedProj.name).toBe('Renamed Project');
			expect(calls.at(-1)?.variables).toEqual({ id: project.id, input: { name: 'Renamed Project', leadId: null } });

			expect(await service.archiveProject({ id: project.id, trash: true })).toEqual({
				success: true,
				entity: project,
			});
			expect(calls.at(-1)?.variables).toEqual({ id: project.id, trash: true });

			expect(await service.unarchiveProject({ id: project.id })).toEqual({ success: true, entity: project });
			expect(await service.deleteProject({ id: project.id })).toEqual({ success: true, entity: null });

			const searched = await service.searchProjects({ term: 'Alpha', teamId: 'team-1', includeComments: true });
			expect(searched.nodes[0]).toMatchObject({ id: project.id, score: 0.98 });
			expect(searched.pageInfo).toEqual({ hasNextPage: true, endCursor: 'proj-cur-1' });

			const statuses = await service.listProjectStatuses({});
			expect(statuses.nodes[0]).toMatchObject({ id: 'status-1', custom: true });

			const labels = await service.listProjectLabels({ query: 'Q4' });
			expect(labels.nodes[0]?.name).toBe('Q4');
			expect(calls.at(-1)?.variables).toMatchObject({ filter: { name: { containsIgnoreCase: 'Q4' } } });

			const updates = await service.listProjectUpdates({
				projectId: project.id,
				filter: { user: { isMe: { eq: true } } },
			});
			expect(updates.nodes[0]).toMatchObject({ id: projectUpdate.id, customMeta: 1 });
			expect(calls.at(-1)?.variables).toMatchObject({
				filter: { and: [{ project: { id: { eq: project.id } } }, { user: { isMe: { eq: true } } }] },
			});

			expect(await service.getProjectUpdate({ id: projectUpdate.id })).toEqual(projectUpdate);
			expect(
				await service.createProjectUpdate({
					projectId: project.id,
					body: 'Weekly note',
					health: 'onTrack',
					isDiffHidden: true,
				}),
			).toEqual(projectUpdate);
			expect(await service.updateProjectUpdate({ id: projectUpdate.id, health: 'atRisk' })).toMatchObject({
				health: 'atRisk',
			});
			expect(await service.archiveProjectUpdate({ id: projectUpdate.id })).toEqual({
				success: true,
				entity: projectUpdate,
			});

			const milestones = await service.listMilestones({ projectId: project.id });
			expect(milestones.nodes[0]).toMatchObject({ id: milestone.id, customTag: 'v1' });
			expect(calls.at(-1)?.variables).toEqual({
				projectId: project.id,
				first: 50,
				after: undefined,
				includeArchived: false,
			});

			expect(await service.getMilestone({ id: milestone.id })).toEqual(milestone);
			expect(
				await service.createMilestone({ projectId: project.id, name: 'GA Release', targetDate: '2026-06-01' }),
			).toEqual(milestone);
			expect(await service.updateMilestone({ id: milestone.id, name: 'Beta Release', targetDate: null })).toMatchObject(
				{ name: 'Beta Release' },
			);
			expect(await service.deleteMilestone({ id: milestone.id })).toEqual({ success: true, entityId: milestone.id });
		} finally {
			await service.close();
		}
	});

	test('enforces 3-tier risk classification and blocks gate failures before reading @file', async () => {
		for (const op of [
			'createProject',
			'updateProject',
			'archiveProject',
			'unarchiveProject',
			'deleteProject',
			'createProjectUpdate',
			'updateProjectUpdate',
			'archiveProjectUpdate',
			'createMilestone',
			'updateMilestone',
			'deleteMilestone',
		]) {
			expect(LinearWriteOperations.has(op), op).toBe(true);
		}
		for (const op of [
			'archiveProject',
			'unarchiveProject',
			'deleteProject',
			'archiveProjectUpdate',
			'deleteMilestone',
		]) {
			expect(LinearHighRiskOperations.has(op), op).toBe(true);
		}

		const readText = vi.fn(async () => 'secret-file-body');

		// Write blocked on readOnly and missing --yes before touching @file.
		await expect(
			linearOperation('project create').prepare({
				args: ['Alpha'],
				options: { team: ['team-1'], description: '@desc.md', yes: true },
				readOnly: true,
				readText,
			}),
		).rejects.toThrow('Selected service is read-only');
		await expect(
			linearOperation('project-update create').prepare({
				args: ['project-1'],
				options: { body: '@update.md' },
				readOnly: false,
				readText,
			}),
		).rejects.toThrow('requires --yes');
		await expect(
			linearOperation('milestone create').prepare({
				args: ['M1'],
				options: { project: 'project-1', description: '@desc.md' },
				readOnly: false,
				readText,
			}),
		).rejects.toThrow('requires --yes');

		// High-risk writes require both --yes and --confirm-high-risk.
		for (const cmd of [
			'project archive',
			'project unarchive',
			'project delete',
			'project-update archive',
			'milestone delete',
		]) {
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

		// Clear conflicts and empty updates fail synchronously before reading @file.
		await expect(
			linearOperation('project update').prepare({
				args: ['proj-1'],
				options: { yes: true, 'clear-lead': true, lead: 'user-1', description: '@unread.md' },
				readOnly: false,
				readText,
			}),
		).rejects.toThrow('--clear-lead cannot be combined with --lead');
		await expect(
			linearOperation('milestone update').prepare({
				args: ['ms-1'],
				options: { yes: true, 'clear-target-date': true, 'target-date': '2026-06-01', description: '@unread.md' },
				readOnly: false,
				readText,
			}),
		).rejects.toThrow('--clear-target-date cannot be combined with --target-date');
		await expect(
			linearOperation('project-update update').prepare({
				args: ['upd-1'],
				options: { yes: true },
				readOnly: false,
				readText,
			}),
		).rejects.toThrow('requires at least one change');

		expect(readText).not.toHaveBeenCalled();
	});

	test('supports zero-network redacted --dry-run preview on all write and high-risk commands', async () => {
		const readText = vi.fn(async () => 'Top-secret markdown body');

		const createProj = await linearOperation('project create').prepare({
			args: ['Secret Project'],
			options: { team: ['team-secret'], description: '@desc.md', 'dry-run': true },
			readOnly: true,
			readText,
		});
		const createProjPreview = await createProj.local!({});
		expect(createProjPreview).toEqual({
			dryRun: true,
			operation: 'createProject',
			kind: 'mutation',
			risk: 'write',
			endpoint: DefaultLinearBaseUrl,
			query: expect.stringContaining('mutation LinearProjectCreate'),
			variables: {
				input: {
					name: '<redacted>',
					teamIds: '<redacted>',
					description: '<redacted>',
				},
			},
		});
		expect(JSON.stringify(createProjPreview)).not.toContain('Secret');
		expect(JSON.stringify(createProjPreview)).not.toContain('Top-secret');
		expect(JSON.stringify(createProjPreview)).not.toContain('team-secret');

		// Update dry-run preserves explicit null clears while redacting identifiers.
		const updateProj = await linearOperation('project update').prepare({
			args: ['proj-secret'],
			options: { 'clear-lead': true, 'clear-target-date': true, 'dry-run': true },
			readOnly: true,
			readText,
		});
		expect(await updateProj.local!({})).toMatchObject({
			dryRun: true,
			operation: 'updateProject',
			risk: 'write',
			variables: {
				id: '<redacted>',
				input: { leadId: null, targetDate: null },
			},
		});

		// High-risk archive/unarchive/delete dry-run works without --yes / --confirm-high-risk on read-only service.
		for (const [cmd, op] of [
			['project archive', 'archiveProject'],
			['project unarchive', 'unarchiveProject'],
			['project delete', 'deleteProject'],
			['project-update archive', 'archiveProjectUpdate'],
			['milestone delete', 'deleteMilestone'],
		] as const) {
			const prepared = await linearOperation(cmd).prepare({
				args: ['secret-entity-id'],
				options: { 'dry-run': true },
				readOnly: true,
				readText,
			});
			const preview = await prepared.local!({});
			expect(preview).toMatchObject({
				dryRun: true,
				operation: op,
				kind: 'mutation',
				risk: 'high-risk-write',
			});
			expect(JSON.stringify(preview)).not.toContain('secret-entity-id');
		}
	});

	test('supports --page-all and exits with code 3 when paginated lists remain truncated', async () => {
		const fixture = createLinearCliFixture({ readOnly: true });
		fixture.client.searchProjects
			.mockResolvedValueOnce({ nodes: [project], pageInfo: { hasNextPage: true, endCursor: 'cur-1' } } as never)
			.mockResolvedValueOnce({
				nodes: [{ ...project, id: 'project-2', name: 'Beta' }],
				pageInfo: { hasNextPage: false, endCursor: null },
			} as never);
		const runAll = await linearOperation('project search').prepare({
			args: ['Alpha'],
			options: { 'page-all': true, 'page-limit': '5' },
			readOnly: true,
			readText: async (v) => v,
		});
		const collected = (await runAll(fixture.client, {})) as { nodes: unknown[]; pageInfo: { hasNextPage: boolean } };
		expect(collected.nodes).toHaveLength(2);
		expect(collected.pageInfo.hasNextPage).toBe(false);
		expect(fixture.client.searchProjects).toHaveBeenCalledTimes(2);

		// End-to-end CLI exit 3 check through createServiceCliCommand for single page with remaining results.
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
		for (const [argv, method] of [
			[['linear', 'project', 'status', 'list'], 'listProjectStatuses'],
			[['linear', 'project', 'label', 'list'], 'listProjectLabels'],
			[['linear', 'project-update', 'list'], 'listProjectUpdates'],
			[['linear', 'milestone', 'list', 'project-1'], 'listMilestones'],
		] as const) {
			fixture.client[method].mockResolvedValueOnce({
				nodes: [],
				pageInfo: { hasNextPage: true, endCursor: 'next-cur' },
			} as never);
			const ctx: CliContext = { stdout: vi.fn(), stderr: vi.fn(), signal: new AbortController().signal };
			const outcome = await cli.execute([...argv], ctx);
			expect(outcome?.exitCode, argv.join(' ')).toBe(SERVICE_CLI_EXIT_MORE_RESULTS);
			expect(notice).toHaveBeenLastCalledWith(expect.stringContaining('--after next-cur'), ctx);
		}
	});

	test('never retries project, project-update, or milestone mutations on HTTP 500 or 429', async () => {
		const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response('Server error', { status: 500 }));
		const sleep = vi.fn(async () => undefined);
		const service = await createLinearService(connection({ apiKey: 'example-key', readOnly: false, maxRetries: 3 }), {
			fetch,
			sleep,
		});
		try {
			await expect(service.createProject({ name: 'P', teamIds: ['t-1'] })).rejects.toMatchObject({
				code: LinearServiceErrorCodes.OperationFailed,
			});
			expect(fetch).toHaveBeenCalledTimes(1);

			fetch.mockClear();
			fetch.mockResolvedValueOnce(new Response('Too many requests', { status: 429 }));
			await expect(service.deleteMilestone({ id: 'ms-1' })).rejects.toMatchObject({
				code: LinearServiceErrorCodes.RateLimited,
			});
			expect(fetch).toHaveBeenCalledTimes(1);

			fetch.mockClear();
			fetch.mockResolvedValueOnce(new Response('Server error', { status: 503 }));
			await expect(service.archiveProjectUpdate({ id: 'upd-1' })).rejects.toMatchObject({
				code: LinearServiceErrorCodes.OperationFailed,
			});
			expect(fetch).toHaveBeenCalledTimes(1);
			expect(sleep).not.toHaveBeenCalled();
		} finally {
			await service.close();
		}
	});

	test('resolveMilestoneId uses canonical listMilestones and rejects missing project, ambiguity, and truncation', async () => {
		const projectUuid = '44444444-4444-4444-8444-444444444441';
		const msUuid1 = '88888888-8888-4888-8888-888888888881';
		const msUuid2 = '88888888-8888-4888-8888-888888888882';
		const listProject = vi.fn(async () => ({
			nodes: [{ ...project, id: projectUuid, name: 'Alpha', slugId: 'alpha' }],
			pageInfo,
		}));
		const listMilestones = vi.fn(async () => ({
			nodes: [{ ...milestone, id: msUuid1, name: 'GA Release' }],
			pageInfo: pageInfo as { hasNextPage: boolean; endCursor: string | null },
		}));

		// Resolves by project name + milestone name.
		await expect(resolveMilestoneId({ listProject, listMilestones }, 'Alpha', 'ga release')).resolves.toBe(msUuid1);
		expect(listMilestones).toHaveBeenCalledWith({ first: 100, projectId: projectUuid }, { signal: undefined });

		// Missing project context fails fast without calling listMilestones.
		listMilestones.mockClear();
		await expect(resolveMilestoneId({ listProject, listMilestones }, undefined, 'GA Release')).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ValidationFailed,
		});
		expect(listMilestones).not.toHaveBeenCalled();

		// Ambiguous names are strictly rejected.
		listMilestones.mockResolvedValueOnce({
			nodes: [
				{ ...milestone, id: msUuid1, name: 'GA Release' },
				{ ...milestone, id: msUuid2, name: 'ga release' },
			],
			pageInfo,
		});
		await expect(resolveMilestoneId({ listProject, listMilestones }, projectUuid, 'GA Release')).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ValidationFailed,
		});

		// Truncated pagination is strictly rejected even when an earlier page matched.
		listMilestones.mockResolvedValueOnce({
			nodes: [{ ...milestone, id: msUuid1, name: 'GA Release' }],
			pageInfo: { hasNextPage: true, endCursor: 'cur-1' },
		});
		await expect(
			resolveMilestoneId({ listProject, listMilestones }, projectUuid, 'GA Release', { maxPages: 1 }),
		).rejects.toMatchObject({
			code: LinearServiceErrorCodes.OperationFailed,
		});
	});

	test('renders table rows and output kinds for all P1-a commands', () => {
		expect(linearCliOutputKind('project status list')).toBe('projectStatuses');
		expect(linearCliOutputKind('project label list')).toBe('projectLabels');
		expect(linearCliOutputKind('project-update list')).toBe('projectUpdates');
		expect(linearCliOutputKind('project-update get')).toBe('projectUpdate');
		expect(linearCliOutputKind('project archive')).toBe('entityArchiveResult');
		expect(linearCliOutputKind('milestone list')).toBe('milestones');
		expect(linearCliOutputKind('milestone delete')).toBe('deleteResult');

		expect(linearCliTable('projectLabels')({ nodes: [projectLabel], pageInfo }).rows[0]).toEqual([
			'Q4',
			'#5e6ad2',
			false,
			'Roadmap',
			'Fourth quarter',
			'plabel-1',
		]);
		expect(linearCliTable('projectUpdate')(projectUpdate).rows[0]?.slice(0, 3)).toEqual([
			'onTrack',
			'Example Project',
			viewer.name,
		]);
		expect(linearCliTable('entityArchiveResult')({ success: true, entity: project }).rows[0]).toEqual([
			true,
			project.id,
			project.name,
		]);
		expect(linearCliTable('milestone')(milestone).rows[0]?.slice(0, 5)).toEqual([
			'GA Release',
			'next',
			0.5,
			'2026-06-01',
			'Example Project',
		]);
	});
});
