import { DefaultLinearBaseUrl, LinearServiceError, LinearServiceErrorCodes } from '@wener/client/linear';
import type { ServiceCliInvoke } from '../../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../../client';
import type { ILinearService, LinearAdapter } from '../../ILinearService';
import { createLinearService } from '../../server';

const refusal = (what: string) =>
	new LinearServiceError(LinearServiceErrorCodes.InvalidConfig, `A Linear preview must not ${what}`);

export const refusedFetch: typeof globalThis.fetch = async () => {
	throw refusal('send a request');
};

export const refusedGetEnv = (_name: string): string | undefined => {
	throw refusal('read the environment');
};

function createRefusedAdapter(): LinearAdapter {
	const fail = async (): Promise<never> => {
		throw refusal('send a request');
	};
	const close = async () => {};
	return new Proxy(
		{
			close,
			[Symbol.asyncDispose]: close,
		} as unknown as LinearAdapter,
		{
			get(target, prop, receiver) {
				if (prop === 'then') return undefined;
				if (Reflect.has(target, prop)) return Reflect.get(target, prop, receiver);
				return fail;
			},
		},
	);
}

/**
 * In-process preview service behind every typed write command's `--dry-run`:
 * uses the real contract validation and service preview handlers on a `readOnly: true` service
 * with refused `fetch`, refused adapter, and zero environment/credential lookups.
 */
export async function linearLocalPreview(baseUrl: string = DefaultLinearBaseUrl): Promise<ILinearService> {
	return createLinearService(
		{
			type: 'linear',
			api: 'linear',
			baseUrl,
			readOnly: true,
			apiKey: 'linear-preview-placeholder',
			requestTimeoutMs: 30_000,
			maxResponseBytes: 8 * 1024 * 1024,
			maxRetries: 0,
			maxRetryDelayMs: 0,
		},
		{
			fetch: refusedFetch,
			createAdapter: () => createRefusedAdapter(),
		},
	);
}

/** Run a preview against a fresh local preview service, closing it afterwards. */
export async function withLinearLocalPreview<T>(
	run: (service: ILinearService) => Promise<T>,
	baseUrl?: string,
): Promise<T> {
	const service = await linearLocalPreview(baseUrl);
	try {
		return await run(service);
	} finally {
		await service.close();
	}
}

/**
 * Prepared local preview invocation: hosts execute `local` directly without constructing a runtime,
 * reading credentials, or calling the network. Direct test/programmatic invocation with a client runs
 * the same local preview and ignores the passed client.
 */
export function linearLocalPreviewInvoke(
	run: (service: ILinearService, options: { signal?: AbortSignal }) => Promise<unknown>,
	baseUrl?: string,
): ServiceCliInvoke<LinearServiceClient> {
	const local = (options: { signal?: AbortSignal }) =>
		withLinearLocalPreview((service) => run(service, options), baseUrl);
	return Object.assign((_client: LinearServiceClient, options: { signal?: AbortSignal }) => local(options), { local });
}
