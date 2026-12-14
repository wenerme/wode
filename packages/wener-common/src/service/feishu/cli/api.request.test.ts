import { describe, expect, it, vi } from 'vitest';
import type { ServiceCliInputContext } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import type { IFeishuService } from '../IFeishuService';
import { FeishuCliDefinition } from './commands';

const context = (args: string[] = [], options: ServiceCliInputContext['options'] = {}) => ({
	args,
	options,
	readText: vi.fn(async (value: string) => value),
});

describe('Feishu api request command', () => {
	const request = () =>
		FeishuCliDefinition.commands.find((entry) => entry.group === 'api' && entry.name === 'request')!;

	it('requires a method and path for api request', async () => {
		const confirmed = { yes: true, 'confirm-high-risk': true };
		await expect(request().prepare(context([], confirmed))).rejects.toThrow('Method must be');
		await expect(request().prepare(context(['GET'], confirmed))).rejects.toThrow('path is required');
	});

	it('grades api request by method: GET and HEAD need --yes, other methods also --confirm-high-risk', async () => {
		const readText = vi.fn(async (value: string) => value);
		for (const method of ['GET', 'head']) {
			await expect(request().prepare(context([method, 'im/v1/messages']))).rejects.toThrow('requires --yes');
			await expect(request().prepare(context([method, 'im/v1/messages'], { yes: true }))).resolves.toBeTypeOf(
				'function',
			);
		}
		for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
			const ctx = { args: [method, 'im/v1/messages'], options: { yes: true, data: '@body.json' }, readText };
			await expect(request().prepare(ctx)).rejects.toThrow('requires --confirm-high-risk');
		}
		// The confirmation is checked before --data is read.
		expect(readText).not.toHaveBeenCalled();
		const readOnly = { args: ['GET', 'im/v1/messages'], options: { yes: true }, readText, readOnly: true };
		await expect(Promise.resolve().then(() => request().prepare(readOnly))).rejects.toThrow('read-only');
		expect(request().mutating).toBe(true);
	});

	it('calls request with a parsed JSON body and query', async () => {
		const client = { request: vi.fn(async () => ({ code: 0 })) } as unknown as IFeishuService;
		const run = await request().prepare(
			context(['post', 'im/v1/messages'], {
				data: '{"receive_id":"ou_1"}',
				query: ['receive_id_type=open_id'],
				yes: true,
				'confirm-high-risk': true,
			}),
		);
		await run(client, {});
		expect(client.request).toHaveBeenCalledWith(
			{
				path: 'im/v1/messages',
				method: 'POST',
				params: { receive_id_type: 'open_id' },
				body: { receive_id: 'ou_1' },
			},
			{},
		);
	});

	it('rejects an invalid JSON body', async () => {
		const invalid = context(['POST', 'im/v1/messages'], { data: 'not json', yes: true, 'confirm-high-risk': true });
		await expect(request().prepare(invalid)).rejects.toThrow('valid JSON');
	});

	it('rejects an invalid method', async () => {
		await expect(
			request().prepare(context(['FOO', 'im/v1/messages'], { yes: true, 'confirm-high-risk': true })),
		).rejects.toThrow(ServiceCliInputError);
	});
});
