import { fileURLToPath } from 'node:url';
import { LinearServiceErrorCodes } from '@wener/client/linear';
import { build } from 'esbuild';
import { describe, expect, it, vi } from 'vitest';
import { createServiceProviderAdapter } from '../runtime/createServiceProviderAdapter';
import { connection, viewer } from './linear.fixture';
import { LinearServiceProvider } from './LinearServiceProvider';
import { createLinearService } from './server';

describe('Linear provider browser-safety and module boundaries', () => {
	it('keeps service/linear and LinearServiceProvider free of node:* and cli/ imports', async () => {
		const result = await build({
			entryPoints: [
				fileURLToPath(new URL('./index.ts', import.meta.url)),
				fileURLToPath(new URL('./LinearServiceProvider.ts', import.meta.url)),
			],
			bundle: true,
			write: false,
			outdir: 'out',
			platform: 'browser',
			format: 'esm',
			metafile: true,
			logLevel: 'silent',
		});
		const inputs = Object.keys(result.metafile!.inputs);
		expect(inputs.filter((path) => /(?:^|\/)cli(?:\/|\.ts$)|^node:/u.test(path))).toEqual([]);
	});

	it('allows reads on a read-only service and blocks every write before HTTP', async () => {
		const fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
			const body = JSON.parse(String(init?.body ?? '{}')) as { query: string };
			if (body.query.includes('viewer')) {
				return Response.json({ data: { viewer } });
			}
			throw new Error(`Unexpected query: ${body.query}`);
		});
		const service = await createLinearService(connection({ apiKey: 'example-key', readOnly: true }), { fetch });

		await expect(service.whoami()).resolves.toMatchObject({ id: viewer.id });
		const callsAfterRead = fetch.mock.calls.length;

		for (const run of [
			() => service.createIssue({ teamId: 't', title: 'New' }),
			() => service.deleteIssue({ id: 'issue-1' }),
			() => service.requestFileUpload({ contentType: 'text/plain', filename: 'a.txt', size: 1 }),
			() => service.createWebhook({ url: 'https://hooks.example.test/x', resourceTypes: ['Issue'] }),
			() => service.createTeam({ name: 'Platform' }),
			() => service.archiveWorkflowState({ id: 'state-1' }),
			() => service.executeWriteGraphql({ query: 'mutation { issueDelete(id: "x") { success } }' }),
		]) {
			await expect(run()).rejects.toMatchObject({ code: LinearServiceErrorCodes.ReadOnly });
		}
		expect(fetch.mock.calls.length).toBe(callsAfterRead);

		await service.close();
		await expect(service.whoami()).rejects.toMatchObject({ code: LinearServiceErrorCodes.Closed });
	});

	it('keeps provider registration/schema lazy and rejects invalid or read-only runtime wire calls before getEnv/fetch', async () => {
		const getEnv = vi.fn(() => 'example-secret');
		const fetch = vi.fn(async () => Response.json({ data: { viewer } }));
		const config = {
			provider: 'linear',
			readOnly: true,
			baseUrl: 'https://example.test/graphql',
			options: { apiKey: '${env.LINEAR_BOUNDARY_KEY}' },
		};
		const runtime = await createServiceProviderAdapter(LinearServiceProvider).create({
			name: 'linear-ro',
			config,
			context: { services: { 'linear-ro': config } },
			fetch,
			getEnv,
		});

		await runtime.getSchema();
		await expect(runtime.call('getIssue', { id: '' })).rejects.toThrow();
		await expect(runtime.call('deleteWebhook', { id: 'wh-1' })).rejects.toThrow(/read-only/i);
		expect(getEnv).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();

		await expect(runtime.call('whoami', {})).resolves.toMatchObject({ id: viewer.id });
		expect(getEnv).toHaveBeenCalledTimes(1);
		expect(fetch).toHaveBeenCalledTimes(1);
		await runtime.close?.();
	});

	it('physically aborts in-flight HTTP requests when cancelled or timed out', async () => {
		vi.useFakeTimers();
		try {
			let capturedSignal: AbortSignal | undefined;
			const fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
				return new Promise<Response>((_resolve, reject) => {
					capturedSignal = init?.signal ?? undefined;
					capturedSignal?.addEventListener('abort', () => reject(capturedSignal!.reason), { once: true });
				});
			});
			const service = await createLinearService(
				connection({ apiKey: 'example-key', readOnly: true, requestTimeoutMs: 1000, maxRetries: 0 }),
				{ fetch },
			);
			const pending = service.whoami();
			const settled = expect(pending).rejects.toMatchObject({ code: LinearServiceErrorCodes.OperationFailed });
			await vi.advanceTimersByTimeAsync(1100);
			await settled;
			expect(capturedSignal?.aborted).toBe(true);
			await service.close();
		} finally {
			vi.useRealTimers();
		}
	});
});
