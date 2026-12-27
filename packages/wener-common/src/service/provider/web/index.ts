import { ApiType, getApiEndpointDefs, getDefaultServiceType, ServiceType } from '@wener/client/api/schema';
import {
	decodeBigModelWebFetch,
	decodeBigModelWebSearch,
	decodeDeepSeekWebFetch,
	decodeDeepSeekWebSearch,
	encodeBigModelWebFetch,
	encodeBigModelWebSearch,
	encodeDeepSeekWebFetch,
	encodeDeepSeekWebSearch,
	snapshotWebFetchRequest,
	snapshotWebSearchRequest,
} from '@wener/client/api/tools/adapter';
import type { WebFieldDiagnostic } from '@wener/client/api/tools/schema';
import { z } from 'zod';
import type { CliServiceConfig } from '../../config';
import { type FetchRequest, type FetchResponse, FetchServiceCapability, type IFetchService } from '../../fetch';
import { getCallSignal, sanitizeFetchError, validateHttpUrl } from '../../fetch/fetch-utils';
import { defineFetchOperation } from '../../fetch/operations';
import type { ServiceProviderDefinition } from '../../registry';
import type { ISearchService, SearchRequest, SearchResponse } from '../../search';
import { SearchServiceCapability } from '../../search/ISearchService';
import { defineSearchOperation } from '../../search/operations';

const optionsSchema = z.strictObject({
	apiKey: z.string().trim().min(1).optional().describe('Bearer API key; can be an environment reference.'),
	timeout: z.number().int().min(1).max(2_147_483_647).optional().describe('Request timeout in milliseconds.'),
});

export interface WebToolsServiceOptions {
	apiKey?: string;
	baseUrl?: string;
	headers?: HeadersInit;
	timeout?: number;
	fetch?: typeof globalThis.fetch;
}

interface Codec<I, O> {
	apiType: ApiType;
	snapshot(input: unknown): I;
	encode(input: I): { body: object; diagnostics: WebFieldDiagnostic[] };
	decode(input: I, data: unknown, diagnostics: WebFieldDiagnostic[]): O;
}

interface WebToolsProfile {
	name: string;
	origin: string;
	search: Codec<SearchRequest, SearchResponse>;
	fetch: Codec<FetchRequest, FetchResponse>;
}

const deepseek: WebToolsProfile = {
	name: 'deepseek',
	origin: 'https://api.deepseek.com',
	search: {
		apiType: ApiType.DeepSeekWebSearch,
		snapshot: snapshotWebSearchRequest,
		encode: encodeDeepSeekWebSearch,
		decode: decodeDeepSeekWebSearch,
	},
	fetch: {
		apiType: ApiType.DeepSeekWebFetch,
		snapshot: snapshotWebFetchRequest,
		encode: encodeDeepSeekWebFetch,
		decode: decodeDeepSeekWebFetch,
	},
};
const bigmodel: WebToolsProfile = {
	name: 'bigmodel',
	origin: 'https://open.bigmodel.cn',
	search: {
		apiType: ApiType.BigModelWebSearch,
		snapshot: snapshotWebSearchRequest,
		encode: encodeBigModelWebSearch,
		decode: decodeBigModelWebSearch,
	},
	fetch: {
		apiType: ApiType.BigModelReader,
		snapshot: snapshotWebFetchRequest,
		encode: encodeBigModelWebFetch,
		decode: decodeBigModelWebFetch,
	},
};

function createWebTools(profile: WebToolsProfile, options: WebToolsServiceOptions) {
	const { emit, base, headers, timeout } = (() => {
		try {
			const { apiKey, timeout } = optionsSchema.parse({ apiKey: options.apiKey, timeout: options.timeout });
			const headers = new Headers(options.headers);
			if (apiKey !== undefined) headers.set('authorization', `Bearer ${apiKey}`);
			if (!headers.get('authorization')) throw new Error();
			headers.set('content-type', 'application/json');
			headers.set('accept', 'application/json');
			const base = new URL(validateHttpUrl(options.baseUrl ?? profile.origin));
			if (base.search || base.hash) throw new Error();
			if (!base.pathname.endsWith('/')) base.pathname += '/';
			const emit = options.fetch ?? globalThis.fetch;
			if (typeof emit !== 'function') throw new Error();
			return { emit, base, headers, timeout };
		} catch {
			throw new TypeError(`Invalid ${profile.name} web service configuration`);
		}
	})();

	function operation<I, O>(codec: Codec<I, O>, serviceType: ServiceType) {
		const [endpoint, other] = getApiEndpointDefs(codec.apiType);
		if (
			!endpoint ||
			other ||
			getDefaultServiceType(codec.apiType) !== serviceType ||
			!endpoint.methods?.includes('POST')
		) {
			throw new Error('Invalid web service route declaration');
		}
		const url = new URL(endpoint.path.slice(1), base).href;
		return async (input: I, options: unknown): Promise<O> => {
			const signal = getCallSignal(options);
			signal?.throwIfAborted();
			const request = codec.snapshot(input);
			const { body, diagnostics } = codec.encode(request);
			const deadline = timeout === undefined ? undefined : AbortSignal.timeout(timeout);
			const requestSignal = signal && deadline ? AbortSignal.any([signal, deadline]) : (signal ?? deadline);
			const failure = `${profile.name} web request failed`;
			const fail = (error: unknown, source: 'transport' | 'http' = 'transport'): never => {
				signal?.throwIfAborted();
				return sanitizeFetchError(
					source === 'transport' && deadline?.aborted ? deadline.reason : error,
					`${profile.name} web request aborted`,
					failure,
				);
			};
			let response: Response;
			try {
				response = await emit(url, {
					method: 'POST',
					headers,
					body: JSON.stringify(body),
					signal: requestSignal,
					redirect: 'error',
				});
			} catch (error) {
				return fail(error);
			}
			if (!response.ok) {
				// Do not read a potentially unbounded error body or wait for cleanup before reporting HTTP failure.
				try {
					void response.body?.cancel().catch(() => {});
				} catch {
					// Cleanup never replaces the HTTP error.
				}
				return fail(new Error(failure), 'http');
			}
			try {
				requestSignal?.throwIfAborted();
				const data: unknown = await response.json();
				requestSignal?.throwIfAborted();
				if (data && typeof data === 'object' && Object.hasOwn(data, 'error')) throw new Error('Web tool error');
				return codec.decode(request, data, diagnostics);
			} catch (error) {
				return fail(error);
			}
		};
	}
	const search: ISearchService = {
		type: profile.name,
		readOnly: true,
		search: operation(profile.search, ServiceType.WebSearch),
	};
	const fetch: IFetchService = {
		type: profile.name,
		readOnly: true,
		fetch: operation(profile.fetch, ServiceType.WebFetch),
	};
	return { search, fetch };
}

export function createDeepSeekWebService(options: WebToolsServiceOptions) {
	return createWebTools(deepseek, options);
}

export function createBigModelWebService(options: WebToolsServiceOptions) {
	return createWebTools(bigmodel, options);
}

function configOptions(config: CliServiceConfig, provider: string): WebToolsServiceOptions {
	const options = optionsSchema.safeParse(config.options ?? {});
	if (!options.success) throw new TypeError(`Invalid ${provider} web service configuration`);
	return { ...options.data, baseUrl: config.baseUrl, headers: config.headers };
}

function provider(profile: WebToolsProfile): ServiceProviderDefinition<ISearchService | IFetchService> {
	return {
		name: profile.name,
		provides: [SearchServiceCapability, FetchServiceCapability],
		optionsSchema,
		operations: {
			search: defineSearchOperation({
				preflight: (input) => {
					profile.search.encode(input as SearchRequest);
				},
			}),
			fetch: defineFetchOperation({
				preflight: (input) => {
					profile.fetch.encode(input as FetchRequest);
				},
			}),
		},
		create({ config, fetch }) {
			return createWebTools(profile, { ...configOptions(config, profile.name), fetch });
		},
	};
}

export const DeepSeekWebServiceProvider = provider(deepseek);
export const BigModelWebServiceProvider = provider(bigmodel);
