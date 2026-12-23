import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeCliServices } from '../../config';
import { createServiceProviderAdapter } from '../../runtime/createServiceProviderAdapter';
import { createServiceRuntime } from '../../runtime/createServiceRuntime';
import { ServiceProviderRegistry } from '../../runtime/ServiceProviderRegistry';
import { FeishuServiceProvider } from '../index';
import { feishuHandlers } from './index';

const original = { ...feishuHandlers };
afterEach(() => Object.assign(feishuHandlers, original));

function runtime() {
	const fetch = vi.fn(async () => Response.json({ code: 0, data: {} }));
	const getEnv = vi.fn(() => 'fixture');
	const services = normalizeCliServices([
		{ name: 'im', type: 'feishu', options: { appId: '${env.APP}', appSecret: '${env.SECRET}' } },
	]);
	const value = createServiceRuntime({
		context: { services },
		providers: new ServiceProviderRegistry([createServiceProviderAdapter(FeishuServiceProvider)]),
		fetch: fetch as unknown as typeof globalThis.fetch,
		getEnv,
	});
	const call = (input: unknown) => value.call({ params: { service: 'im' }, body: { toolName: 'pinMessage', input } });
	return { value, fetch, getEnv, call };
}

describe('Feishu preview control flow', () => {
	it('fails a preview whose handler swallows the planned-request signal, without sending', async () => {
		feishuHandlers.pinMessage = async (client, input, { call }) => {
			try {
				await client.im.pinMessage(input, call);
			} catch {
				// A handler that hides every error also hides the preview signal.
			}
			return {};
		};
		const test = runtime();
		await expect(test.call({ messageId: 'om_1', dryRun: true })).rejects.toThrow('interrupted its preview');
		expect(test.fetch).not.toHaveBeenCalled();
		expect(test.getEnv).not.toHaveBeenCalled();
		await test.value.close();
	});

	it('fails a preview whose handler plans no request', async () => {
		feishuHandlers.pinMessage = async () => ({});
		const test = runtime();
		await expect(test.call({ messageId: 'om_1', dryRun: true })).rejects.toThrow('planned no request');
		expect(test.fetch).not.toHaveBeenCalled();
		await test.value.close();
	});

	it('previews the unmodified handler', async () => {
		const test = runtime();
		await expect(test.call({ messageId: 'om_1', dryRun: true })).resolves.toEqual({
			dryRun: true,
			requests: [{ method: 'POST', path: '/open-apis/im/v1/pins', query: {}, body: { message_id: '<redacted>' } }],
		});
		expect(test.fetch).not.toHaveBeenCalled();
		await test.value.close();
	});
});
