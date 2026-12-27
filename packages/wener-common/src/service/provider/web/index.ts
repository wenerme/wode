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
} from '@wener/client/api/tools/adapter';
import type { WebFieldDiagnostic } from '@wener/client/api/tools/schema';
import { z } from 'zod';
import type { CliServiceConfig } from '../../config';
import { FetchOperations, FetchServiceCapability, type FetchRequest, type FetchResponse, type IFetchService } from '../../fetch';
import { getCallSignal, sanitizeFetchError, validateHttpUrl } from '../../fetch/fetch-utils';
import type { ServiceProviderDefinition } from '../../registry';
import { type ISearchService, type SearchRequest, type SearchResponse, SearchOperations } from '../../search';
import { SearchServiceCapability } from '../../search/ISearchService';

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
	search: { apiType: ApiType.DeepSeekWebSearch, encode: encodeDeepSeekWebSearch, decode: decodeDeepSeekWebSearch },
	fetch: { apiType: ApiType.DeepSeekWebFetch, encode: encodeDeepSeekWebFetch, decode: decodeDeepSeekWebFetch },
};
const bigmodel: WebToolsProfile = {
	name: 'bigmodel',
	origin: 'https://open.bigmodel.cn',
	search: { apiType: ApiType.BigModelWebSearch, encode: encodeBigModelWebSearch, decode: decodeBigModelWebSearch },
	fetch: { apiType: ApiType.BigModelReader, encode: encodeBigModelWebFetch, decode: decodeBigModelWebFetch },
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
		if (!endpoint || other || getDefaultServiceType(codec.apiType) !== serviceType || !endpoint.methods?.includes('POST')) {
			throw new Error('Invalid web service route declaration');
		}
		const url = new URL(endpoint.path.slice(1), base).href;
		return async (input: I, options: unknown): Promise<O> => {
			const signal = getCallSignal(options);
			signal?.throwIfAborted();
			const { body, diagnostics } = codec.encode(input);
			const deadline = timeout === undefined ? undefined : AbortSignal.timeout(timeout);
			const requestSignal = signal && deadline ? AbortSignal.any([signal, deadline]) : signal ?? deadline;
			try {
				const response = await emit(url, { method: 'POST', headers, body: JSON.stringify(body), signal: requestSignal, redirect: 'error' });
				requestSignal?.throwIfAborted();
				if (!response.ok) throw new Error('Unsuccessful web tool response');
				const data: unknown = await response.json();
				requestSignal?.throwIfAborted();
				if (data && typeof data === 'object' && Object.hasOwn(data, 'error')) throw new Error('Web tool error');
				return codec.decode(input, data, diagnostics);
			} catch (error) {
				signal?.throwIfAborted();
				sanitizeFetchError(deadline?.aborted ? deadline.reason : error, `${profile.name} web request aborted`, `${profile.name} web request failed`);
			}
		};
	}
	const search: ISearchService = { type: profile.name, readOnly: true, search: operation(profile.search, ServiceType.WebSearch) };
	const fetch: IFetchService = { type: profile.name, readOnly: true, fetch: operation(profile.fetch, ServiceType.WebFetch) };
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
			search: { ...SearchOperations.search, policy: { preflight: (input) => { profile.search.encode(input as SearchRequest); } } },
			fetch: { ...FetchOperations.fetch, policy: { preflight: (input) => { profile.fetch.encode(input as FetchRequest); } } },
		},
		create({ config, fetch }) {
			return createWebTools(profile, { ...configOptions(config, profile.name), fetch });
		},
	};
}

export const DeepSeekWebServiceProvider = provider(deepseek);
export const BigModelWebServiceProvider = provider(bigmodel);
