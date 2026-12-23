import { type ChildProcess, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveSqlBackend, type SqlAdapter, type SqlAdapterFactory, type SqlCallOptions } from '@wener/common/service/sql';
import { getSqliteWorkerCommand } from './sqlite-worker-command';

export const createNativeSqlDriver: SqlAdapterFactory = async ({ config }) => {
	const { dialect, options } = resolveSqlBackend(config);
	const timeoutMs = options.timeoutMs ?? 30_000;
	if (dialect === 'clickhouse' || dialect === 'mysql') {
		try {
			if (!config.baseUrl) throw new Error('Missing SQL endpoint');
			const connection = {
				...options, url: new URL(config.baseUrl), readOnly: config.readOnly !== false,
				timeoutMs, maxRowLimit: options.maxRowLimit ?? 10_000,
			};
			if (dialect === 'clickhouse') {
				const { createClickHouseAdapter } = await import('./sql-clickhouse');
				return createClickHouseAdapter(connection);
			}
			const { createMysqlAdapter } = await import('./sql-mysql');
			return createMysqlAdapter({ ...connection, ssl: options.ssl, connectTimeoutMs: options.connectTimeoutMs ?? 10_000 });
		} catch {
			throw new Error('Invalid SQL connection configuration');
		}
	}
	const connectTimeoutMs = options.connectTimeoutMs ?? 10_000;
	if (dialect === 'sqlite') {
		let filename = options.filename;
		if (filename === undefined && config.baseUrl !== undefined) {
			if (/^file:/iu.test(config.baseUrl)) filename = fileURLToPath(config.baseUrl);
			else if (/^sqlite:/iu.test(config.baseUrl)) filename = config.baseUrl.slice('sqlite:'.length);
			else throw new TypeError('SQLite requires a file: or sqlite: URL');
		}
		if (filename === undefined) filename = ':memory:';
		if (typeof filename !== 'string' || !filename || filename.includes('\0'))
			throw new TypeError('Invalid SQLite filename');
		return createSqliteAdapter({ filename, readOnly: config.readOnly, timeoutMs, busyTimeoutMs: connectTimeoutMs });
	}
	if (!config.baseUrl || !['postgres:', 'postgresql:'].includes(new URL(config.baseUrl).protocol))
		throw new TypeError('PostgreSQL requires a connection URL');
	const { createPostgresAdapter } = await import('./sql-postgres');
	return createPostgresAdapter({
		connectionString: config.baseUrl,
		ssl: options.ssl,
		timeoutMs,
		connectTimeoutMs,
	});
};

export function createSqliteAdapter(options: {
	filename: string;
	readOnly: boolean;
	timeoutMs: number;
	busyTimeoutMs: number;
}): SqlAdapter {
	let worker: ChildProcess | undefined;
	let closed = false;
	let closePromise: Promise<void> | undefined;
	let sequence = 0;
	const pending = new Map<number, { resolve(value: unknown): void; reject(error: unknown): void; cleanup(): void }>();
	function stop(error: unknown): Promise<void> {
		closed = true;
		for (const call of pending.values()) {
			call.cleanup();
			call.reject(error);
		}
		pending.clear();
		closePromise ??=
			!worker || worker.pid === undefined || worker.exitCode !== null || worker.signalCode !== null
				? Promise.resolve()
				: new Promise<void>((resolve) => {
						worker!.once('close', () => resolve());
						worker!.kill('SIGKILL');
					});
		return closePromise;
	}
	function run<T>(method: string, input: unknown, callOptions: SqlCallOptions = {}): Promise<T> {
		callOptions.signal?.throwIfAborted();
		if (closed) return Promise.reject(new Error('SQL connection is closed'));
		const timeoutMs = callOptions.timeoutMs ?? options.timeoutMs;
		if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 3_600_000) throw new TypeError('Invalid SQL timeout');
		if (!worker) {
			const { executable, args } = getSqliteWorkerCommand();
			const failure = new Error('SQL connection failed');
			try {
				worker = spawn(executable, args, {
					stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
					serialization: 'advanced',
				});
			} catch {
				void stop(failure);
				return Promise.reject(failure);
			}
			worker.on('error', () => {
				void stop(failure);
			});
			worker.on('exit', () => {
				void stop(new Error('SQL connection is closed'));
			});
			worker.on('message', ({ id, result, error }: { id: number; result: T; error?: string }) => {
				const call = pending.get(id);
				if (!call) return;
				pending.delete(id);
				call.cleanup();
				if (error) call.reject(new Error('SQL request failed'));
				else call.resolve(result);
			});
			worker.stderr?.resume();
			if (!worker.connected || typeof worker.send !== 'function') {
				void stop(failure);
				return Promise.reject(failure);
			}
			try {
				worker.send({ method: 'initialize', input: options }, (error) => {
					if (error) void stop(failure);
				});
			} catch {
				void stop(failure);
				return Promise.reject(failure);
			}
			if (closed) return Promise.reject(failure);
		}
		return new Promise<T>((resolve, reject) => {
			const id = ++sequence;
			const abort = () => {
				void stop(callOptions.signal?.reason ?? new Error('SQL request aborted'));
			};
			const timer = setTimeout(() => {
				void stop(new DOMException('SQL request timed out', 'TimeoutError'));
			}, timeoutMs);
			pending.set(id, {
				resolve: (value) => resolve(value as T),
				reject,
				cleanup: () => {
					clearTimeout(timer);
					callOptions.signal?.removeEventListener('abort', abort);
				},
			});
			callOptions.signal?.addEventListener('abort', abort, { once: true });
			try {
				worker!.send({ id, method, input }, (error) => {
					if (error) void stop(new Error('SQL connection failed'));
				});
			} catch {
				void stop(new Error('Invalid SQL input'));
			}
		});
	}
	return {
		dialect: 'sqlite',
		ping: (options) => run('ping', {}, options),
		query: (input, options) => run('query', input, options),
		exec: (input, options) => run('exec', input, options),
		listObject: (input = {}, options) => run('listObject', input, options),
		describeObject: (input, options) => run('describeObject', input, options),
		close: () => stop(new Error('SQL connection is closed')),
	};
}
