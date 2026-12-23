import { z } from 'zod';
import { assertDryRunSupported, hasDryRunFlag } from './dryRun';
import {
	mergeServiceCallValue,
	SERVICE_IDENTITY_UNSUPPORTED,
	SERVICE_PRINCIPAL_UNSUPPORTED,
	type ServiceRuntimeClient,
	type ServiceSchema,
} from './types';

const schema = z.object({
	identities: z.array(z.string().min(1).max(64)).max(32).optional(),
	principalBinding: z.literal(true).optional(),
	service: z
		.object({
			id: z.string().optional(),
			name: z.string().optional(),
			provider: z.string().optional(),
			readOnly: z.boolean().optional(),
		})
		.optional(),
	tools: z.record(
		z.string(),
		z.object({
			title: z.string().optional(),
			description: z.string().optional(),
			inputSchema: z.record(z.string(), z.unknown()),
			outputSchema: z.record(z.string(), z.unknown()).optional(),
			annotations: z
				.object({
					readOnlyHint: z.boolean().optional(),
					destructiveHint: z.boolean().optional(),
					supportsDryRun: z.boolean().optional(),
					writeRisk: z.enum(['write', 'high-risk-write']).optional(),
				})
				.optional(),
		}),
	),
});

export function createHttpServiceRuntimeClient(options: {
	baseUrl: string;
	fetch?: typeof globalThis.fetch;
	headers?: HeadersInit;
}): ServiceRuntimeClient {
	const baseUrl = new URL(options.baseUrl.endsWith('/') ? options.baseUrl : `${options.baseUrl}/`);
	if (!['http:', 'https:'].includes(baseUrl.protocol)) throw new Error('Service URL must use HTTP or HTTPS');
	if (baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash)
		throw new Error('Service URL must not contain credentials, query or fragment; use headers for authentication');
	const fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
	const headers = new Headers(options.headers);
	headers.set('accept', 'application/json');
	async function request(service: string, operation: string, input: unknown, signal?: AbortSignal) {
		signal?.throwIfAborted();
		if (!service || service === '.' || service === '..') throw new Error('Invalid service selector');
		const requestHeaders = new Headers(headers);
		if (input !== undefined) requestHeaders.set('content-type', 'application/json');
		const response = await fetch(new URL(`service/${encodeURIComponent(service)}/${operation}`, baseUrl), {
			method: input === undefined ? 'GET' : 'POST',
			...(operation === 'call-bound' ? { redirect: 'error' as const } : {}),
			headers: requestHeaders,
			body: input === undefined ? undefined : JSON.stringify(input),
			signal,
		});
		if (!response.ok) throw new Error(`Service request failed (HTTP ${response.status})`);
		let value: unknown = null;
		if (response.status !== 204) {
			try {
				value = await response.json();
			} catch {
				signal?.throwIfAborted();
				throw new Error('Invalid service JSON response');
			}
		}
		signal?.throwIfAborted();
		return value;
	}
	return {
		async getSchema({ params }, callOptions) {
			return schema.parse(await request(params.service, 'schema', undefined, callOptions?.signal));
		},
		async call({ params, body }, callOptions) {
			const identity = mergeServiceCallValue('identity', callOptions?.identity, body.identity);
			const principal = mergeServiceCallValue('principal', callOptions?.principal, body.principal);
			const preview = hasDryRunFlag(body.input);
			if (identity !== undefined || principal !== undefined || preview) {
				// Discovery is a preflight; a different instance may handle the subsequent call.
				const metadata: ServiceSchema = schema.parse(
					await request(params.service, 'schema', undefined, callOptions?.signal),
				);
				if (identity !== undefined && !metadata.identities?.includes(identity))
					throw new Error(SERVICE_IDENTITY_UNSUPPORTED);
				if (principal !== undefined && metadata.principalBinding !== true)
					throw new Error(SERVICE_PRINCIPAL_UNSUPPORTED);
				if (preview) {
					const tool = Object.hasOwn(metadata.tools, body.toolName) ? metadata.tools[body.toolName] : undefined;
					assertDryRunSupported(tool?.annotations?.supportsDryRun, body.input);
				}
			}
			const payload = {
				...body,
				...(identity === undefined ? {} : { identity }),
				...(principal === undefined ? {} : { principal }),
			};
			return request(params.service, principal === undefined ? 'call' : 'call-bound', payload, callOptions?.signal);
		},
	};
}
