import { z } from 'zod';
import { type CliServiceConfig, isWholeConfigEnvReference } from '../config';
import type { SelectServiceProviderAlias } from '../runtime/types';
import { hasSqlBackendSelector, normalizeSqlDialect, resolveSqlDialect } from './dialect';

const timeoutMs = z.number().int().min(1).max(3_600_000).optional();
const policy = { timeoutMs, maxRowLimit: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional() };
const connect = { connectTimeoutMs: timeoutMs };
const credentials = {
	database: z.string().min(1).optional(),
	username: z.string().min(1).optional(),
	password: z.string().meta({ 'x-sensitive': true }).optional(),
};
const filename = z.string().min(1).refine((value) => !value.includes('\0')).optional();
const ssl = z.boolean().optional();
const sqlite = z.strictObject({ ...policy, ...connect, dialect: z.literal('sqlite').optional(), filename });
const postgres = z.strictObject({ ...policy, ...connect, dialect: z.enum(['postgres', 'postgresql', 'pg']).optional(), ssl });
const mysql = z.strictObject({ ...policy, ...connect, ...credentials, dialect: z.literal('mysql').optional(), ssl });
export const ClickHouseServiceOptionsSchema = z.strictObject({ ...policy, ...credentials, dialect: z.literal('clickhouse').optional() });

/** Options are discoverable without a resolved service configuration; validation uses the actual backend. */
export const SqlServiceOptionsSchema = z.union([sqlite, postgres, mysql.extend({ dialect: z.literal('mysql') })]);
const schemas = { sqlite, postgres, mysql, clickhouse: ClickHouseServiceOptionsSchema } as const;

/** SQL driver aliases describe a real backend, rather than another spelling of `sql`. */
export const selectSqlProviderAlias: SelectServiceProviderAlias = (alias) => {
	const dialect = normalizeSqlDialect(alias);
	if (!dialect || dialect === 'clickhouse') return undefined;
	return {
		key: dialect,
		optionsSchema: schemas[dialect],
		matches(config) {
			if (!hasSqlBackendSelector(config)) return false; // An injected host may choose the backend of an unconstrained service.
			// Do not infer a backend from an unresolved URL or an unresolved explicit dialect.
			if (config.provider === 'sql' && config.options?.dialect === undefined && config.options?.filename === undefined &&
				config.baseUrl !== undefined && isWholeConfigEnvReference(config.baseUrl)) return false;
			try { return resolveSqlDialect(config) === dialect; } catch { return false; }
		},
	};
};

export type SqlBackend = {
	[D in keyof typeof schemas]: { dialect: D; options: z.infer<(typeof schemas)[D]> };
}[keyof typeof schemas];

/** Shared by the provider and the Node driver. URLs/credentials are resolved by the registry before this call. */
export function resolveSqlBackend(config: Pick<CliServiceConfig, 'provider' | 'baseUrl' | 'options'>): SqlBackend {
	const options = config.options ?? {};
	switch (resolveSqlDialect(config)) {
		case 'sqlite': return { dialect: 'sqlite', options: sqlite.parse(options) };
		case 'postgres': return { dialect: 'postgres', options: postgres.parse(options) };
		case 'mysql': return { dialect: 'mysql', options: mysql.parse(options) };
		case 'clickhouse': return { dialect: 'clickhouse', options: ClickHouseServiceOptionsSchema.parse(options) };
	}
}
