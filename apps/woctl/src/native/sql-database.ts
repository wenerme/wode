import { assertSQLAllowed, sqlQueryBody, type SqlAdapter, type SqlCallOptions, type SQLExecutionResult } from '@wener/common/service/sql';

export interface DatabaseOptions {
	database?: string;
	username?: string;
	password?: string;
	readOnly: boolean;
	timeoutMs: number;
	maxRowLimit: number;
}

export interface DatabaseRequest {
	statement: string;
	params: readonly unknown[];
	write: boolean;
	signal: AbortSignal;
	limit: number;
}

/** The drivers share cancellation and DTOs, but own binding, transactions and metadata SQL. */
export function createDatabaseAdapter(options: DatabaseOptions & {
	dialect: 'mysql' | 'clickhouse';
	tables: string;
	columns: string;
	execute(request: DatabaseRequest): Promise<Omit<SQLExecutionResult, 'durationMs'>>;
	close(): Promise<void>;
}): SqlAdapter {
	const active = new Set<AbortController>();
	let closing: Promise<void> | undefined;
	const { dialect, maxRowLimit } = options;
	function page({ limit = Math.min(100, maxRowLimit), offset = 0 }: { limit?: number; offset?: number }) {
		if (!Number.isSafeInteger(limit) || limit < 1 || limit > maxRowLimit || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(offset + limit))
			throw new TypeError('Invalid SQL pagination');
		return { limit, offset };
	}
	async function run(statement: string, params: readonly unknown[] = [], call: SqlCallOptions = {}, limit = maxRowLimit, write = false): Promise<SQLExecutionResult> {
		if (closing) throw new Error('SQL connection is closed');
		if (call.signal?.aborted) throw new DOMException('SQL request aborted', 'AbortError');
		const timeout = call.timeoutMs ?? options.timeoutMs;
		if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 3_600_000) throw new TypeError('Invalid SQL timeout');
		const start = performance.now();
		const controller = new AbortController();
		const { signal } = controller;
		active.add(controller);
		const abort = () => controller.abort();
		const { promise: cancelled, reject } = Promise.withResolvers<never>();
		const stop = () => reject(new Error('SQL request cancelled'));
		let expired = false;
		const timer = setTimeout(() => { expired = true; abort(); }, timeout);
		call.signal?.addEventListener('abort', abort, { once: true });
		signal.addEventListener('abort', stop, { once: true });
		try {
			const operation = Promise.resolve().then(() => {
				signal.throwIfAborted();
				return options.execute({ statement, params, signal, limit, write });
			});
			const result = await Promise.race([operation, cancelled]);
			signal.throwIfAborted();
			return { ...result, rows: result.rows.slice(0, limit), durationMs: performance.now() - start };
		} catch {
			if (closing) throw new Error('SQL connection is closed');
			if (expired) throw new DOMException('SQL request timed out', 'TimeoutError');
			if (signal.aborted) throw new DOMException('SQL request aborted', 'AbortError');
			throw new Error('SQL request failed');
		} finally {
			clearTimeout(timer);
			call.signal?.removeEventListener('abort', abort);
			signal.removeEventListener('abort', stop);
			active.delete(controller);
		}
	}
	return {
		dialect,
		async ping(call) {
			const result = await run('SELECT version() AS version', [], call, 1);
			return { ok: true, version: String(result.rows[0]?.version ?? ''), durationMs: result.durationMs };
		},
		async query(input, call) {
			const { text, selectable } = sqlQueryBody(input.statement, dialect);
			const { limit, offset } = page(input);
			if (selectable) return run(`SELECT * FROM (${text}\n) AS __woctl LIMIT ${limit} OFFSET ${offset}`, input.params, call, limit);
			const result = await run(`${text}\n`, input.params, call, limit + offset);
			return { ...result, rows: result.rows.slice(offset) };
		},
		async exec(input, call) {
			if (options.readOnly) throw new Error('SQL service is read-only');
			assertSQLAllowed(input.statement, false, dialect);
			return run(input.statement, input.params, call, maxRowLimit, true);
		},
		async listObject(input = {}, call) {
			const { limit, offset } = page(input);
			const schema = input.parent?.schema ?? input.parent?.name ?? options.database ?? '';
			const result = await run(`${options.tables} ORDER BY table_name LIMIT ${limit} OFFSET ${offset}`, [schema, input.search ?? ''], call, limit);
			return result.rows.map((row) => ({
				name: String(row.table_name), schema: String(row.schema_name),
				type: /view$/iu.test(String(row.table_type)) ? 'view' : 'table',
				comment: row.comment ? String(row.comment) : undefined,
			}));
		},
		async describeObject({ object }, call) {
			const schema = object.schema ?? options.database ?? '';
			const result = await run(`${options.columns} ORDER BY ordinal LIMIT ${maxRowLimit}`, [schema, object.name], call);
			if (!result.rows.length) throw new Error('SQL object not found');
			return {
				object: { name: object.name, schema: String(result.rows[0]!.schema_name), type: 'table' },
				children: result.rows.map((row) => ({
					name: String(row.column_name), type: 'column',
					attributes: {
						dataType: row.column_type, nullable: /^(yes|1|true)$/iu.test(String(row.is_nullable)),
						defaultValue: row.default_value, ordinal: Number(row.ordinal),
					},
				})),
				durationMs: result.durationMs,
			};
		},
		close() {
			if (!closing) {
				closing = Promise.resolve().then(() => options.close()).catch(() => { throw new Error('SQL close failed'); });
				for (const controller of active) controller.abort();
			}
			return closing;
		},
	};
}
