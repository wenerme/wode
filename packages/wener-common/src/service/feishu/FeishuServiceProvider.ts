import {
	assertValidFeishuWebhookUrl,
	describeFeishuPlannedRequest,
	FEISHU_APP_SCOPE_MISSING,
	FEISHU_USER_SCOPE_MISSING,
	FEISHU_WEBHOOK_DEFAULT_TIMEOUT_MS,
	type FeishuCallOptions,
	FeishuOpenApiClient,
	FeishuPlannedRequest,
	feishuScopeApplyUrl,
	feishuScopes,
	sendWebhook,
} from '@wener/client/feishu/server';
import type { FetchLike } from '@wener/utils';
import type { z } from 'zod';
import type { ServiceProviderDefinition } from '../registry';
import { isDryRunBypass } from '../runtime/dryRun';
import type { ServiceProviderContext } from '../runtime/types';
import {
	describeFeishuApi,
	executeFeishuApiCall,
	listFeishuApi,
	loadFeishuApiCatalog,
	prepareFeishuApiCall,
	previewFeishuApiRequest,
} from './api';
import {
	createFeishuConnection,
	type FeishuAuthStore,
	type FeishuIdentity,
	type FeishuRequestedIdentity,
	FeishuRequestedIdentitySchema,
	missingFeishuUserGrant,
	resolveFeishuUserGrant,
	selectFeishuIdentity,
} from './auth';
import { feishuCall, feishuOutput, feishuTimeout } from './call';
import { resolveConfigEnvString } from '../config';
import { FeishuServiceOptionsSchema } from './config';
import { FeishuServiceError, FeishuServiceErrorCodes, feishuInvalidInputMessage } from './errors';
import {
	type FeishuOperationName,
	type FeishuServiceCallOptions,
	FeishuServiceContract,
	feishuOperationMeta,
} from './FeishuServiceContract';
import { type FeishuHandler, type FeishuTypedOperation, feishuHandlers, feishuInputChecks } from './handlers';
import type { FeishuHandlerInput, FeishuInputCheck } from './handlers/types';
import type { IFeishuService } from './IFeishuService';
import { FeishuServiceCapability } from './IFeishuService';
import { FeishuOperations } from './operations';
import { assertFeishuBusinessPath } from './request-boundary';
import * as apiSchema from './schema/api';

/** Execution identities a caller may request; omitting the identity selects one automatically. */
export const FeishuServiceIdentities = ['tenant', 'user'] as const;
const PRINCIPAL = /^[A-Za-z0-9_-]{1,256}:[A-Za-z0-9_-]{1,256}$/u;

/** `dryRun` selects the preview path; handlers never see it. */
function withoutDryRun<T>(input: T): T {
	if (input === null || typeof input !== 'object' || !('dryRun' in input)) return input;
	const { dryRun: _, ...rest } = input as T & { dryRun?: unknown };
	return rest as T;
}

function resolveCredential(
	getEnv: ((name: string) => string | undefined) | undefined,
	input: string | undefined,
	url = false,
): string | undefined {
	if (input === undefined) return undefined;
	try {
		return resolveConfigEnvString(input, getEnv, { url }) || undefined;
	} catch {
		// Keep lookup details out of the branch-specific credential error.
		return undefined;
	}
}

const invalidInput = (message = 'Invalid Feishu service input') =>
	new FeishuServiceError(FeishuServiceErrorCodes.InvalidInput, message);

/** The host auth port arrives as untyped provider data; accept only the expected shape. */
function readAuthPort(
	ports: ServiceProviderContext['hostPorts'],
): { store: FeishuAuthStore; context?: string } | undefined {
	const value = ports?.auth;
	if (value === undefined) return undefined;
	const port = value as { store?: Partial<FeishuAuthStore>; context?: unknown };
	const store = port.store;
	const methods = ['load', 'save', 'remove', 'withRefreshLock'] as const;
	if (
		!store ||
		methods.some((method) => typeof store[method] !== 'function') ||
		(port.context !== undefined && typeof port.context !== 'string')
	) {
		throw new FeishuServiceError(FeishuServiceErrorCodes.InvalidConfig, 'Invalid Feishu auth host port');
	}
	return { store: port.store as FeishuAuthStore, ...(port.context === undefined ? {} : { context: port.context }) };
}

export const FeishuServiceProvider = {
	name: 'feishu',
	title: 'Feishu',
	description: 'Send Feishu/Lark messages via app credential or group webhook, and call the Feishu OpenAPI.',
	provides: [FeishuServiceCapability],
	optionsSchema: FeishuServiceOptionsSchema,
	lazyConfigOptions: ['appId', 'appSecret', 'webhookUrl', 'webhookSecret'],
	operations: FeishuOperations,
	identities: FeishuServiceIdentities,
	principalBinding: true,
	create(context: ServiceProviderContext) {
		const parsed = FeishuServiceOptionsSchema.safeParse(context.config.options ?? {});
		if (!parsed.success)
			throw new FeishuServiceError(FeishuServiceErrorCodes.InvalidConfig, 'Feishu service configuration is invalid');
		const options = parsed.data;
		const getEnv = context.getEnv;
		const auth = readAuthPort(context.hostPorts);
		const appCredentialsError = () =>
			new FeishuServiceError(
				FeishuServiceErrorCodes.MissingAppCredential,
				'Feishu operation requires appId and appSecret',
			);
		const requestedOf = (callOptions?: FeishuServiceCallOptions): FeishuRequestedIdentity | undefined => {
			const value = callOptions?.context?.identity;
			if (value !== undefined && !FeishuRequestedIdentitySchema.safeParse(value).success)
				throw invalidInput('Invalid Feishu identity');
			return value;
		};
		const principalOf = (callOptions?: FeishuServiceCallOptions): string | undefined => {
			const value = callOptions?.context?.principal;
			if (value !== undefined && (typeof value !== 'string' || !PRINCIPAL.test(value)))
				throw invalidInput('Invalid Feishu principal');
			return value;
		};
		const catalogAuth = (requested: FeishuRequestedIdentity | undefined) => ({
			requested,
			domain: options.domain,
			userAuth: Boolean(auth && options.appId && options.appSecret),
			tenantAuth: Boolean(options.appId && options.appSecret),
		});

		// Credentials are resolved on first use, so catalog lookups and dry runs never read them.
		// One client owns the only in-memory tenant token for every app-credential operation; the
		// exchange shares the operation's injected fetch and effective signal, so the deadline can abort it.
		let openApiClient: FeishuOpenApiClient | null | undefined;
		let userClient: FeishuOpenApiClient | undefined;
		const getOpenApi = (identity: FeishuIdentity): FeishuOpenApiClient => {
			if (identity === 'user') {
				if (!auth) throw missingFeishuUserGrant();
				if (userClient) return userClient;
				const appId = resolveCredential(getEnv, options.appId);
				if (!appId) throw appCredentialsError();
				return (userClient = new FeishuOpenApiClient({
					authKind: 'user',
					appId,
					domain: options.domain,
					fetch: context.fetch,
					getUserAccessToken: async ({ signal, rejectedToken, principal }) => {
						const connection = createFeishuConnection({
							options,
							appId,
							service: context.name,
							context: auth.context,
						});
						// The bound principal is compared with the grant this attempt uses, before any refresh.
						const grant = await resolveFeishuUserGrant({
							store: auth.store,
							connection,
							fetch: context.fetch,
							signal: signal ?? new AbortController().signal,
							rejectedToken,
							principal,
							appSecret: () => {
								const secret = resolveCredential(getEnv, options.appSecret);
								if (!secret) throw appCredentialsError();
								return secret;
							},
						});
						return { accessToken: grant.accessToken, openId: grant.openId };
					},
				}));
			}
			if (openApiClient === undefined) {
				const appId = resolveCredential(getEnv, options.appId);
				const appSecret = resolveCredential(getEnv, options.appSecret);
				openApiClient =
					appId !== undefined && appSecret !== undefined
						? new FeishuOpenApiClient({ appId, appSecret, domain: options.domain, fetch: context.fetch as FetchLike })
						: null;
			}
			if (!openApiClient) throw appCredentialsError();
			return openApiClient;
		};

		const readOnly = context.config.readOnly !== false;
		const controller = new AbortController();
		let closed = false;
		let closePromise: Promise<void> | undefined;
		const signalFor = (callOptions?: FeishuServiceCallOptions) =>
			callOptions?.signal ? AbortSignal.any([controller.signal, callOptions.signal]) : controller.signal;
		const timeoutFor = (callOptions: FeishuServiceCallOptions | undefined, identity: FeishuIdentity | undefined) =>
			feishuTimeout(callOptions) ?? options.timeoutMs ?? (identity === 'user' ? 30_000 : undefined);
		const assertOpen = () => {
			if (closed)
				throw new FeishuServiceError(FeishuServiceErrorCodes.Closed, 'Feishu service is closed', { dispatched: false });
		};

		/**
		 * The fixed boundary order for every operation: closed / read-only gate, identity selection,
		 * then input validation (the schema, then rules that need this service's configuration). Credentials and HTTP
		 * come later, under one deadline.
		 */
		const begin = <N extends FeishuOperationName>(name: N, input: unknown, callOptions?: FeishuServiceCallOptions) => {
			const meta = feishuOperationMeta(name);
			assertOpen();
			const preview = meta.supportsDryRun === true && isDryRunBypass(true, input);
			if (meta.risk !== 'read' && !preview && readOnly) {
				throw new FeishuServiceError(FeishuServiceErrorCodes.ReadOnly, 'Feishu service is read-only');
			}
			const requested = requestedOf(callOptions);
			const principal = principalOf(callOptions);
			let identity: FeishuIdentity | undefined;
			if (meta.identities.length === 0) {
				if (requested !== undefined || principal !== undefined)
					throw invalidInput('Feishu operation does not accept an OpenAPI identity');
			} else {
				identity = selectFeishuIdentity(requested ?? 'auto', meta.identities);
				if (!identity) throw invalidInput('Requested Feishu identity is not supported by this operation');
			}
			const schema = FeishuServiceContract[name]['~orpc'].inputSchema!;
			const result = schema.safeParse(input);
			if (!result.success) throw invalidInput(feishuInvalidInputMessage(result.error.issues));
			const parsed = result.data as FeishuHandlerInput<N>;
			// Rules that need this service's configuration or the selected identity (a link's brand against `domain`, a
			// collaborator only a user may add) belong to input validation; every typed operation has an identity.
			const check = Object.hasOwn(feishuInputChecks, name)
				? (feishuInputChecks[name as FeishuTypedOperation] as FeishuInputCheck<N & FeishuTypedOperation>)
				: undefined;
			const refused =
				identity &&
				check?.(parsed as FeishuHandlerInput<N & FeishuTypedOperation>, { domain: options.domain, identity });
			if (refused) throw invalidInput(refused);
			return { meta, requested, identity, principal, preview, parsed };
		};

		/**
		 * A dry run drives the handler against a preview client: it validates the route and stops at the
		 * first planned request, so no credential is resolved, nothing is sent, and no response is needed.
		 */
		const plan = async <N extends FeishuOperationName>(
			name: N,
			callOptions: FeishuServiceCallOptions | undefined,
			run: (client: FeishuOpenApiClient, call: FeishuCallOptions) => Promise<unknown>,
		) => {
			const output = FeishuServiceContract[name]['~orpc'].outputSchema!;
			return feishuCall(signalFor(callOptions), async (signal) => {
				const client = new FeishuOpenApiClient({ authKind: 'preview', domain: options.domain });
				try {
					await run(client, { signal });
				} catch (error) {
					// Only the preview client's own signal for the request it planned counts as a preview.
					if (!(error instanceof FeishuPlannedRequest) || error.request !== client.plannedRequest) throw error;
					const request = describeFeishuPlannedRequest(error.request, feishuOperationMeta(name).previewFields);
					return feishuOutput(output, { dryRun: true, requests: [request] });
				}
				// A handler must let the planned-request signal propagate; swallowing it fails the preview.
				const message = client.plannedRequest
					? 'Feishu operation interrupted its preview'
					: 'Feishu operation planned no request';
				throw new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, message);
			});
		};

		/** Credentials, upstream call and output validation for one OpenAPI operation. */
		/**
		 * A missing-scope failure gains the scopes to request — the upstream `permission_violations`, else the
		 * catalog entry the operation calls — and, for a scope the app has not applied for, the developer-console
		 * link built from the brand, the app ID and those scopes. Any other error passes through unchanged.
		 */
		const withScopeFacts = async (error: unknown, catalogId: string | undefined): Promise<unknown> => {
			if (!(error instanceof FeishuServiceError)) return error;
			const code = error.platformCode;
			if (code !== FEISHU_APP_SCOPE_MISSING && code !== FEISHU_USER_SCOPE_MISSING) return error;
			let scopes = error.scopes;
			let scopeSource = error.scopeSource;
			if (!scopes?.length && catalogId) {
				const summary = (await loadFeishuApiCatalog().catch(() => undefined))?.getFeishuApiSummary(catalogId);
				const fromCatalog = feishuScopes(summary?.scopes ?? []);
				if (fromCatalog.length) [scopes, scopeSource] = [fromCatalog, 'catalog'];
			}
			if (!scopes?.length) return error;
			const appId = code === FEISHU_APP_SCOPE_MISSING ? resolveCredential(getEnv, options.appId) : undefined;
			const consoleUrl = appId ? feishuScopeApplyUrl(options.domain, appId, scopes) : undefined;
			return new FeishuServiceError(error.code, error.message, {
				...error.detail,
				scopes,
				...(scopeSource ? { scopeSource } : {}),
				...(consoleUrl ? { consoleUrl } : {}),
			});
		};

		const execute = async <N extends FeishuOperationName>(
			name: N,
			identity: FeishuIdentity,
			callOptions: FeishuServiceCallOptions | undefined,
			run: (client: FeishuOpenApiClient, call: FeishuCallOptions) => Promise<unknown>,
			catalogId = feishuOperationMeta(name).catalog,
		) => {
			const client = getOpenApi(identity);
			const output = FeishuServiceContract[name]['~orpc'].outputSchema!;
			const principal = principalOf(callOptions);
			const bound = principal === undefined ? {} : { principal };
			try {
				return await feishuCall(
					signalFor(callOptions),
					async (signal) => feishuOutput(output, await run(client, { signal, ...bound })),
					timeoutFor(callOptions, identity),
				);
			} catch (error) {
				throw await withScopeFacts(error, catalogId);
			}
		};

		const typed =
			<N extends FeishuTypedOperation>(name: N) =>
			async (input: unknown, callOptions?: FeishuServiceCallOptions) => {
				const { identity, parsed, preview } = begin(name, input, callOptions);
				// A forgotten contract identity list is a definition bug; never fall through to a default token.
				if (!identity)
					throw new FeishuServiceError(FeishuServiceErrorCodes.InvalidConfig, 'Feishu operation declares no identity');
				const handler = feishuHandlers[name] as FeishuHandler<N>;
				const run = (client: FeishuOpenApiClient, call: FeishuCallOptions) =>
					handler(client, withoutDryRun(parsed), { call, identity });
				return preview ? plan(name, callOptions, run) : execute(name, identity, callOptions, run);
			};

		/** Catalog call: the catalog entry decides risk and identity; dry runs need no credentials or HTTP. */
		const catalogCall = async (
			name: 'callReadApi' | 'callWriteApi',
			input: unknown,
			callOptions?: FeishuServiceCallOptions,
		): Promise<z.output<typeof apiSchema.FeishuCallApiOutputSchema>> => {
			const { requested, parsed } = begin(name, input, callOptions);
			const mode = name === 'callReadApi' ? 'read' : 'write';
			const dryRun = parsed.dryRun === true;
			const identity = catalogAuth(requested);
			// A dry run has no effect, so it needs neither a writable service nor high-risk confirmation.
			const prepared = await prepareFeishuApiCall(mode, dryRun ? { ...parsed, confirmHighRisk: true } : parsed, {
				...identity,
				tenantAuth: undefined, // Preserve credential-free previews and the typed missing-credential error.
			});
			const diagnostics =
				requested || prepared.identity === 'user'
					? { requestedIdentity: requested ?? 'auto', resolvedIdentity: prepared.identity }
					: {};
			assertOpen();
			if (dryRun) {
				const preview = {
					id: parsed.id,
					...diagnostics,
					dryRun: true,
					request: previewFeishuApiRequest(prepared),
					...(prepared.undeclaredBodyFields ? { undeclaredBodyFields: prepared.undeclaredBodyFields } : {}),
				};
				return feishuOutput(apiSchema.FeishuCallApiOutputSchema, preview);
			}
			const result = await execute(
				name,
				prepared.identity,
				callOptions,
				async (client, call) => ({ ...(await executeFeishuApiCall(client, prepared, call)), ...diagnostics }),
				prepared.definition.id,
			);
			return result as z.output<typeof apiSchema.FeishuCallApiOutputSchema>;
		};

		const typedMethods = Object.fromEntries(
			(Object.keys(feishuHandlers) as FeishuTypedOperation[]).map((name) => [name, typed(name)]),
		) as Pick<IFeishuService, FeishuTypedOperation>;
		const service: IFeishuService = {
			type: 'feishu',
			readOnly,
			...typedMethods,
			async sendWebhook(input, callOptions) {
				const { parsed, preview } = begin('sendWebhook', input, callOptions);
				if (preview) {
					// The webhook URL is a credential; a preview neither reads nor shows it.
					const fields = Object.entries(withoutDryRun(parsed)).filter(([, value]) => value !== undefined);
					const body = Object.fromEntries(fields.map(([key]) => [key, '<redacted>']));
					const request = { method: 'POST', path: '<webhook>', query: {}, body };
					return feishuOutput(FeishuServiceContract.sendWebhook['~orpc'].outputSchema!, {
						dryRun: true,
						requests: [request],
					});
				}
				const webhookUrl = resolveCredential(getEnv, options.webhookUrl, true);
				if (webhookUrl === undefined) {
					throw new FeishuServiceError(
						FeishuServiceErrorCodes.MissingWebhookConfig,
						'Feishu sendWebhook requires webhookUrl',
					);
				}
				try {
					assertValidFeishuWebhookUrl(webhookUrl);
				} catch {
					throw new FeishuServiceError(
						FeishuServiceErrorCodes.InvalidConfig,
						'Feishu webhookUrl must be a credential-free HTTPS URL',
					);
				}
				if (callOptions?.context?.timeoutMs !== undefined) {
					throw new FeishuServiceError(
						FeishuServiceErrorCodes.InvalidConfig,
						'Feishu webhook does not support timeoutMs',
					);
				}
				const signal = signalFor(callOptions);
				const webhookSecret = resolveCredential(getEnv, options.webhookSecret);
				if (options.webhookSecret !== undefined && !webhookSecret) {
					throw new FeishuServiceError(FeishuServiceErrorCodes.MissingWebhookConfig, 'Feishu webhook secret is unavailable');
				}
				const timeoutMs = options.timeoutMs ?? FEISHU_WEBHOOK_DEFAULT_TIMEOUT_MS;
				return feishuCall(
					signal,
					async (effectiveSignal) =>
						feishuOutput(
							FeishuServiceContract.sendWebhook['~orpc'].outputSchema!,
							await sendWebhook({
								url: webhookUrl,
								secret: webhookSecret,
								text: parsed.text,
								markdown: parsed.markdown,
								signal: effectiveSignal,
								timeoutMs,
								fetch: (url, init) => {
									effectiveSignal.throwIfAborted();
									return (context.fetch as FetchLike)(url, init);
								},
							}),
						),
					timeoutMs,
				);
			},
			async request(input, callOptions) {
				const { identity, parsed, preview } = begin('request', input, callOptions);
				// The route is classified before any credential is resolved.
				assertFeishuBusinessPath(parsed.path, options.domain);
				const { path, method, body, params } = parsed;
				const run = (client: FeishuOpenApiClient, call: FeishuCallOptions) =>
					client.request({ path, method, body, query: params }, { ...call, retryOnInvalidToken: false });
				return preview ? plan('request', callOptions, run) : execute('request', identity!, callOptions, run);
			},
			// Catalog lookups need neither credentials nor HTTP.
			async listApi(input, callOptions) {
				const { requested, parsed } = begin('listApi', input, callOptions);
				return feishuOutput(apiSchema.FeishuListApiOutputSchema, await listFeishuApi(parsed, catalogAuth(requested)));
			},
			async describeApi(input, callOptions) {
				const { requested, parsed } = begin('describeApi', input, callOptions);
				return feishuOutput(
					apiSchema.FeishuDescribeApiOutputSchema,
					await describeFeishuApi(parsed.id, catalogAuth(requested)),
				);
			},
			callReadApi: (input, callOptions) => catalogCall('callReadApi', input, callOptions),
			callWriteApi: (input, callOptions) => catalogCall('callWriteApi', input, callOptions),
			close() {
				if (!closePromise) {
					closed = true;
					controller.abort(new FeishuServiceError(FeishuServiceErrorCodes.Closed, 'Feishu service is closed'));
					closePromise = Promise.resolve();
				}
				return closePromise;
			},
			[Symbol.asyncDispose]() {
				return this.close();
			},
		};
		return { feishu: service };
	},
} satisfies ServiceProviderDefinition<IFeishuService>;
