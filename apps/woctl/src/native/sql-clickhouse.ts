import { ClickHouseLogLevel, createClient } from '@clickhouse/client';
import { createDatabaseAdapter, type DatabaseOptions } from './sql-database';

export function createClickHouseAdapter(options: DatabaseOptions & { url: URL }) {
	const { url } = options;
	if (!['http:', 'https:'].includes(url.protocol) || url.search || url.hash || url.username || url.password)
		throw new TypeError('Invalid ClickHouse endpoint');
	const database = options.database ?? 'default';
	const client = createClient({
		url: url.href, database, username: options.username ?? 'default', password: options.password ?? '',
		request_timeout: 3_600_000, log: { level: ClickHouseLogLevel.OFF },
	});
	return createDatabaseAdapter({
		...options, database, dialect: 'clickhouse',
		tables: `SELECT database AS schema_name, name AS table_name, engine AS table_type, comment
			FROM system.tables WHERE database = {p0:String} AND (empty({p1:String}) OR positionCaseInsensitiveUTF8(name, {p1:String}) > 0)`,
		columns: `SELECT database AS schema_name, name AS column_name, type AS column_type, startsWith(type, 'Nullable(') AS is_nullable,
			default_expression AS default_value, position AS ordinal FROM system.columns WHERE database = {p0:String} AND table = {p1:String}`,
		async execute({ statement, params, signal, write, limit }) {
			const request = {
				query: statement, abort_signal: signal,
				query_params: Object.fromEntries(params.map((value, index) => [`p${index}`, value])),
			};
			if (write) {
				const result = await client.command(request);
				return { columns: [], rows: [], affectedRows: result.summary?.written_rows };
			}
			const result = await client.query({
				...request, format: 'JSON',
				clickhouse_settings: { readonly: '1', max_result_rows: String(limit), result_overflow_mode: 'break' },
			});
			const response = await result.json<Record<string, unknown>>();
			return { columns: response.meta?.map((field) => field.name) ?? Object.keys(response.data[0] ?? {}), rows: response.data };
		},
		close: () => client.close(),
	});
}
