import { ApiType } from './ApiType';
import type { ApiFamily } from './ApiTypeDef';

export const ApiHttpMethod = Object.freeze({
	GET: 'GET',
	POST: 'POST',
	PUT: 'PUT',
	PATCH: 'PATCH',
	DELETE: 'DELETE',
} as const);
export type ApiHttpMethod = (typeof ApiHttpMethod)[keyof typeof ApiHttpMethod];

export interface ApiEndpointDef {
	readonly type: ApiType;
	/** Canonical endpoint path. Dynamic parts use `{name}`; a standalone `{version}` segment may be omitted. */
	readonly path: string;
	readonly operation: string;
	readonly methods?: readonly ApiHttpMethod[];
	/** WebSocket endpoints use HTTP GET only for the upgrade handshake. */
	readonly transport?: 'websocket';
}

/** Explicit protocol context from the caller's configuration, not a destination or authorization rule. */
export interface ApiEndpointScope {
	readonly apiType?: ApiType;
	/** Restricts the scoped native routes; legacy compatibility paths can be restricted by apiType. */
	readonly family?: ApiFamily;
}

export interface ApiEndpoint {
	/** Normalized path without query or fragment. */
	readonly raw: string;
	readonly type: ApiType;
	readonly version: string;
	/** Path prefix before the version segment, without leading or trailing slash. */
	readonly prefix: string;
	readonly operation: string;
	/** Model identifier embedded in the endpoint path, when present. */
	readonly model: string;
	readonly transport?: ApiEndpointDef['transport'];
}

const versionPattern = /^v[0-9]+(?:[a-z]+[0-9]*)?$/;
const googleLivePath = '/ws/google.ai.generativelanguage.{version}.GenerativeService.';
const googleLiveOperations = ['BidiGenerateContent', 'BidiGenerateContentConstrained'] as const;

function endpoint(
	type: ApiType,
	path: string,
	operation: string,
	methods?: readonly ApiHttpMethod[],
	transport?: ApiEndpointDef['transport'],
): ApiEndpointDef {
	return Object.freeze({
		type,
		path,
		operation,
		...(methods ? { methods: Object.freeze([...methods]) } : {}),
		...(transport ? { transport } : {}),
	});
}

function scoped(
	type: ApiType,
	family: ApiFamily,
	path: string,
	operation: string,
	method: ApiHttpMethod,
	...origins: string[]
) {
	return { definition: endpoint(type, path, operation, [method]), family, origins, hosts: origins.map(originHost) };
}

// Native routes match a full path, never a compatibility suffix. An origin is identification evidence only.
function originHost(origin: string): string {
	return new URL(origin).hostname;
}
const arkOrigins = ['https://ark.cn-beijing.volces.com', 'https://ark.ap-southeast.bytepluses.com'];
const arkHosts = new Set(arkOrigins.map(originHost));
const klingOrigin = 'https://api-singapore.klingai.com';
const kimiOrigin = 'https://api.moonshot.cn';
const bigModelOrigin = 'https://open.bigmodel.cn';
const scopedEndpoints = [
	scoped(ApiType.DeepSeekWebSearch, 'deepseek', '/v1/tools/search', 'tools/search', 'POST', 'https://api.deepseek.com'),
	scoped(ApiType.DeepSeekWebFetch, 'deepseek', '/v1/tools/fetch', 'tools/fetch', 'POST', 'https://api.deepseek.com'),
	scoped(ApiType.KimiWebSearch, 'kimi', '/v1/tools/search', 'tools/search', 'POST', kimiOrigin),
	scoped(ApiType.KimiWebSearchPro, 'kimi', '/v1/tools/search_pro', 'tools/search_pro', 'POST', kimiOrigin),
	scoped(ApiType.KimiWebFetch, 'kimi', '/v1/tools/fetch', 'tools/fetch', 'POST', kimiOrigin),
	scoped(ApiType.BigModelWebSearch, 'bigmodel', '/api/paas/v4/web_search', 'web_search', 'POST', bigModelOrigin),
	scoped(ApiType.BigModelReader, 'bigmodel', '/api/paas/v4/reader', 'reader', 'POST', bigModelOrigin),
	scoped(ApiType.ExaSearch, 'exa', '/search', 'search', 'POST', 'https://api.exa.ai'),
	scoped(ApiType.ExaContents, 'exa', '/contents', 'contents', 'POST', 'https://api.exa.ai'),
	scoped(ApiType.JinaReader, 'jina', '/{url}', 'reader', 'GET', 'https://r.jina.ai'),
	scoped(ApiType.KlingTextToVideo, 'kling', '/text-to-video/kling-4.0', 'text-to-video', 'POST', klingOrigin),
	scoped(ApiType.KlingImageToVideo, 'kling', '/image-to-video/kling-4.0', 'image-to-video', 'POST', klingOrigin),
	scoped(ApiType.KlingTasks, 'kling', '/tasks', 'tasks', 'GET', klingOrigin),
	scoped(ApiType.ArkImageGeneration, 'ark', '/api/v3/images/generations', 'images/generations', 'POST', ...arkOrigins),
	scoped(
		ApiType.ArkVideoGeneration,
		'ark',
		'/api/v3/contents/generations/tasks',
		'contents/generations/tasks',
		'POST',
		...arkOrigins,
	),
	scoped(
		ApiType.ArkVideoTask,
		'ark',
		'/api/v3/contents/generations/tasks/{id}',
		'contents/generations/tasks/detail',
		'GET',
		...arkOrigins,
	),
];
const scopedDefs = new Set(scopedEndpoints.map(({ definition }) => definition));
const nativeHosts = new Set(scopedEndpoints.flatMap(({ hosts }) => hosts));

export const ApiEndpointDefs: readonly ApiEndpointDef[] = Object.freeze([
	endpoint(ApiType.OpenAIAgents, '/{version}/agents', 'agents', ['GET', 'POST']),
	endpoint(ApiType.OpenAIAgents, '/{version}/agents/sessions', 'agents/sessions', ['GET', 'POST']),
	endpoint(ApiType.OpenAIAgents, '/{version}/agents/sessions/{session_id}', 'agents/sessions/detail', [
		'GET',
		'POST',
		'DELETE',
	]),
	endpoint(ApiType.OpenAIAgents, '/{version}/agents/sessions/{session_id}/events', 'agents/sessions/events', [
		'GET',
		'POST',
	]),
	endpoint(
		ApiType.OpenAIAgents,
		'/{version}/agents/sessions/{session_id}/outcomes/{outcome_id}/evaluations',
		'agents/sessions/outcomes/evaluations',
		['GET'],
	),
	endpoint(
		ApiType.OpenAIAgents,
		'/{version}/agents/sessions/{session_id}/outcomes/{outcome_id}/evaluations/{evaluation_id}',
		'agents/sessions/outcomes/evaluations/detail',
		['GET'],
	),
	endpoint(ApiType.OpenAIAgents, '/{version}/agents/{agent_id}', 'agents/detail', ['GET', 'POST', 'DELETE']),
	endpoint(ApiType.OpenAIChatCompletions, '/{version}/chat/completions', 'chat/completions', [ApiHttpMethod.POST]),
	endpoint(ApiType.OpenAICompletions, '/{version}/completions', 'completions', [ApiHttpMethod.POST]),
	endpoint(ApiType.OpenAIResponses, '/{version}/responses', 'responses', [ApiHttpMethod.POST]),
	endpoint(ApiType.OpenAIResponseCompact, '/{version}/responses/compact', 'responses/compact', [ApiHttpMethod.POST]),
	endpoint(ApiType.OpenAIResponsesInputTokens, '/{version}/responses/input_tokens', 'responses/input_tokens', [
		ApiHttpMethod.POST,
	]),
	endpoint(ApiType.OpenAIModels, '/{version}/models', 'models', [ApiHttpMethod.GET]),
	endpoint(ApiType.OpenAIModels, '/{version}/models/{model}', 'models/retrieve', [ApiHttpMethod.GET]),
	endpoint(ApiType.OpenAIEmbeddings, '/{version}/embeddings', 'embeddings', [ApiHttpMethod.POST]),
	endpoint(ApiType.OpenAIImageGenerations, '/{version}/images/generations', 'images/generations', [ApiHttpMethod.POST]),
	endpoint(ApiType.OpenAIImageEdits, '/{version}/images/edits', 'images/edits', [ApiHttpMethod.POST]),
	endpoint(ApiType.OpenAIFiles, '/{version}/files', 'files'),
	endpoint(ApiType.OpenAIFiles, '/{version}/files/{file_id}', 'files/retrieve'),
	endpoint(ApiType.OpenAIFiles, '/{version}/files/{file_id}/content', 'files/content', [ApiHttpMethod.GET]),
	endpoint(ApiType.OpenAIUploads, '/{version}/uploads', 'uploads', [ApiHttpMethod.POST]),
	endpoint(ApiType.OpenAIUploads, '/{version}/uploads/{upload_id}/parts', 'uploads/parts', [ApiHttpMethod.POST]),
	endpoint(ApiType.OpenAIUploads, '/{version}/uploads/{upload_id}/complete', 'uploads/complete', [ApiHttpMethod.POST]),
	endpoint(ApiType.OpenAIUploads, '/{version}/uploads/{upload_id}/cancel', 'uploads/cancel', [ApiHttpMethod.POST]),
	endpoint(ApiType.OpenAIBatches, '/{version}/batches', 'batches'),
	endpoint(ApiType.OpenAIBatches, '/{version}/batches/{batch_id}', 'batches/retrieve'),
	endpoint(ApiType.OpenAIBatches, '/{version}/batches/{batch_id}/cancel', 'batches/cancel', [ApiHttpMethod.POST]),
	endpoint(ApiType.OpenAIAudioSpeech, '/{version}/audio/speech', 'audio/speech', [ApiHttpMethod.POST]),
	endpoint(ApiType.OpenAIAudioTranscriptions, '/{version}/audio/transcriptions', 'audio/transcriptions', [
		ApiHttpMethod.POST,
	]),
	endpoint(ApiType.AnthropicMessages, '/{version}/messages', 'messages', [ApiHttpMethod.POST]),
	endpoint(ApiType.AnthropicMessagesCountTokens, '/{version}/messages/count_tokens', 'messages/count_tokens', [
		ApiHttpMethod.POST,
	]),
	endpoint(ApiType.AnthropicMessagesBatches, '/{version}/messages/batches', 'messages/batches'),
	endpoint(ApiType.JinaRerank, '/{version}/rerank', 'rerank', [ApiHttpMethod.POST]),
	endpoint(ApiType.JinaRerank, '/{version}/reranking', 'reranking', [ApiHttpMethod.POST]),
	endpoint(ApiType.SystemOneDecision, '/{version}/systemone', 'systemone', [ApiHttpMethod.POST]),
	endpoint(ApiType.GoogleGenerativeAI, '/{version}/models/{model}:generateContent', 'generateContent', [
		ApiHttpMethod.POST,
	]),
	endpoint(ApiType.GoogleGenerativeAI, '/{version}/models/{model}:streamGenerateContent', 'streamGenerateContent', [
		ApiHttpMethod.POST,
	]),
	...googleLiveOperations.map((operation) =>
		endpoint(
			ApiType.GoogleGenerativeAILive,
			`${googleLivePath}${operation}`,
			operation,
			[ApiHttpMethod.GET],
			'websocket',
		),
	),
	endpoint(
		ApiType.GoogleVertex,
		'/{version}/projects/{project}/locations/{location}/publishers/google/models/{model}:generateContent',
		'generateContent',
		[ApiHttpMethod.POST],
	),
	endpoint(
		ApiType.GoogleVertex,
		'/{version}/projects/{project}/locations/{location}/publishers/google/models/{model}:streamGenerateContent',
		'streamGenerateContent',
		[ApiHttpMethod.POST],
	),
	endpoint(ApiType.GoogleGenerativeAIEmbeddings, '/{version}/models/{model}:embedContent', 'embedContent', [
		ApiHttpMethod.POST,
	]),
	endpoint(ApiType.GoogleGenerativeAIEmbeddings, '/{version}/models/{model}:batchEmbedContents', 'batchEmbedContents', [
		ApiHttpMethod.POST,
	]),
	endpoint(ApiType.GoogleGenerativeAICountTokens, '/{version}/models/{model}:countTokens', 'countTokens', [
		ApiHttpMethod.POST,
	]),
	endpoint(ApiType.GoogleGenerativeAICachedContents, '/{version}/cachedContents', 'cachedContents'),
	endpoint(
		ApiType.GoogleVertexAnthropicMessages,
		'/{version}/projects/{project}/locations/{location}/publishers/anthropic/models/{model}:rawPredict',
		'rawPredict',
		[ApiHttpMethod.POST],
	),
	endpoint(
		ApiType.GoogleVertexAnthropicMessages,
		'/{version}/projects/{project}/locations/{location}/publishers/anthropic/models/{model}:streamRawPredict',
		'streamRawPredict',
		[ApiHttpMethod.POST],
	),
	endpoint(
		ApiType.GoogleVertexAnthropicMessagesCountTokens,
		'/{version}/projects/{project}/locations/{location}/publishers/anthropic/models/count-tokens:rawPredict',
		'rawPredict',
		[ApiHttpMethod.POST],
	),
	endpoint(ApiType.BedrockConverse, '/model/{model}/converse', 'converse', [ApiHttpMethod.POST]),
	endpoint(ApiType.BedrockConverse, '/model/{model}/converse-stream', 'converse-stream', [ApiHttpMethod.POST]),
	endpoint(ApiType.BedrockInvoke, '/model/{model}/invoke', 'invoke', [ApiHttpMethod.POST]),
	endpoint(ApiType.BedrockInvoke, '/model/{model}/invoke-with-response-stream', 'invoke-with-response-stream', [
		ApiHttpMethod.POST,
	]),
	endpoint(ApiType.SDAPITxt2Img, '/sdapi/{version}/txt2img', 'txt2img', [ApiHttpMethod.POST]),
	endpoint(ApiType.SDAPIImg2Img, '/sdapi/{version}/img2img', 'img2img', [ApiHttpMethod.POST]),
	...scopedDefs,
]);

const endpointDefsByType: ReadonlyMap<ApiType, readonly ApiEndpointDef[]> = new Map(
	Object.values(ApiType)
		.filter((type): type is ApiType => typeof type === 'string')
		.map((type) => [type, Object.freeze(ApiEndpointDefs.filter((endpoint) => endpoint.type === type))]),
);

export function getApiEndpointDefs(type: ApiType): readonly ApiEndpointDef[] {
	return endpointDefsByType.get(type) ?? [];
}

interface EndpointTarget {
	path: string;
	host?: string;
	/** An origin is positive evidence only for an explicit, well-formed absolute HTTP(S) URL. */
	origin?: string;
	invalidAuthority?: boolean;
}

// The legacy suffix parser treats repeated leading slashes as path separators, not an authority.
function legacyPath(value: string): string {
	if (!value) return '';
	try {
		const url = new URL(value);
		if (url.protocol && url.hostname) return url.pathname || '/';
	} catch {
		// Non-URL input can still be a path or the legacy host-like shorthand below.
	}
	if (
		!value.startsWith('/') &&
		/^[^/?#]+\//.test(value) &&
		/^[^/?#]+\.(?:[a-z0-9-]+|localhost)(?::\d+)?\//i.test(value)
	) {
		try {
			return new URL(`https://${value}`).pathname || '/';
		} catch {
			// Treat malformed host-like input as a path below.
		}
	}
	return value.split(/[?#]/, 1)[0] || '/';
}

function parseTarget(pathOrUrl: string): EndpointTarget {
	const value = pathOrUrl.trim();
	if (!value) return { path: '' };
	const relativeAuthority = /^\/\/[^/]/.test(value);
	const implicitScheme = !value.startsWith('/') && /^[^/?#]+\.[a-z0-9-]+\.?(?::\d+)?\//i.test(value);
	const absolute = /^[a-z][a-z0-9+.-]*:\/\//i.test(value);
	const candidate = relativeAuthority ? `https:${value}` : !absolute && implicitScheme ? `https://${value}` : value;
	try {
		const url = new URL(candidate);
		if (url.hostname) {
			const host = url.hostname.replace(/\.+$/u, '');
			// `//chat/completions` is an old pathname, not proof of a host named "chat".
			if (relativeAuthority && !nativeHosts.has(host)) return { path: legacyPath(value) };
			const valid =
				/^https?:\/\/[^/\\\s?#]+/i.test(candidate) && !/[\\\s]/.test(candidate) && !url.username && !url.password;
			return {
				path: url.pathname || '/',
				host,
				origin: valid && absolute ? url.origin : undefined,
				invalidAuthority: !valid,
			};
		}
	} catch {
		// Preserve legacy path parsing when the input isn't a URL.
	}
	return { path: legacyPath(value), invalidAuthority: absolute || relativeAuthority || implicitScheme };
}

function segments(path: string): string[] {
	return path
		.split('/')
		.filter(Boolean)
		.map((segment) => {
			try {
				return decodeURIComponent(segment);
			} catch {
				return segment;
			}
		});
}

function splitVersion(parts: readonly string[]): { version: string; prefix: string } {
	for (let index = parts.length - 1; index >= 0; index--) {
		if (versionPattern.test(parts[index])) {
			return { version: parts[index], prefix: parts.slice(0, index).join('/') };
		}
	}
	return { version: '', prefix: parts.join('/') };
}

function parseGoogleLive(parts: readonly string[], method?: ApiHttpMethod): ApiEndpoint | undefined {
	const service = parts.at(-1);
	const version = service?.split('.')[3];
	if (!service || !version || !versionPattern.test(version) || parts.at(-2) !== 'ws') return undefined;
	const raw = `/ws/${service}`;
	const definition = getApiEndpointDefs(ApiType.GoogleGenerativeAILive).find(
		(endpoint) =>
			endpoint.path.replace('{version}', version) === raw && (!method || endpoint.methods?.includes(method)),
	);
	if (!definition) return undefined;
	return {
		raw,
		type: definition.type,
		version,
		prefix: parts.slice(0, -2).join('/'),
		operation: definition.operation,
		model: '',
		transport: definition.transport,
	};
}

function parseGoogle(parts: readonly string[]): ApiEndpoint | undefined {
	const index = parts.findIndex(
		(part, position) => position > 0 && parts[position - 1] === 'models' && part.includes(':'),
	);
	if (index < 0) return undefined;
	const [model, operation] = parts[index].split(':', 2);
	const isVertex = parts
		.slice(0, index - 1)
		.some((part, position) => part === 'publishers' && parts[position + 1] === 'google');
	const type =
		operation === 'generateContent' || operation === 'streamGenerateContent'
			? isVertex
				? ApiType.GoogleVertex
				: ApiType.GoogleGenerativeAI
			: operation === 'embedContent' || operation === 'batchEmbedContents'
				? ApiType.GoogleGenerativeAIEmbeddings
				: operation === 'countTokens'
					? ApiType.GoogleGenerativeAICountTokens
					: undefined;
	if (!type || !model) return undefined;
	const { version, prefix } = splitVersion(parts.slice(0, index - 1));
	return { raw: `/${parts.join('/')}`, type, version, prefix, operation, model };
}

function parseBedrock(parts: readonly string[]): ApiEndpoint | undefined {
	if (parts[0] !== 'model' || parts.length < 3) return undefined;
	const operation = parts.at(-1) as string;
	const type =
		operation === 'converse' || operation === 'converse-stream'
			? ApiType.BedrockConverse
			: operation === 'invoke' || operation === 'invoke-with-response-stream'
				? ApiType.BedrockInvoke
				: undefined;
	if (!type) return undefined;
	return { raw: `/${parts.join('/')}`, type, version: '', prefix: '', operation, model: parts.slice(1, -1).join('/') };
}

function isPathParameter(segment: string): boolean {
	return segment.startsWith('{') && segment.endsWith('}');
}

const genericEndpointCandidates = ApiEndpointDefs.flatMap((definition) => {
	if (
		scopedDefs.has(definition) ||
		definition.transport === 'websocket' ||
		definition.path.includes(':') ||
		definition.path.startsWith('/model/')
	) {
		return [];
	}
	const templateParts = definition.path.split('/').filter(Boolean);
	const versionIndex = templateParts.indexOf('{version}');
	const literals = templateParts.filter((part) => !isPathParameter(part)).length;
	const candidate = { definition, pathParts: templateParts, versionIndex, literals };
	return versionIndex < 0
		? [candidate]
		: [candidate, { ...candidate, pathParts: templateParts.filter((part) => part !== '{version}'), versionIndex: -1 }];
}).sort((a, b) => b.pathParts.length - a.pathParts.length || b.literals - a.literals);

// Unmodeled agent collections and their descendants must not match a shorter endpoint suffix.
const unsupportedAgentCollections = new Set(['automations', 'environments', 'history_stores', 'memory_stores']);

function parseGeneric(parts: readonly string[], method?: ApiHttpMethod): ApiEndpoint | undefined {
	if (parts.some((part, index) => part === 'agents' && unsupportedAgentCollections.has(parts[index + 1] ?? ''))) {
		return undefined;
	}
	for (const { definition, pathParts, versionIndex } of genericEndpointCandidates) {
		const start = parts.length - pathParts.length;
		if (start < 0) continue;
		const actual = parts.slice(start);
		const matches = pathParts.every((part, index) => {
			const actualPart = actual[index];
			if (actualPart === undefined) return false;
			if (part === '{version}') return versionPattern.test(actualPart);
			return isPathParameter(part) ? actualPart.length > 0 : part === actualPart;
		});
		if (!matches) continue;
		// A matching path with the wrong method cannot fall through to a shorter suffix.
		if (definition.methods && method && !definition.methods.includes(method)) return undefined;
		const version = versionIndex >= 0 ? (actual[versionIndex] ?? '') : '';
		const prefixParts = parts.slice(0, start);
		if (versionIndex >= 0) prefixParts.push(...actual.slice(0, versionIndex));
		const modelIndex = pathParts.indexOf('{model}');
		const model = modelIndex >= 0 ? (actual[modelIndex] ?? '') : '';
		let operation = definition.operation;
		if (definition.type === ApiType.OpenAIBatches && operation === 'batches' && method) {
			if (method === ApiHttpMethod.GET) operation = 'batches/list';
			else if (method === ApiHttpMethod.POST) operation = 'batches/create';
			else return undefined;
		}
		if (definition.type === ApiType.AnthropicMessagesBatches && operation === 'messages/batches' && method) {
			if (method === ApiHttpMethod.GET) operation = 'messages/batches/list';
			else if (method === ApiHttpMethod.POST) operation = 'messages/batches/create';
			else return undefined;
		}
		return {
			raw: `/${parts.join('/')}`,
			type: definition.type,
			version,
			prefix: prefixParts.join('/'),
			operation,
			model,
		};
	}
	return undefined;
}

function matchesScopedPath(definition: ApiEndpointDef, raw: string): boolean {
	if (definition.type === ApiType.JinaReader) return /^\/https?:\/\/[^/?#\\\s]+/i.test(raw);
	const actual = raw.split('/');
	const template = definition.path.split('/');
	return (
		actual.length === template.length &&
		template.every((field, i) =>
			isPathParameter(field) ? /^[A-Za-z0-9_-][A-Za-z0-9._~-]*$/.test(actual[i]) : actual[i] === field,
		)
	);
}

const reservedArkPaths = [
	['api', 'v3', 'images', 'generations'],
	['api', 'v3', 'contents', 'generations', 'tasks'],
];

function overlapsArkNamespace(parts: readonly string[]): boolean {
	return reservedArkPaths.some((path) => parts.some((_, i) => path.every((segment, j) => parts[i + j] === segment)));
}

export function parseApiEndpoint(
	pathOrUrl: string,
	method?: ApiHttpMethod,
	scope?: ApiEndpointScope,
): ApiEndpoint | undefined {
	const { path, host, origin, invalidAuthority } = parseTarget(pathOrUrl);
	const knownHost = host !== undefined && nativeHosts.has(host);
	const jinaContext = host === 'r.jina.ai' || scope?.apiType === ApiType.JinaReader || scope?.family === 'jina';
	const matchingPath = scopedEndpoints.filter(
		({ definition }) => (definition.type !== ApiType.JinaReader || jinaContext) && matchesScopedPath(definition, path),
	);
	if (matchingPath.length || scope?.family || scopedEndpoints.some((r) => r.definition.type === scope?.apiType)) {
		if (!method || invalidAuthority) return undefined;
		const routes = matchingPath.filter(({ definition, family, origins, hosts }) => {
			if (scope?.apiType && scope.apiType !== definition.type) return false;
			if (scope?.family && scope.family !== family) return false;
			if (origin && origins.includes(origin)) return true;
			// A variant of a known host remains negative evidence against a different vendor's scope.
			if (knownHost && !hosts.includes(host)) return false;
			return Boolean(scope?.apiType || scope?.family);
		});
		const definition = routes.length === 1 ? routes[0].definition : undefined;
		if (!definition?.methods?.includes(method)) return undefined;
		const versionIndex = definition.path.split('/').findIndex((part) => versionPattern.test(part));
		const { version, prefix } = splitVersion(versionIndex < 0 ? [] : segments(path).slice(0, versionIndex));
		return { raw: path, type: definition.type, version, prefix, operation: definition.operation, model: '' };
	}
	// Reserve Ark's namespace using the same decoded segments the legacy matcher sees.
	// Keep decoded slashes inside an opaque model parameter; do not split it again.
	const raw = legacyPath(pathOrUrl.trim());
	const parts = segments(raw);
	const knownArk = host !== undefined && arkHosts.has(host);
	// A proven Ark authority may have a different canonical pathname from the legacy path
	// (notably for a scheme-relative reference with URL dot segments).
	if (!parts.length || overlapsArkNamespace(parts) || (knownArk && overlapsArkNamespace(segments(path)))) {
		return undefined;
	}
	const parsed =
		parseGoogleLive(parts, method) ?? parseBedrock(parts) ?? parseGoogle(parts) ?? parseGeneric(parts, method);
	if (!parsed || (scope?.apiType && parsed.type !== scope.apiType)) return;
	if (parsed.type === ApiType.OpenAIImageGenerations && knownArk) return undefined;
	return { ...parsed, raw };
}

export function parseApiTypeFromEndpoint(
	pathOrUrl: string,
	method?: ApiHttpMethod,
	scope?: ApiEndpointScope,
): ApiType | undefined {
	return parseApiEndpoint(pathOrUrl, method, scope)?.type;
}
