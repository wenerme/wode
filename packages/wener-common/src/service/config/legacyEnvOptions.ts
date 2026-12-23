import { ConfigEnvNamePattern } from './configEnv';
import { CliConfigError, isConfigRecord } from './configObject';
import type { CliServiceConfig } from './ServiceConfig';

/** Old configuration input only. These fields are not part of a provider's options schema. */
const legacyFields: Readonly<Record<string, readonly string[]>> = {
	alidns: ['accessKeyId', 'accessKeySecret'],
	cloudflare: ['apiToken'],
	cls: ['clientId', 'clientSecret'],
	feishu: ['appId', 'appSecret', 'webhookUrl', 'webhookSecret'],
	fs: ['username', 'password', 'token'],
	'google-analytics': ['accessToken', 'serviceAccountJson'],
	grafana: ['accessToken', 'username', 'password'],
	honcho: ['apiKey'],
	linear: ['apiKey', 'accessToken'],
	'openai-tts': ['apiKey'],
	openobserve: ['accessToken', 'username', 'password'],
	powerdns: ['apiKey'],
	prometheus: ['accessToken', 'username', 'password'],
	s3: ['accessKeyId', 'secretAccessKey'],
	'telegram-bot': ['botToken'],
};

const providerAliases: Readonly<Record<string, string>> = {
	'aliyun-dns': 'alidns',
	cf: 'cloudflare',
	'tencent-cls': 'cls',
	'tencent-log': 'cls',
	file: 'fs',
	webdav: 'fs',
	dav: 'fs',
	ga: 'google-analytics',
	gf: 'grafana',
	'openai-speech': 'openai-tts',
	oo: 'openobserve',
	pdns: 'powerdns',
	prom: 'prometheus',
	tgbot: 'telegram-bot',
	sqlite: 'sql',
	postgres: 'sql',
	postgresql: 'sql',
	pg: 'sql',
	mysql: 'sql',
	mariadb: 'sql',
};

export function canonicalServiceProvider(provider: string): string {
	return Object.hasOwn(providerAliases, provider) ? providerAliases[provider]! : provider;
}

/** Normalize legacy field names on a copy, without looking up their values. Unknown fields are unchanged. */
export function normalizeLegacyServiceEnvOptions(provider: string, options: CliServiceConfig['options']): CliServiceConfig['options'];
export function normalizeLegacyServiceEnvOptions(provider: string, options: unknown): unknown;
export function normalizeLegacyServiceEnvOptions(provider: string, options: unknown): unknown {
	const canonical = canonicalServiceProvider(provider);
	if (!Object.hasOwn(legacyFields, canonical) || !isConfigRecord(options)) return options;
	let normalized: Record<string, unknown> | undefined;
	for (const key of legacyFields[canonical]) {
		const legacy = `${key}Env`;
		if (!Object.hasOwn(options, legacy) || options[legacy] === undefined) continue;
		if (Object.hasOwn(options, key) && options[key] !== undefined)
			throw new CliConfigError(`Use either ${key} or ${legacy}, not both`);
		const name = options[legacy];
		if (typeof name !== 'string' || !ConfigEnvNamePattern.test(name) || name.trim() !== name)
			throw new CliConfigError(`Invalid environment variable name for ${legacy}`);
		normalized ??= { ...options };
		delete normalized[legacy];
		normalized[key] = `\${env.${name}}`;
	}
	return normalized ?? options;
}
