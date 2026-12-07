import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';
import { type FeishuServiceErrorCode, FeishuServiceError, FeishuServiceErrorCodes } from '../../errors';
import type { IFeishuService } from '../../IFeishuService';
import { feishuCallOutcome } from '../../flows/report';
import { context } from './command.fixture';
import { type FeishuFollow, type FeishuPlan, FeishuUnfinalizedError, feishuCommand, feishuStep } from './index';

describe('Feishu multi-step flows', () => {
	it('refuses pagination and follow-up on a multi-step command', () => {
		const follow: FeishuFollow = {
			tool: 'getDriveTask',
			input: () => undefined,
			state: () => 'done',
			hint: (id) => id,
			intervalMs: 1,
			maxIntervalMs: 1,
			attempts: 1,
		};
		const flow = { name: 'probe', description: 'Probe', steps: () => [] };
		// The types refuse these on a flow; a JavaScript caller is refused at run time.
		expect(() => feishuCommand('pinMessage', { ...flow, pagination: {} } as never)).toThrow('multi-step command');
		expect(() => feishuCommand('pinMessage', { ...flow, follow } as never)).toThrow('multi-step command');
	});

	it('stops a flow whose step hands on a value outside its format, with a fixed message', async () => {
		const flow = feishuCommand(['pinMessage', 'unpinMessage'], {
			name: 'probe',
			description: 'Probe',
			steps: () => [
				feishuStep({
					tool: 'pinMessage',
					input: () => ({ messageId: 'om_1' }),
					produces: { name: 'pin_key', format: z.string().regex(/^pin_[a-z]+$/u), read: () => 'pin_<private>' },
				}),
				feishuStep({ tool: 'unpinMessage', uses: ['pin_key'], input: (values) => ({ messageId: values.pin_key! }) }),
			],
		});
		const client = {
			whoami: vi.fn(async () => ({ principal: 'cli_app:cli_app' })),
			pinMessage: vi.fn(async () => ({})),
			unpinMessage: vi.fn(async () => ({})),
		} as unknown as IFeishuService;
		const run = await flow.prepare(context([], { yes: true, 'confirm-high-risk': true }));
		const failure = run(client, {});
		await expect(failure).rejects.toThrow(
			'Feishu probe failed at step 1 of 2 (pinMessage): the step returned an invalid result',
		);
		await expect(failure).rejects.not.toThrow('private');
		expect(client.pinMessage).toHaveBeenCalledWith(
			{ messageId: 'om_1' },
			{ signal: undefined, context: { principal: 'cli_app:cli_app' } },
		);
		expect(client.unpinMessage).not.toHaveBeenCalled();
	});

	it('classifies a failed call by what it means for the remote state', () => {
		const error = (message: string, code: FeishuServiceErrorCode = FeishuServiceErrorCodes.OperationFailed) =>
			new FeishuServiceError(code, message);
		expect(feishuCallOutcome(error('Feishu OpenAPI request failed (HTTP 400, code=1770001)'))).toBe('rejected');
		expect(feishuCallOutcome(error('Feishu OpenAPI request failed (code=99991400, log_id=abc)'))).toBe('rejected');
		expect(feishuCallOutcome(error('Feishu OpenAPI request failed (HTTP 503, code=1770000)'))).toBe('unknown');
		expect(feishuCallOutcome(error('Feishu request timed out'))).toBe('unknown');
		expect(feishuCallOutcome(error('Invalid Feishu service response'))).toBe('unknown');
		expect(feishuCallOutcome(new Error('fetch failed'))).toBe('unknown');
		expect(feishuCallOutcome(error('x', FeishuServiceErrorCodes.PrincipalMismatch))).toBe('not-sent');
		expect(feishuCallOutcome(error('x', FeishuServiceErrorCodes.InvalidInput))).toBe('not-sent');
		// Structured fields decide in process; the message is not consulted when they are present.
		const structured = (detail: { status?: number; platformCode?: number }) =>
			new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Feishu OpenAPI request failed', detail);
		expect(feishuCallOutcome(structured({ status: 200, platformCode: 1770001 }))).toBe('rejected');
		expect(feishuCallOutcome(structured({ platformCode: 99991400 }))).toBe('rejected');
		expect(feishuCallOutcome(structured({ status: 502, platformCode: 1 }))).toBe('unknown');
		expect(feishuCallOutcome(structured({ status: 200 }))).toBe('unknown');
		expect(
			feishuCallOutcome(
				new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'failed (code=1)', { status: 500 }),
			),
		).toBe('unknown');
		// A service closed before dispatch refused it; closing one aborts in-flight work, which may have applied.
		expect(
			feishuCallOutcome(
				new FeishuServiceError(FeishuServiceErrorCodes.Closed, 'Feishu service is closed', { dispatched: false }),
			),
		).toBe('not-sent');
		expect(feishuCallOutcome(error('Feishu service is closed', FeishuServiceErrorCodes.Closed))).toBe('unknown');
	});

	it('keeps the upstream status and code as structured fields through a local runtime', async () => {
		const { routeHarness } = await import('../routes.fixture');
		const { createFeishuServiceToolClient } = await import('../client');
		const test = routeHarness({
			'POST im/v1/pins': () => Response.json({ code: 230002, msg: 'x' }, { status: 400 }),
		});
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: false });
		const error = await client.pinMessage({ messageId: 'om_1' }).catch((failure: unknown) => failure);
		expect(error).toMatchObject({ status: 400, platformCode: 230002 });
		expect(feishuCallOutcome(error)).toBe('rejected');
		await client.close();
		const closed = await client.pinMessage({ messageId: 'om_1' }).catch((failure: unknown) => failure);
		expect(closed).toMatchObject({ code: FeishuServiceErrorCodes.Closed, dispatched: false });
		expect(feishuCallOutcome(closed)).toBe('not-sent');
		await test.runtime.close();
	});

	it('says a later step may have been applied when its result is unknown, and not when it was refused', async () => {
		const flow = (check?: () => Promise<void>) =>
			feishuCommand(['pinMessage', 'unpinMessage'], {
				name: 'probe',
				description: 'Probe',
				steps: () => [
					feishuStep({
						tool: 'pinMessage',
						input: () => ({ messageId: 'om_1' }),
						produces: { name: 'pin_key', format: z.string(), read: () => 'pin_ok' },
					}),
					feishuStep({
						tool: 'unpinMessage',
						uses: ['pin_key'],
						input: () => ({ messageId: 'om_1' }),
						...(check ? { check } : {}),
					}),
				],
			});
		const run = async (failure: Error, check?: () => Promise<void>) => {
			const client = {
				whoami: vi.fn(async () => ({ principal: 'cli_app:cli_app' })),
				pinMessage: vi.fn(async () => ({})),
				unpinMessage: vi.fn(async () => {
					throw failure;
				}),
			} as unknown as IFeishuService;
			const prepared = await flow(check).prepare(context([], { yes: true, 'confirm-high-risk': true }));
			return prepared(client, {}).catch((error: Error) => ({ message: error.message, client }));
		};
		const timeout = new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Feishu request timed out');
		expect(await run(timeout)).toMatchObject({
			message:
				'Feishu probe could not confirm step 2 of 2 (unpinMessage) after earlier steps produced pin_key pin_ok: ' +
				'Feishu request timed out; it may have been applied, check before rerunning',
		});
		const refused = new FeishuServiceError(
			FeishuServiceErrorCodes.OperationFailed,
			'Feishu OpenAPI request failed (code=230002)',
		);
		expect(await run(refused)).toMatchObject({
			message:
				'Feishu probe failed at step 2 of 2 (unpinMessage) after earlier steps produced pin_key pin_ok: ' +
				'Feishu OpenAPI request failed (code=230002)',
		});
		// A check that stops the step means nothing was sent, whatever its message.
		const checked = (await run(timeout, async () => {
			throw timeout;
		})) as { message: string; client: { unpinMessage: ReturnType<typeof vi.fn> } };
		expect(checked.message).toContain('failed at step 2 of 2');
		expect(checked.client.unpinMessage).not.toHaveBeenCalled();
	});

	it('finalizes only after every step is confirmed, and reports a failed or skipped finalize as done remotely', async () => {
		const finalize = { run: vi.fn(async () => ({ finalized: true })), skipped: vi.fn() };
		finalize.skipped.mockImplementation((done: { steps: number }, reason: string) => ({
			reason: `${done.steps} step(s) done, the local step was not (${reason})`,
		}));
		const plan = (steps: number): FeishuPlan => ({
			build: async () =>
				Array.from({ length: steps }, (_, index) =>
					feishuStep({
						tool: index ? 'unpinMessage' : 'pinMessage',
						input: () => ({ messageId: 'om_1' }),
						produces: { name: 'revision', format: z.string(), read: () => String(index + 1) },
					}),
				),
			preview: () => ({ steps: [] }),
			finalize,
		});
		const flow = (steps: number) =>
			feishuCommand(['pinMessage', 'unpinMessage'], { name: 'probe', description: 'Probe', steps: () => plan(steps) });
		const client = (unpin: () => Promise<unknown> = async () => ({ id: 'unpinned' })) =>
			({
				whoami: vi.fn(async () => ({ principal: 'cli_app:cli_app' })),
				pinMessage: vi.fn(async () => ({ id: 'pinned' })),
				unpinMessage: vi.fn(unpin),
			}) as unknown as IFeishuService;
		const confirm = { yes: true, 'confirm-high-risk': true };
		const run = async (steps: number, target: IFeishuService, signal?: AbortSignal) =>
			(await flow(steps).prepare(context([], confirm)))(target, { signal });
		// Its answer is the result; it sees how many steps ran, their output and values.
		expect(await run(2, client())).toEqual({ finalized: true });
		expect(finalize.run).toHaveBeenLastCalledWith({
			steps: 2,
			output: {
				id: 'unpinned',
				steps: [
					{ tool: 'pinMessage', produced: { revision: '1' } },
					{ tool: 'unpinMessage', produced: { revision: '2' } },
				],
			},
			values: { revision: '2' },
		});
		// Nothing to write: it runs alone.
		expect(await run(0, client())).toEqual({ finalized: true });
		expect(finalize.run).toHaveBeenLastCalledWith({ steps: 0, values: {} });
		// A failed step never reaches it.
		finalize.run.mockClear();
		await expect(
			run(
				2,
				client(async () => {
					throw new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Feishu request timed out');
				}),
			),
		).rejects.toThrow('could not confirm step 2 of 2');
		expect(finalize.run).not.toHaveBeenCalled();
		// It failed: the steps still succeeded, and the report is the result, with a safe reason.
		finalize.run.mockImplementationOnce(async () => {
			throw new Error('private local detail');
		});
		expect(await run(2, client())).toEqual({
			reason: '2 step(s) done, the local step was not (the local step failed)',
		});
		finalize.run.mockImplementationOnce(async () => {
			throw new FeishuServiceError(FeishuServiceErrorCodes.InvalidInput, 'Cannot write the file');
		});
		expect(await run(2, client())).toEqual({
			reason: '2 step(s) done, the local step was not (Cannot write the file)',
		});
		// Cancelled once the steps are done: it does not run, and the error carries the report.
		finalize.run.mockClear();
		const controller = new AbortController();
		const cancelled = await run(
			2,
			client(async () => {
				controller.abort(new Error('stopped'));
				return { id: 'unpinned' };
			}),
			controller.signal,
		).catch((error: unknown) => error);
		expect(cancelled).toBeInstanceOf(FeishuUnfinalizedError);
		expect(cancelled).toMatchObject({
			message: '2 step(s) done, the local step was not (the command was cancelled)',
			report: { reason: '2 step(s) done, the local step was not (the command was cancelled)' },
			cancellation: controller.signal.reason,
		});
		expect(finalize.run).not.toHaveBeenCalled();
		// Cancelled with nothing written: a plain cancellation.
		const idle = new AbortController();
		idle.abort(new Error('stopped early'));
		await expect(run(0, client(), idle.signal)).rejects.toThrow('stopped early');
		expect(finalize.run).not.toHaveBeenCalled();
	});

	it('still refuses a plan with no steps when it does not finalize', async () => {
		const flow = feishuCommand(['pinMessage'], {
			name: 'probe',
			description: 'Probe',
			steps: () => ({ build: async () => [], preview: () => ({ steps: [] }) }),
		});
		const client = { whoami: vi.fn(async () => ({ principal: 'cli_app:cli_app' })) } as unknown as IFeishuService;
		const prepared = await flow.prepare(context([], { yes: true }));
		await expect(prepared(client, {})).rejects.toThrow('Feishu probe planned an operation that was not checked');
	});
});
