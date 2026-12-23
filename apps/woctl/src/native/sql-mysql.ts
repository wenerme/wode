import { Socket } from 'node:net';
import { createConnection, type ConnectionOptions } from 'mysql2';
import type { Connection, ExecuteValues } from 'mysql2/promise';
import { createDatabaseAdapter, type DatabaseOptions } from './sql-database';

function ignoreErrors(emitter: unknown) {
	if (typeof emitter === 'object' && emitter !== null && 'on' in emitter && typeof emitter.on === 'function')
		emitter.on('error', () => undefined);
}

type MysqlSession = {
	connection: Pick<Connection, 'connect' | 'query' | 'execute' | 'commit' | 'rollback'>;
	destroy(): void | Promise<void>;
};

function createMysqlSession(config: ConnectionOptions): MysqlSession {
	// mysql2's destroy() ends its stream, but a pending TCP/TLS handshake or an
	// unresponsive peer needs a hard socket teardown. Own the public stream.
	const socket = new Socket();
	const { promise: closed, resolve } = Promise.withResolvers<void>();
	socket.once('close', resolve);
	ignoreErrors(socket);
	const driver = createConnection({ ...config, stream: socket });
	ignoreErrors(driver);
	function destroy() {
		try {
			driver.destroy();
		} catch {
			// The owned socket below is the actual resource; a driver cleanup error must not replace the request error.
		} finally {
			// The error also settles pending driver callbacks after destroy() has
			// marked the connection closed (a plain close event is then ignored).
			socket.destroy(new Error('MySQL session discarded'));
		}
		return closed;
	}
	try {
		const connection = driver.promise();
		socket.setNoDelay(true);
		socket.setKeepAlive(true);
		socket.connect(config.port!, config.host!);
		return { connection, destroy };
	} catch (error) {
		void destroy();
		throw error;
	}
}

function isUnsupportedPreparedStatementError(error: unknown): boolean {
	if (typeof error !== 'object' || error === null) return false;
	const { code, errno } = error as { code?: unknown; errno?: unknown };
	return code === 'ER_UNSUPPORTED_PS' || errno === 1295;
}

function bind(value: unknown, seen = new WeakSet<object>()): ExecuteValues {
	if (
		value === null ||
		typeof value === 'string' ||
		typeof value === 'boolean' ||
		typeof value === 'bigint' ||
		(typeof value === 'number' && Number.isFinite(value)) ||
		value instanceof Date ||
		Buffer.isBuffer(value)
	)
		return value;
	if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
	if (typeof value === 'object') {
		if (seen.has(value)) throw new TypeError('Circular MySQL parameter');
		if (Array.isArray(value)) {
			seen.add(value);
			try {
				return value.map((item) => bind(item, seen));
			} finally {
				seen.delete(value);
			}
		}
		const proto = Object.getPrototypeOf(value);
		if (proto === Object.prototype || proto === null) {
			seen.add(value);
			try {
				return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, bind(item, seen)]));
			} finally {
				seen.delete(value);
			}
		}
	}
	throw new TypeError('Invalid MySQL parameter');
}

export function createMysqlAdapter(options: DatabaseOptions & {
	url: URL;
	ssl?: boolean;
	connectTimeoutMs: number;
}, sessionFactory: (config: ConnectionOptions) => MysqlSession = createMysqlSession) {
	const { url } = options;
	if (url.protocol !== 'mysql:' || !url.hostname || url.search || url.hash || url.pathname.slice(1).includes('/'))
		throw new TypeError('Invalid MySQL URL');
	const port = Number(url.port || 3306);
	if (!Number.isInteger(port) || port < 1 || port > 65535) throw new TypeError('Invalid MySQL port');
	const database = options.database ?? (decodeURIComponent(url.pathname.slice(1)) || undefined);
	const config: ConnectionOptions = {
		host: url.hostname.replace(/^\[|\]$/gu, ''), port, database,
		user: options.username ?? decodeURIComponent(url.username), password: options.password ?? decodeURIComponent(url.password),
		connectTimeout: options.connectTimeoutMs,
		ssl: options.ssl ? { rejectUnauthorized: true, verifyIdentity: true } : undefined,
		multipleStatements: false, flags: ['-LOCAL_FILES'],
		supportBigNumbers: true, bigNumberStrings: true, dateStrings: true,
	};
	// Every operation discards its session. Keep the old pool's two-connection
	// bound without having to acquire an uncancellable pooled connection.
	const active = new Set<Promise<void>>();
	const waiting = new Set<() => void>();
	function reserve() {
		const { promise, resolve } = Promise.withResolvers<void>();
		active.add(promise);
		const released = () => {
			active.delete(promise);
			const next = waiting.values().next().value;
			if (next) { waiting.delete(next); next(); }
		};
		void promise.then(released, released);
		return (cleanup: Promise<void>) => resolve(cleanup);
	}
	async function acquire(signal: AbortSignal): Promise<ReturnType<typeof reserve>> {
		signal.throwIfAborted();
		if (active.size < 2) return reserve();
		return new Promise((resolve, reject) => {
			const abort = () => { waiting.delete(next); reject(signal.reason); };
			const next = () => {
				signal.removeEventListener('abort', abort);
				resolve(reserve());
			};
			waiting.add(next);
			signal.addEventListener('abort', abort, { once: true });
		});
	}
	return createDatabaseAdapter({
		...options, database, dialect: 'mysql',
		tables: `SELECT TABLE_SCHEMA AS schema_name, TABLE_NAME AS table_name, TABLE_TYPE AS table_type, TABLE_COMMENT AS comment
			FROM information_schema.tables WHERE TABLE_SCHEMA = COALESCE(NULLIF(?, ''), DATABASE()) AND LOCATE(LOWER(?), LOWER(TABLE_NAME)) > 0`,
		columns: `SELECT TABLE_SCHEMA AS schema_name, COLUMN_NAME AS column_name, COLUMN_TYPE AS column_type, IS_NULLABLE AS is_nullable,
			COLUMN_DEFAULT AS default_value, ORDINAL_POSITION AS ordinal FROM information_schema.columns
			WHERE TABLE_SCHEMA = COALESCE(NULLIF(?, ''), DATABASE()) AND TABLE_NAME = ?`,
		async execute({ statement, params, signal, write }) {
			const values = params.map((item) => bind(item));
			const release = await acquire(signal);
			let session: MysqlSession | undefined;
			let discarded: Promise<void> | undefined;
			function discard() {
				if (!discarded) {
					discarded = (async () => { await session?.destroy(); })();
					release(discarded);
				}
				return discarded;
			}
			const abort = () => { if (session) void discard(); };
			signal.addEventListener('abort', abort, { once: true });
			try {
				signal.throwIfAborted();
				session = sessionFactory(config);
				const { connection } = session;
				ignoreErrors(connection);
				signal.throwIfAborted();
				await connection.connect();
				signal.throwIfAborted();
				try {
					if (!write) await connection.query('START TRANSACTION READ ONLY');
					signal.throwIfAborted();
					const [rows, fields] = await (async () => {
						try {
							return await connection.execute(statement, values);
						} catch (error) {
							if (values.length === 0 && isUnsupportedPreparedStatementError(error)) {
								signal.throwIfAborted();
								return await connection.query(statement);
							}
							throw error;
						}
					})();
					signal.throwIfAborted();
					if (!write) await connection.commit();
					if (Array.isArray(rows)) {
						if (rows.some(Array.isArray)) throw new Error('Multiple result sets are unsupported');
						return { columns: (fields ?? []).map((field) => field.name), rows: rows as Record<string, unknown>[] };
					}
					return {
						columns: [], rows: [], affectedRows: rows.affectedRows,
						lastInsertId: rows.insertId ? String(rows.insertId) : undefined,
					};
				} catch (error) {
					if (!write && !signal.aborted) await connection.rollback().catch(() => undefined);
					throw error;
				}
			} finally {
				signal.removeEventListener('abort', abort);
				// A transaction boundary does not clear connection state. Never reuse this session.
				await discard();
			}
		},
		async close() { await Promise.all(active); },
	});
}
