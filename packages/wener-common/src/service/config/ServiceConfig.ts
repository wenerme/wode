import { z } from 'zod';
import { hasConfigEnvTemplate, isWholeConfigEnvReference, previewConfigUrl, resolveConfigEnv, type ConfigEnvLookup } from './configEnv';
import { CliConfigError, configErrorMessage, configObject, isConfigRecord } from './configObject';
import { canonicalServiceProvider, normalizeLegacyServiceEnvOptions } from './legacyEnvOptions';

export const CliConfigNameSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/, 'Invalid configuration name');
const serviceType = z
	.string()
	.min(1)
	.refine((value) => value.trim().length > 0 && !hasConfigEnvTemplate(value), 'Invalid service type');

const absoluteUrl = z.url();
const configUrl = z.string().refine((value) => {
	if (isWholeConfigEnvReference(value)) return true;
	try { return absoluteUrl.safeParse(previewConfigUrl(value)).success; } catch { return false; }
}, 'Invalid service URL');

/** 输出保持 provider 必填，兼容现有 runtime；公开输入的 type/api 不被替换或丢弃。 */
const serviceConfig = configObject(
	z
		.looseObject({
			provider: serviceType.optional(),
			name: CliConfigNameSchema.optional(),
			type: serviceType.optional(),
			api: serviceType.optional(),
			id: z.string().min(1).optional(),
			title: z.string().optional(),
			baseUrl: configUrl.optional(),
			headers: z.record(z.string(), z.string()).optional(),
			readOnly: z.boolean().default(true),
			enabled: z.boolean().optional(),
			disabled: z.boolean().optional(),
			options: z.record(z.string(), z.json()).optional(),
		})
		.superRefine((service, context) => {
			const type = service.type ?? service.api;
			if (!type && !service.provider)
				context.addIssue({ code: 'custom', message: 'Service requires a type or provider' });
			if (type && service.provider !== undefined && service.provider !== type)
				context.addIssue({ code: 'custom', message: 'Service type and provider conflict' });
			if (service.enabled !== undefined && service.disabled !== undefined && service.enabled === service.disabled)
				context.addIssue({ code: 'custom', message: 'Service enabled and disabled flags conflict' });
		}),
);

export const CliServiceConfigSchema = serviceConfig.transform(
	(service): z.output<typeof serviceConfig> & { provider: string } => ({
		...service,
		provider: (service.type ?? service.api ?? service.provider) as string,
	}),
);

export type CliServiceConfig = z.infer<typeof CliServiceConfigSchema>;

const connectionUrlOptions = new Set([
	'url',
	'baseUrl',
	'dataBaseUrl',
	'adminBaseUrl',
	'endpoint',
	'webhookUrl',
	'redirectUri',
]);
const dataMapFields = new Set(['headers', 'env', 'args', 'query', 'queryParams']);
const staticProviderOptions: Readonly<Record<string, readonly string[]>> = {
	sql: ['dialect'],
	clickhouse: ['dialect'],
	mcp: ['transport'],
};

/** Resolve only fields used for the selected service connection, never routing or display metadata. */
export function resolveCliServiceConfigEnv(
	config: CliServiceConfig,
	getEnv?: ConfigEnvLookup,
	settings: { provider?: string; lazyOptions?: readonly string[] } = {},
): CliServiceConfig {
	const { baseUrl, headers, options, ...rest } = config;
	const provider = canonicalServiceProvider(settings.provider ?? config.provider);
	const normalized = normalizeLegacyServiceEnvOptions(provider, options);
	for (const key of Object.hasOwn(staticProviderOptions, provider) ? staticProviderOptions[provider] : []) {
		const value = normalized?.[key];
		if (typeof value === 'string' && hasConfigEnvTemplate(value))
			throw new CliConfigError(`Environment references are not supported in options.${key}`);
	}
	const lazyEntries = Object.entries(normalized ?? {}).filter(([key]) => settings.lazyOptions?.includes(key));
	const eager = normalized && (lazyEntries.length
		? Object.fromEntries(Object.entries(normalized).filter(([key]) => !settings.lazyOptions!.includes(key))) : normalized);
	const resolved = resolveConfigEnv({ ...(baseUrl === undefined ? {} : { baseUrl }),
		...(headers === undefined ? {} : { headers }), ...(eager === undefined ? {} : { options: eager }),
	}, getEnv, { urlValue: ([root, ...path]) => root === 'baseUrl' || (root === 'options' &&
		!path.slice(0, -1).some((key) => dataMapFields.has(key)) && connectionUrlOptions.has(path.at(-1) ?? '')) }) as Pick<CliServiceConfig, 'baseUrl' | 'headers' | 'options'>;
	if (lazyEntries.length) resolved.options = { ...resolved.options, ...Object.fromEntries(lazyEntries) };
	if (resolved.baseUrl !== undefined && !absoluteUrl.safeParse(resolved.baseUrl).success) throw new CliConfigError('Invalid service URL');
	const result = CliServiceConfigSchema.safeParse({ ...rest, ...resolved });
	if (!result.success) throw new CliConfigError(configErrorMessage(result.error));
	return result.data;
}

/** 只处理显式数据；不查询 registry、文件、环境变量或认证信息。 */
export function normalizeCliServices(value: unknown): Record<string, CliServiceConfig> {
	if (value === undefined) return {};
	const array = Array.isArray(value);
	if (!array && !isConfigRecord(value)) throw new CliConfigError('Invalid service configuration');
	const entries: Array<[string, CliServiceConfig]> = [];
	const names = new Set<string>();
	for (const [key, raw] of array ? Array.from(value, (entry) => [undefined, entry] as const) : Object.entries(value)) {
		const result = CliServiceConfigSchema.safeParse(raw);
		if (!result.success) throw new CliConfigError(configErrorMessage(result.error));
		const service = result.data;
		const name = array ? service.name : key;
		if (!CliConfigNameSchema.safeParse(name).success || typeof name !== 'string')
			throw new CliConfigError('Invalid service name');
		if (array && !service.type && !service.api) throw new CliConfigError('Array service requires type or api');
		if (!array && service.name !== undefined && service.name !== name)
			throw new CliConfigError('Service name does not match map key');
		if (names.has(name)) throw new CliConfigError('Duplicate service name');
		names.add(name);
		entries.push([name, service]);
	}
	try {
		return structuredClone(Object.fromEntries(entries));
	} catch {
		throw new CliConfigError('Invalid service configuration');
	}
}

export const CliServicesSchema = z
	.unknown()
	.transform((value, context) => {
		try {
			return normalizeCliServices(value);
		} catch (error) {
			context.addIssue({
				code: 'custom',
				message: error instanceof CliConfigError ? error.message : 'Invalid service configuration',
			});
			return z.NEVER;
		}
	})
	.default({});

/** 手工构造的 runtime context 也必须遵守启用标记，不能绕过 parser。 */
export function isCliServiceEnabled(service: Pick<CliServiceConfig, 'enabled' | 'disabled'>): boolean {
	if (
		(service.enabled !== undefined && typeof service.enabled !== 'boolean') ||
		(service.disabled !== undefined && typeof service.disabled !== 'boolean') ||
		(service.enabled !== undefined && service.disabled !== undefined && service.enabled === service.disabled)
	)
		throw new Error('Invalid service availability flags');
	return service.disabled !== true && service.enabled !== false;
}
