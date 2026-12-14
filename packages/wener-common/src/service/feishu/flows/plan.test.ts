import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { fixtureService, lost, rejected } from './flows.fixture';
import { FeishuFlowError, FeishuFlowInputError, type FeishuPlan, feishuRunPlan, feishuStep } from './index';

const pin = feishuStep({
	tool: 'pinMessage',
	input: () => ({ messageId: 'om_1' }),
	produces: { name: 'pin_key', format: z.string().regex(/^om_[0-9]+$/u), read: () => 'om_2' },
});
const unpin = feishuStep({
	tool: 'unpinMessage',
	uses: ['pin_key'],
	input: (values) => ({ messageId: values.pin_key! }),
});
const TOOLS = ['pinMessage', 'unpinMessage', 'getMessage'] as const;

describe('Feishu flow plans without the CLI', () => {
	it('binds every step to the caller whoami names, or to an explicit principal without asking', async () => {
		const { service, calls } = fixtureService({ pinMessage: () => ({}), unpinMessage: () => ({ ok: true }) });
		const result = await feishuRunPlan(service, 'probe', [pin, unpin], TOOLS);
		expect(result).toEqual({
			ok: true,
			steps: [{ tool: 'pinMessage', produced: { pin_key: 'om_2' } }, { tool: 'unpinMessage' }],
		});
		expect(calls.map((call) => [call.tool, call.principal])).toEqual([
			['whoami', undefined],
			['pinMessage', 'cli_app:ou_owner'],
			['unpinMessage', 'cli_app:ou_owner'],
		]);
		calls.length = 0;
		await feishuRunPlan(service, 'probe', [pin, unpin], TOOLS, { principal: 'cli_app:ou_owner' });
		expect(calls.map((call) => call.tool)).toEqual(['pinMessage', 'unpinMessage']);
	});

	it('refuses a caller switched between steps before sending, and reports the first step as applied', async () => {
		let who = 'cli_app:ou_owner';
		const { service, calls } = fixtureService(
			{
				pinMessage: () => {
					who = 'cli_app:ou_other';
					return {};
				},
				unpinMessage: () => ({}),
			},
			() => who,
		);
		const error = await feishuRunPlan(service, 'probe', [pin, unpin], TOOLS).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(FeishuFlowError);
		expect((error as FeishuFlowError).report).toEqual({
			status: 'partial',
			steps: [
				{ tool: 'pinMessage', outcome: 'done', produced: { pin_key: 'om_2' } },
				{ tool: 'unpinMessage', outcome: 'not-sent' },
			],
		});
		expect(
			calls.filter((call) => call.tool === 'unpinMessage').every((call) => call.principal === 'cli_app:ou_owner'),
		).toBe(true);
	});

	it('says whether a failing step may have been applied, with the plan progress and detail', async () => {
		const plan = (): FeishuPlan => ({
			build: async () => [pin, unpin],
			preview: () => ({ steps: [pin, unpin] }),
			progress: (completed) => `${completed} done`,
			detail: (completed, values) => ({ completed, ...values }),
		});
		for (const [error, status] of [
			[rejected(), 'partial'],
			[lost(), 'unknown'],
		] as const) {
			const { service } = fixtureService({
				pinMessage: () => ({}),
				unpinMessage: () => {
					throw error;
				},
			});
			const failure = (await feishuRunPlan(service, 'probe', plan(), TOOLS).catch(
				(e: unknown) => e,
			)) as FeishuFlowError;
			expect(failure.report).toMatchObject({
				status,
				reason: '1 done',
				detail: { completed: 1, pin_key: 'om_2' },
				steps: [{ outcome: 'done' }, { outcome: status === 'unknown' ? 'unknown' : 'rejected' }],
			});
			// The cause's facts stay on the flow error.
			expect(failure.platformCode).toBe(error.platformCode);
		}
	});

	it('previews every step locally with placeholders and calls no whoami', async () => {
		const { service, calls } = fixtureService({});
		const result = await feishuRunPlan(service, 'probe', [pin, unpin], TOOLS, { dryRun: true });
		expect(result).toEqual({
			dryRun: true,
			requests: [{ tool: 'pinMessage' }, { tool: 'unpinMessage', uses: ['pin_key from step 1'] }],
		});
		expect(calls.map((call) => [call.tool, call.input.dryRun])).toEqual([
			['pinMessage', true],
			['unpinMessage', true],
		]);
	});

	it('refuses an undeclared tool or a planning write as a flow input error', async () => {
		const { service } = fixtureService({});
		await expect(feishuRunPlan(service, 'probe', [pin], ['getMessage'])).rejects.toBeInstanceOf(FeishuFlowInputError);
		const writes: FeishuPlan = {
			build: async (read) => {
				await read('pinMessage', { messageId: 'om_1' });
				return [];
			},
			preview: () => ({ steps: [] }),
		};
		await expect(feishuRunPlan(service, 'probe', writes, TOOLS)).rejects.toThrow(
			'Feishu probe planned an operation that was not checked',
		);
	});
});
