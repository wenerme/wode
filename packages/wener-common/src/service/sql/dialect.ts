import type { CliServiceConfig } from '../config';

export function normalizeSqlDialect(value: unknown): 'sqlite' | 'postgres' | 'mysql' | 'clickhouse' | undefined {
	if (value === 'pg' || value === 'postgresql' || value === 'postgres') return 'postgres';
	if (value === 'sqlite' || value === 'mysql' || value === 'clickhouse') return value;
	return undefined;
}

/** Shared by native driver selection and CLI write admission. Resolve env references first. */
export function resolveSqlDialect(config: Pick<CliServiceConfig, 'provider' | 'baseUrl' | 'options'>):
	'sqlite' | 'postgres' | 'mysql' | 'clickhouse' {
	const { provider, options, baseUrl } = config;
	const explicit = options?.dialect;
	if (provider !== 'sql') {
		const fixed = normalizeSqlDialect(provider);
		if (!fixed) throw new TypeError('Unsupported SQL dialect');
		if (explicit !== undefined && normalizeSqlDialect(explicit) !== fixed) throw new TypeError('Conflicting SQL dialect');
		return fixed;
	}
	const dialect = explicit ?? (options?.filename !== undefined || /^(file|sqlite):/iu.test(baseUrl ?? '') ? 'sqlite'
		: 'postgres');
	const normalized = normalizeSqlDialect(dialect);
	if (normalized && normalized !== 'clickhouse') return normalized;
	throw new TypeError('Unsupported SQL dialect');
}

export function sqlDialectRequiresHighRiskConfirmation(dialect: string): boolean {
	const match = normalizeSqlDialect(dialect);
	return match !== 'sqlite' && match !== 'postgres';
}

export function sqlExecRequiresHighRiskConfirmation(config: Readonly<CliServiceConfig>): boolean {
	if (!hasSqlBackendSelector(config)) return true; // An injected host is free to choose this backend.
	try { return sqlDialectRequiresHighRiskConfirmation(resolveSqlDialect(config)); } catch { return true; }
}

export function hasSqlBackendSelector(config: Readonly<CliServiceConfig>): boolean {
	return config.provider !== 'sql' || config.options?.dialect !== undefined || config.options?.filename !== undefined || config.baseUrl !== undefined;
}
