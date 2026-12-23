import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { createServer } from 'node:http';
import { createServer as createTcpServer, type Socket } from 'node:net';
import {
	ClickHouseServiceProvider, SqlServiceProvider, SqlServiceCapability, createSqlService, isReadOnlySQL, resolveSqlDialect,
} from '@wener/common/service/sql';
import type { Connection } from 'mysql2/promise';
import { createNativeSqlDriver } from './sql';
import { createMysqlAdapter } from './sql-mysql';

const table = { schema_name: 'demo', table_name: 'events', table_type: 'View' };
const column = { schema_name: 'demo', column_name: 'id', column_type: 'UInt64', is_nullable: 1, ordinal: 1 };
const context = { name: 'fixture', context: { services: {} }, fetch: globalThis.fetch, sqlDriver: createNativeSqlDriver };
const base = { url: new URL('mysql://example.test/demo'), username: 'fixture', connectTimeoutMs: 500, timeoutMs: 1000, maxRowLimit: 5, readOnly: false };

export async function dialectFixture() {
	assert.equal(ClickHouseServiceProvider.name, 'clickhouse');
	assert.deepEqual(ClickHouseServiceProvider.provides, [SqlServiceCapability]);
	assert.equal(ClickHouseServiceProvider.operations?.query, SqlServiceProvider.operations?.query);
	assert.equal(ClickHouseServiceProvider.operations?.exec.tool.annotations?.writeRisk, 'high-risk-write');
	assert.equal(ClickHouseServiceProvider.contract, SqlServiceProvider.contract);
	assert.equal(resolveSqlDialect({ provider: 'pg' }), 'postgres');
	assert.equal(resolveSqlDialect({ provider: 'sql', options: { filename: ':memory:' } }), 'sqlite');
	for (const config of [
		{ provider: 'mysql' }, { provider: 'sql', options: { dialect: 'mysql' } },
	]) {
		const { sql } = await SqlServiceProvider.create({ ...context, config: { ...config, readOnly: true, baseUrl: base.url.href } });
		try {
			assert.equal(sql.dialect, 'mysql');
			await assert.rejects(sql.exec({ statement: 'SELECT 1' }), /read-only/u);
		} finally { await sql.close(); }
	}
	assert.equal(resolveSqlDialect({ provider: 'sql', baseUrl: base.url.href }), 'postgres');
	assert.throws(() => createMysqlAdapter({ ...base, url: new URL('mysql://example.test:0/demo') }, () => {
		throw new Error('Unexpected connection factory');
	}), /Invalid MySQL port/u);
	for (const [provider, dialect] of [['clickhouse', 'sqlite'], ['mysql', 'pg'], ['pg', 'sqlite'], ['sqlite', 'pg'], ['sql', 'clickhouse']]) {
		assert.throws(() => resolveSqlDialect({ provider, options: { dialect } }));
	}
	await assert.rejects(ClickHouseServiceProvider.create({
		...context, config: { provider: 'clickhouse', readOnly: true, options: { dialect: 'postgres' } },
		sqlDriver: () => { throw new Error('unexpected driver'); },
	}) as Promise<unknown>, /Invalid SQL service configuration/u);
	for (const statement of ['SELECT {p0:UInt64}', 'SELECT {p0:Array(String)} AS `names`', 'SELECT {p0:Nullable(Int32)}']) {
		assert.equal(isReadOnlySQL(statement, 'clickhouse'), true);
		assert.equal(isReadOnlySQL(statement, 'mysql'), false);
	}
	for (const statement of [
		'SELECT {p0:Identifier}',
		'SELECT arbitrary_function(1)',
		'SELECT * FROM system.numbers()',
		'SELECT 1 SETTINGS max_threads=1',
		'SELECT 1; SELECT 2',
		"WITH file(p) AS data SELECT data FROM (SELECT 'secret.txt' AS p)",
		'WITH sleepEachRow(x) AS s SELECT s FROM (SELECT 1 AS x)',
		"WITH getSetting(k) AS v SELECT v FROM (SELECT 'password' AS k)",
		'WITH arbitrary_func() AS x SELECT x',
		'WITH a AS (SELECT 1), file(p) AS b SELECT b',
	])
		assert.equal(isReadOnlySQL(statement, 'clickhouse'), false);
	assert.equal(isReadOnlySQL('WITH t(a, b) AS (SELECT 1, 2) SELECT a FROM t', 'clickhouse'), true);
}

export async function mysqlFixture() {
	const actions: string[] = [];
	let bound: unknown[] = [];
	let failure = false;
	const adapter = createMysqlAdapter({ ...base, ssl: true }, (config) => {
		assert.equal(config.multipleStatements, false);
		assert.deepEqual(config.ssl, { rejectUnauthorized: true, verifyIdentity: true });
		assert.equal(config.database, 'demo');
		return {
			connection: {
					async connect() {},
					query: async (sql: string) => actions.push(sql),
					async execute(sql: string, params: unknown[]) {
						actions.push(sql);
						bound = params;
						if (failure) throw new Error('private driver diagnostic');
						if (sql.startsWith('INSERT')) return [{ affectedRows: 1, insertId: '9007199254740993' }, []];
						const rows = sql.includes('information_schema.tables') ? [table] : sql.includes('information_schema.columns') ? [column]
							: sql.includes('version()') ? [{ version: '8.4' }] : [{ id: '42' }, { id: '43' }];
						return [rows, [{ name: 'id' }]];
					},
					commit: async () => actions.push('commit'), rollback: async () => actions.push('rollback'),
			} as unknown as Connection,
			destroy() { actions.push('destroy'); },
		};
	});
	const sql = createSqlService({ adapter, readOnly: false, maxRowLimit: 5 });
	try {
		const input = { statement: 'SELECT ? AS `id`; -- fixture', params: ['42'], limit: 1, offset: 2 };
		assert.deepEqual((await sql.query(input)).rows, [{ id: '42' }]);
		assert.deepEqual(bound, ['42']);
		assert.deepEqual(actions, ['START TRANSACTION READ ONLY', 'SELECT * FROM (SELECT ? AS `id`\n) AS __woctl LIMIT 1 OFFSET 2', 'commit', 'destroy']);
		await assert.rejects(sql.query({ ...input, limit: 6 }), /Invalid SQL service input/u);
		await assert.rejects(sql.query({ ...input, params: [Number.MAX_SAFE_INTEGER + 1] }), /safe integers/u);
		assert.equal(actions.includes('release'), false);
		assert.equal((await sql.ping()).version, '8.4');
		assert.equal((await sql.listObject({ search: 'eve' }))[0].type, 'view');
		assert.deepEqual(bound, ['demo', 'eve']);
		assert.equal((await sql.describeObject({ object: { name: 'events' } })).children?.[0].attributes?.nullable, true);
		assert.deepEqual(bound, ['demo', 'events']);
		const result = await sql.exec({ statement: 'INSERT INTO events VALUES (?)', params: [1] });
		assert.equal(result.affectedRows, 1);
		assert.equal(result.lastInsertId, '9007199254740993');
		assert.deepEqual(actions.slice(-2), ['INSERT INTO events VALUES (?)', 'destroy']);
		failure = true;
		await assert.rejects(adapter.ping(), { message: 'SQL request failed' });
		assert.deepEqual(actions.slice(-2), ['rollback', 'destroy']);
	} finally { await sql.close(); await sql.close(); }
	assert.equal(actions.filter((a) => a === 'destroy').length, 6);
}

export async function mysqlHardeningFixture() {
	const queried: string[] = [];
	let bound: unknown[] = [];
	let executeError: (Error & { code?: string; errno?: number }) | undefined;
	let lastConnectionEmitter: EventEmitter | undefined;
	const adapter = createMysqlAdapter(base, () => {
		const connEmitter = new EventEmitter();
		lastConnectionEmitter = connEmitter;
		return {
			connection: Object.assign(connEmitter, {
					async connect() { connEmitter.emit('error', new Error('handshake background error')); },
					async query(sql: string) {
						queried.push(sql);
						if (sql === 'START TRANSACTION READ ONLY') return [[], []];
						return [[{ Tables_in_demo: 'events' }], [{ name: 'Tables_in_demo' }]];
					},
					async execute(_sql: string, params: unknown[]) {
						bound = params;
						if (executeError) throw executeError;
						return [[{ ok: 1 }], [{ name: 'ok' }]];
					},
					commit: async () => undefined,
					rollback: async () => undefined,
			}) as unknown as Connection,
			destroy() {
				connEmitter.emit('error', new Error('socket destroyed'));
			},
		};
	});
	try {
		// ER_UNSUPPORTED_PS falls back to query() when values.length === 0 (both code and errno 1295).
		executeError = Object.assign(new Error('unsupported ps'), { code: 'ER_UNSUPPORTED_PS' });
		const showByCode = await adapter.query({ statement: 'SHOW TABLES' });
		assert.deepEqual(showByCode.rows, [{ Tables_in_demo: 'events' }]);
		assert.equal(queried.at(-1), 'SHOW TABLES\n');
		assert.equal(lastConnectionEmitter?.listenerCount('error'), 1);

		executeError = Object.assign(new Error('unsupported ps errno'), { errno: 1295 });
		const showByErrno = await adapter.query({ statement: 'SHOW TABLES' });
		assert.deepEqual(showByErrno.rows, [{ Tables_in_demo: 'events' }]);

		// NEVER fall back when values.length > 0.
		const queriesBefore = queried.length;
		await assert.rejects(adapter.query({ statement: 'SELECT ?', params: [1] }), { message: 'SQL request failed' });
		assert.equal(queried.slice(queriesBefore).every((sql) => sql === 'START TRANSACTION READ ONLY'), true);

		// bind(): Uint8Array -> Buffer, DAG allowed, circular and non-plain objects rejected.
		executeError = undefined;
		const full = new Uint8Array([9, 1, 2, 3, 9]);
		const slice = full.subarray(1, 4);
		const shared = { nested: 'ok' };
		const nullProto = Object.assign(Object.create(null), { key: 'val' });
		await adapter.query({ statement: 'SELECT ?, ?, ?, ?', params: [slice, [shared, shared], nullProto, Buffer.from([7])] });
		assert.equal(Buffer.isBuffer(bound[0]), true);
		assert.deepEqual(bound[0], Buffer.from([1, 2, 3]));
		assert.deepEqual(bound[1], [{ nested: 'ok' }, { nested: 'ok' }]);
		assert.deepEqual(bound[2], { key: 'val' });
		assert.deepEqual(bound[3], Buffer.from([7]));

		const circular: Record<string, unknown> = {};
		circular.self = circular;
		const circularArray: unknown[] = [];
		circularArray.push(circularArray);
		for (const bad of [circular, circularArray, new Map([['a', 1]]), new Set([1])]) {
			await assert.rejects(adapter.query({ statement: 'SELECT ?', params: [bad] }), { message: 'SQL request failed' });
		}
	} finally {
		await adapter.close();
	}
}

export async function cancellationFixture(mode: 'abort' | 'timeout' | 'close') {
	const started = Promise.withResolvers<void>();
	let destroyed = 0;
	const adapter = createMysqlAdapter(base, () => ({
		connection: {
			async connect() {},
			async query() {},
			execute() { started.resolve(); return new Promise<never>(() => {}); },
		} as unknown as Connection,
		destroy() { destroyed++; },
	}));
	const controller = new AbortController();
	try {
		const pending = adapter.query({ statement: 'SELECT 1' }, { signal: controller.signal, timeoutMs: mode === 'timeout' ? 15 : 1000 });
		const rejected = assert.rejects(pending, mode === 'abort' ? { name: 'AbortError' } : mode === 'timeout' ? { name: 'TimeoutError' } : /closed/u);
		await started.promise;
		if (mode === 'abort') controller.abort('private');
		if (mode === 'close') await adapter.close();
		await rejected;
		assert.equal(destroyed, 1);
	} finally { await adapter.close(); }
}

/** A TCP peer which never sends the MySQL greeting: no credentials or real database involved. */
export async function mysqlHandshakeCancellationFixture(mode: 'abort' | 'timeout' | 'close') {
	const accepted = Promise.withResolvers<void>();
	const disconnected = Promise.withResolvers<void>();
	const sockets = new Set<Socket>();
	const server = createTcpServer((socket) => {
		sockets.add(socket);
		socket.on('error', () => undefined);
		socket.once('close', () => { sockets.delete(socket); disconnected.resolve(); });
		accepted.resolve();
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	const address = server.address();
	assert.ok(address && typeof address === 'object');
	const adapter = createMysqlAdapter({ ...base, url: new URL(`mysql://127.0.0.1:${address.port}/demo`), connectTimeoutMs: 10_000, timeoutMs: 10_000 });
	const controller = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const request = adapter.query({ statement: 'SELECT 1' }, { signal: controller.signal, timeoutMs: mode === 'timeout' ? 1_000 : 9_000 });
		const rejected = assert.rejects(request, mode === 'abort' ? { name: 'AbortError' } : mode === 'timeout' ? { name: 'TimeoutError' } : /closed/u);
		await accepted.promise;
		if (mode === 'abort') controller.abort();
		const closing = mode === 'close' ? adapter.close() : rejected.then(() => adapter.close());
		await Promise.race([
			Promise.all([rejected, closing, disconnected.promise]),
			new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('MySQL handshake socket did not close')), 3_000); }),
		]);
	} finally {
		clearTimeout(timer);
		controller.abort();
		for (const socket of sockets) socket.destroy();
		await adapter.close();
		await new Promise<void>((resolve) => server.close(() => resolve()));
	}
}

export async function mysqlConcurrentCancellationFixture() {
	const opened: Array<{ destroyed: boolean; handshake: ReturnType<typeof Promise.withResolvers<void>> }> = [];
	const two = Promise.withResolvers<void>();
	const three = Promise.withResolvers<void>();
	const adapter = createMysqlAdapter(base, () => {
		const session = { destroyed: false, handshake: Promise.withResolvers<void>() };
		opened.push(session);
		if (opened.length === 2) two.resolve();
		if (opened.length === 3) three.resolve();
		return {
			connection: { connect: () => session.handshake.promise } as Connection,
			destroy() { session.destroyed = true; session.handshake.reject(new Error('fixture closed')); },
		};
	});
	const controllers = [new AbortController(), new AbortController(), new AbortController()];
	const requests = controllers.map((controller) => assert.rejects(adapter.query({ statement: 'SELECT 1' }, {
		signal: controller.signal, timeoutMs: 5_000,
	}), { name: 'AbortError' }));
	try {
		await two.promise;
		assert.equal(opened.length, 2);
		controllers[0]!.abort();
		await three.promise;
		assert.equal(opened[0]?.destroyed, true);
		assert.equal(opened[1]?.destroyed, false);
		assert.equal(opened[2]?.destroyed, false);
	} finally {
		for (const controller of controllers) controller.abort();
		await Promise.all(requests);
		await adapter.close();
	}
}

export async function clickHouseFixture() {
	const calls: { body: string; params: URLSearchParams; authorized: boolean }[] = [];
	const server = createServer(async (request, response) => {
		let body = '';
		for await (const chunk of request) body += chunk;
		const params = new URL(request.url!, 'http://localhost').searchParams;
		calls.push({ body, params, authorized: request.headers.authorization === `Basic ${Buffer.from('fixture:offline').toString('base64')}` });
		if (body.includes('bad_fixture')) { response.writeHead(500).end('private server diagnostic'); return; }
		if (body.includes('slow_fixture')) return;
		if (body.startsWith('INSERT')) {
			response.setHeader('x-clickhouse-summary', JSON.stringify({ written_rows: '1' }));
			response.end();
			return;
		}
		const data = body.includes('system.tables') ? [table] : body.includes('system.columns') ? [column]
			: body.includes('version()') ? [{ version: '25' }] : [{ id: '42' }, { id: '43' }];
		response.setHeader('content-type', 'application/json');
		response.end(JSON.stringify({ meta: [{ name: 'id', type: 'UInt64' }], data, rows: data.length }));
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	try {
		const address = server.address();
		assert(address && typeof address !== 'string');
		const config = { provider: 'clickhouse', baseUrl: `http://127.0.0.1:${address.port}`, readOnly: false,
			options: { username: 'fixture', password: 'offline', database: 'demo', maxRowLimit: 5 } };
		const { sql } = await ClickHouseServiceProvider.create({ ...context, config });
		try {
			assert.equal(sql.dialect, 'clickhouse');
			assert.equal((await sql.ping()).version, '25');
			const result = await sql.query({ statement: 'SELECT {p0:UInt64} AS `id`;', params: [42], limit: 1, offset: 2 });
			assert.deepEqual(result.rows, [{ id: '42' }]);
			assert.equal(calls[1].params.get('param_p0'), '42');
			assert.equal(calls[1].params.get('max_result_rows'), '1');
			assert.match(calls[1].body, /\{p0:UInt64\} AS `id`\n\) AS __woctl LIMIT 1 OFFSET 2/u);
			assert.equal((await sql.listObject({ search: 'eve' }))[0].name, 'events');
			assert.equal(calls[2].params.get('param_p1'), 'eve');
			assert.equal((await sql.describeObject({ object: { name: 'events' } })).children?.[0].name, 'id');
			assert.equal(calls[3].params.get('param_p1'), 'events');
			assert(calls.every((call) => call.authorized && call.params.get('database') === 'demo' && call.params.get('readonly') === '1'));
			assert.equal((await sql.exec({ statement: 'INSERT INTO events VALUES ({p0:UInt64})', params: [42] })).affectedRows, '1');
			assert.equal(calls[4].params.get('param_p0'), '42');
			await assert.rejects(sql.query({ statement: 'SELECT bad_fixture' }), { message: 'SQL operation failed' });
			await assert.rejects(sql.query({ statement: 'SELECT slow_fixture' }, { context: { timeoutMs: 30 } }), { message: 'SQL operation failed' });
		} finally { await sql.close(); }
		const { sql: readOnly } = await ClickHouseServiceProvider.create({ ...context, config: { ...config, readOnly: true } });
		try {
			const before = calls.length;
			await assert.rejects(readOnly.exec({ statement: 'SELECT 1' }), /read-only/u);
			assert.equal(calls.length, before);
		} finally { await readOnly.close(); }
	} finally {
		server.closeAllConnections();
		await new Promise<void>((resolve) => server.close(() => resolve()));
	}
}
