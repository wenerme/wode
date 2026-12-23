import type { ServiceProviderDefinition } from '../registry';
import type { ServiceProviderContext } from '../runtime/types';
import { ClickHouseServiceOptionsSchema, resolveSqlBackend, selectSqlProviderAlias, SqlServiceOptionsSchema } from './config';
import { hasSqlBackendSelector, normalizeSqlDialect } from './dialect';
import { createSqlService } from './server';
import { SqlStaticServiceContract } from './SqlServiceContract';
import { ClickHouseOperations, SqlOperations } from './operations';
import { SqlServiceCapability, type ISqlService } from './ISqlService';

export { SqlServiceOptionsSchema } from './config';

async function createDatabaseService(context: ServiceProviderContext, allowClickHouse: boolean) {
	if (typeof context.sqlDriver !== 'function') throw new Error('SQL driver is unavailable');
	let backend: ReturnType<typeof resolveSqlBackend>;
	try { backend = resolveSqlBackend(context.config); } catch { throw new Error('Invalid SQL service configuration'); }
	if ((backend.dialect === 'clickhouse') !== allowClickHouse) throw new Error('Invalid SQL service configuration');
	try {
		const adapter = await context.sqlDriver(context);
		// Only an unconstrained generic `sql` config leaves backend selection to an injected host.
		if (hasSqlBackendSelector(context.config) && normalizeSqlDialect(adapter.dialect) !== backend.dialect) {
			await adapter.close();
			throw new Error('Unexpected SQL dialect');
		}
		return { sql: createSqlService({
			adapter, readOnly: context.config.readOnly, type: allowClickHouse ? 'clickhouse' : 'sql',
			maxRowLimit: backend.options.maxRowLimit,
		}) };
	} catch {
		throw new Error('SQL driver creation failed');
	}
}

const shared = { provides: [SqlServiceCapability], contract: SqlStaticServiceContract };

export const SqlServiceProvider: ServiceProviderDefinition<ISqlService> = {
	...shared,
	name: 'sql',
	title: 'SQL database',
	description: 'Query and inspect SQLite, PostgreSQL and MySQL databases using the host SQL driver.',
	examples: [
		{ command: 'woctl sql query "SELECT 1 AS value"', description: 'Run a read-only query.' },
		{ command: 'woctl sql ping', description: 'Check the database connection.' },
	],
	aliases: ['sqlite', 'postgres', 'postgresql', 'pg', 'mysql'],
	selectAlias: selectSqlProviderAlias,
	optionsSchema: SqlServiceOptionsSchema,
	operations: SqlOperations,
	create: (context) => createDatabaseService(context, false),
};

export const ClickHouseServiceProvider: ServiceProviderDefinition<ISqlService> = {
	...shared,
	name: 'clickhouse',
	title: 'ClickHouse',
	description: 'Query and inspect ClickHouse over HTTP(S) with typed parameters.',
	optionsSchema: ClickHouseServiceOptionsSchema,
	operations: ClickHouseOperations,
	create: (context) => createDatabaseService(context, true),
};
