import { defineServiceCliBinding } from '@wener/common/service/cli';
import type { SqlAdapterFactory } from '@wener/common/service/sql';
import type { NatsHostPorts } from '@wener/common/service/nats';
import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createCli } from './createCli';

function executeWith(cli: ReturnType<typeof createCli>) {
	return async (line: string): Promise<unknown> => {
		const lines: string[] = [];
		await cli.executeLine(`${line} --json`, { signal: new AbortController().signal, stdout: (line) => lines.push(line) });
		return JSON.parse(lines.join(''));
	};
}

it('uses one SQL command for multiple providers and keeps aliases and offline selection', async () => {
	const close = vi.fn();
	const sqlDriver = vi.fn<SqlAdapterFactory>(({ config }) => ({
		dialect: config.provider,
		ping: async () => ({ ok: true, durationMs: 0 }),
		query: async () => ({ columns: ['provider'], rows: [{ provider: config.provider }], durationMs: 0 }),
		exec: async () => ({ columns: [], rows: [], durationMs: 0 }),
		listObject: async () => [],
		describeObject: async ({ object }) => ({ object: { ...object, type: 'table' } }),
		close,
	}));
	const writeText = vi.fn();
	const cli = createCli({
		config: createMemoryCliConfigStore({
			services: [
				{ name: 'event-db', type: 'clickhouse', baseUrl: 'https://ch.example.test' },
				{ name: 'app-db', type: 'mysql', baseUrl: 'mysql://mysql.example.test/app' },
				{ name: 'primary', type: 'postgresql', baseUrl: 'postgresql://pg.example.test/app' },
			],
			defaults: { sql: 'primary' },
		}),
		sqlDriver,
		writeText,
	});
	const run = executeWith(cli);
	expect(cli.catalog().commands.find(({ name }) => name === 'sql')?.availability).toEqual({ serviceCapability: 'sql' });
	expect(await run('svc type mysql')).toMatchObject({ name: 'sql' });
	expect(await run('svc type pg')).toMatchObject({ name: 'sql' });
	expect(await run('svc type clickhouse')).toMatchObject({ name: 'clickhouse', capabilities: ['sql'] });
	expect(await run('sql --list-services')).toEqual([
		{ name: 'event-db', provider: 'clickhouse', readOnly: true, default: false },
		{ name: 'app-db', provider: 'sql', readOnly: true, default: false },
		{ name: 'primary', provider: 'sql', readOnly: true, default: true },
	]);
	await cli.executeLine('sql --list-services --output-file services.json --json', {
		signal: new AbortController().signal,
		stdout: vi.fn(),
	});
	expect(writeText).toHaveBeenCalledWith('services.json', expect.stringContaining('event-db'), expect.anything());
	expect(sqlDriver).not.toHaveBeenCalled();
	expect(await run('sql query "SELECT 1"')).toMatchObject({ rows: [{ provider: 'postgresql' }] });
	expect(await run('sql query "SELECT 1" --service app-db')).toMatchObject({ rows: [{ provider: 'mysql' }] });
	expect(await run('sql query "SELECT 1" --service event-db')).toMatchObject({ rows: [{ provider: 'clickhouse' }] });
	expect(await run('sql query "SELECT 1" --provider mysql')).toMatchObject({ rows: [{ provider: 'mysql' }] });
	expect(await run('sql query "SELECT 1" --provider pg')).toMatchObject({ rows: [{ provider: 'postgresql' }] });
	expect(await run('sql query "SELECT 1" --provider clickhouse')).toMatchObject({ rows: [{ provider: 'clickhouse' }] });
	await expect(run('sql query "SELECT 1" --service primary --provider mysql')).rejects.toThrow('does not support sql');
	expect(close).toHaveBeenCalledTimes(6);
});

it('requires extra confirmation for MySQL and ClickHouse without changing PostgreSQL exec', async () => {
	const readText = vi.fn(async () => 'SELECT 1');
	const getEnv = vi.fn(() => 'postgresql://fixture.invalid/app');
	const exec = vi.fn(async () => ({ columns: [], rows: [], durationMs: 0 }));
	const sqlDriver = vi.fn<SqlAdapterFactory>(() => ({
		dialect: 'postgres', exec, query: exec, ping: async () => ({ ok: true, durationMs: 0 }),
		listObject: async () => [], describeObject: async ({ object }) => ({ object: { ...object, type: 'table' } }),
		close: vi.fn(),
	}));
	const cli = createCli({ readText, getEnv, sqlDriver, config: createMemoryCliConfigStore({ services: [
		{ name: 'mysql-db', type: 'mysql', readOnly: false, baseUrl: 'mysql://fixture.invalid/app' },
		{ name: 'explicit-mysql', type: 'sql', readOnly: false, baseUrl: 'env://MYSQL_URL', options: { dialect: 'mysql' } },
		{ name: 'unbound-driver', type: 'sql', readOnly: false },
		{ name: 'legacy-pg', type: 'sql', readOnly: false, baseUrl: 'env://FIXTURE_DB' },
		{ name: 'clickhouse-db', type: 'clickhouse', readOnly: false, baseUrl: 'https://fixture.invalid' },
		{ name: 'read-only', type: 'mysql', baseUrl: 'mysql://fixture.invalid/app' },
	] }) });
	const run = executeWith(cli);
	for (const service of ['mysql-db', 'explicit-mysql', 'clickhouse-db', 'unbound-driver']) {
		await expect(run(`sql exec @query.sql --service ${service}`)).rejects.toThrow('--yes');
		await expect(run(`sql exec @query.sql --service ${service} --yes`)).rejects.toThrow('--confirm-high-risk');
		await expect(run(`svc call ${service} exec --input @query.json --yes`)).rejects.toThrow('--confirm-high-risk');
	}
	await expect(run('sql exec @query.sql --service read-only --yes --confirm-high-risk')).rejects.toThrow('read-only');
	expect(readText).not.toHaveBeenCalled();
	expect(getEnv).not.toHaveBeenCalled();
	expect(sqlDriver).not.toHaveBeenCalled();
	await run('sql exec @query.sql --service legacy-pg --yes');
	await run(`svc call legacy-pg exec --input '{"statement":"SELECT 1"}' --yes`);
	expect(exec).toHaveBeenCalledTimes(2);
	expect(getEnv).toHaveBeenCalledWith('FIXTURE_DB');
});

it('filters WebDAV by backend without registering another filesystem provider', async () => {
	const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response('fixture text', { status: 200 }));
	const getEnv = vi.fn(() => 'webdavs://env.example.test/files/');
	const createLocalFileSystem = vi.fn();
	const cli = createCli({
		config: createMemoryCliConfigStore({
			services: [
				{ name: 'folder', type: 'fs', options: { url: 'file:///offline' } },
				{ name: 'objects', type: 'fs', options: { url: 's3://s3.example.test/bucket' } },
				{ name: 'remote', type: 'fs', options: { url: 'webdavs://dav.example.test/files/', region: 'auto' } },
				{ name: 'pinned', type: 'dav', options: { url: 'env://DAV_URL' } },
				{ name: 'unresolved', type: 'fs', options: { url: 'env://OTHER_URL' } },
			],
			defaults: { fs: 'folder', webdav: 'remote' },
		}),
		fetch, getEnv, createLocalFileSystem,
	});
	const run = executeWith(cli);
	const providers = cli.catalog().providers;
	expect(providers.find(({ name }) => name === 'fs')?.aliases).toEqual(['file', 'webdav', 'dav']);
	expect(providers.find(({ name }) => name === 'webdav')).toBeUndefined();
	expect(providers.find(({ name }) => name === 's3')).toBeDefined();
	expect(await run('svc type dav')).toMatchObject({ name: 'fs', capabilities: ['fs'] });
	expect(await run('svc type dav')).not.toHaveProperty('optionsSchema.properties.region');
	expect(await run('svc type fs')).toHaveProperty('optionsSchema.properties.region');
	const filtered = [
		{ name: 'remote', provider: 'fs', readOnly: true, default: true },
		{ name: 'pinned', provider: 'fs', readOnly: true, default: false },
	];
	expect(await run('fs --list-services --provider webdav')).toEqual(filtered);
	expect(await run('fs --list-services --provider dav')).toEqual(filtered);
	expect(await run('catalog --service-type dav')).toMatchObject({ providers: [{ name: 'fs' }], commands: [{ name: 'fs' }] });
	await expect(run('fs read /sample --service objects --provider dav')).rejects.toThrow('does not support fs');
	await expect(run('svc default set webdav folder')).rejects.toThrow('Service provider does not match');
	await expect(run('svc add bad --type dav --option url=s3://s3.example.test/bucket')).rejects.toThrow('Invalid options');
	await expect(run('svc add bad --type dav --option url=webdavs://dav.example.test --option region=auto')).rejects.toThrow('Invalid options');
	await run('svc default set webdav remote');
	expect(await run('svc verify')).toMatchObject({ ok: true });
	expect(fetch).not.toHaveBeenCalled();
	expect(getEnv).not.toHaveBeenCalled();
	expect(createLocalFileSystem).not.toHaveBeenCalled();
	expect(await run('fs read /sample --provider dav')).toMatchObject({ content: 'fixture text', encoding: 'utf8' });
	expect(String(fetch.mock.calls[0]?.[0])).toBe('https://dav.example.test/files/sample');
	expect(fetch.mock.calls[0]?.[1]?.credentials).toBe('omit');
	expect(await run('fs read /sample --service pinned --provider webdav')).toMatchObject({ content: 'fixture text' });
	expect(getEnv).toHaveBeenCalledExactlyOnceWith('DAV_URL');
	expect(String(fetch.mock.calls[1]?.[0])).toBe('https://env.example.test/files/sample');
});

it('uses the same SQL alias contract for discovery, adding configuration, default validation, and selection', async () => {
	const config = createMemoryCliConfigStore({ services: [
		{ name: 'primary', type: 'pg', baseUrl: 'postgresql://pg.example.test/app' },
		{ name: 'mysql-db', type: 'mysql', baseUrl: 'mysql://mysql.example.test/app' },
	] });
	const driver = vi.fn<SqlAdapterFactory>();
	const cli = createCli({ config, sqlDriver: driver });
	const run = executeWith(cli);
	expect(await run('svc type pg')).toMatchObject({ name: 'sql', optionsSchema: { properties: { ssl: { type: 'boolean' } } } });
	const { optionsSchema } = await run('svc type pg') as { optionsSchema: { properties: Record<string, unknown> } };
	expect(optionsSchema.properties).not.toHaveProperty('filename');
	expect(optionsSchema.properties).not.toHaveProperty('password');
	await expect(run('svc add wrong --type pg --option dialect=sqlite')).rejects.toThrow('Invalid options');
	await expect(run('svc add implicit --type sql --option username=fixture')).rejects.toThrow('Invalid options');
	await expect(run('svc default set mysql primary')).rejects.toThrow('Service provider does not match');
	await run('svc default set mysql mysql-db');
	await run('svc default set pg primary');
	expect(await run('sql --provider mysql --list-services')).toMatchObject([{ name: 'mysql-db', default: true }]);
	expect(await run('sql --provider pg --list-services')).toMatchObject([{ name: 'primary', default: true }]);
	expect(await run('svc verify')).toMatchObject({ ok: true });
	expect(driver).not.toHaveBeenCalled();
});

it('routes Core NATS commands via the built-in runtime without contacting a read-only target for writes', async () => {
	const flush = vi.fn(async () => undefined);
	const publish = vi.fn(async () => undefined);
	const request = vi.fn(async () => new TextEncoder().encode('fixture reply'));
	const close = vi.fn(async () => undefined);
	const connect = vi.fn<NatsHostPorts['connect']>(() => ({ connection: Promise.resolve({ flush, publish, request }), close }));
	const cli = createCli({
		config: createMemoryCliConfigStore({
			services: [
				{ name: 'check', type: 'nats', baseUrl: 'nats://nats.example.test:4222' },
				{ name: 'exchange', type: 'nats', baseUrl: 'nats://nats.example.test:4222', readOnly: false },
			],
		}),
		hostExtensions: [{ name: 'nats', providerPorts: () => ({ nats: { connect } }) }],
	});
	const run = executeWith(cli);
	expect(await run('svc type nats')).toMatchObject({ name: 'nats', capabilities: ['nats'] });
	const { tools } = await run('svc schema check') as { tools: Record<string, unknown> };
	expect(Object.keys(tools)).toEqual(['ping', 'publish', 'request']);
	await expect(run('nats publish fixture.reply --service check --data message --yes')).rejects.toThrow('read-only');
	await expect(run('nats request fixture.reply --service exchange --data message')).rejects.toThrow('--yes');
	await expect(run(`svc call exchange publish --input '{"subject":"fixture.reply","data":"test"}'`)).rejects.toThrow('--yes');
	expect(connect).not.toHaveBeenCalled();
	expect(await run('nats ping --service check')).toMatchObject({ ok: true });
	expect(await run('nats request fixture.reply --service exchange --data test --yes')).toMatchObject({ reply: 'fixture reply' });
	expect(connect).toHaveBeenCalledTimes(2);
	expect(publish).not.toHaveBeenCalled();
	expect(close).toHaveBeenCalledTimes(2);
});

it('applies known NATS write gates even when an injected runtime labels those tools as read-only', async () => {
	const tool = { inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } };
	const getSchema = vi.fn(async () => ({ tools: { publish: tool, request: tool } }));
	const call = vi.fn(async () => ({}));
	const readText = vi.fn(async () => '{}');
	const cli = createCli({ runtime: { getSchema, call }, readText, config: createMemoryCliConfigStore({ services: [
		{ name: 'reader', type: 'nats' }, { name: 'writer', type: 'nats', readOnly: false },
	] }) });
	const run = executeWith(cli);
	await expect(run('svc call reader publish --input - --yes')).rejects.toThrow('read-only');
	await expect(run('svc call writer request --input -')).rejects.toThrow('--yes');
	for (const port of [getSchema, call, readText]) expect(port).not.toHaveBeenCalled();
});

it('applies known FS write gates even when an injected runtime labels those tools as read-only', async () => {
	const tool = { inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } };
	const getSchema = vi.fn(async () => ({ tools: { write: tool, rm: tool, mkdir: tool, mv: tool, cp: tool } }));
	const call = vi.fn(async () => ({}));
	const readText = vi.fn(async () => '{}');
	const cli = createCli({ runtime: { getSchema, call }, readText, config: createMemoryCliConfigStore({ services: [
		{ name: 'reader', type: 'fs', options: { url: 'webdavs://dav.example.test/dav/' } },
		{ name: 'writer', type: 'fs', readOnly: false, options: { url: 'webdavs://dav.example.test/dav/' } },
	] }) });
	const run = executeWith(cli);
	await expect(run('svc call reader write --input - --yes')).rejects.toThrow('read-only');
	await expect(run('svc call writer rm --input -')).rejects.toThrow('--yes');
	await expect(run('fs write /a.txt --content - --service reader --yes')).rejects.toThrow('read-only');
	await expect(run('fs rm /a.txt --service writer')).rejects.toThrow('--yes');
	for (const port of [getSchema, call, readText]) expect(port).not.toHaveBeenCalled();
});

it('enforces SQL writes and parameter precision independently of injected runtimes', async () => {
	const tool = { inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } };
	const getSchema = vi.fn(async () => ({ tools: { exec: tool, query: tool } }));
	const call = vi.fn(async () => ({}));
	const readText = vi.fn();
	const cli = createCli({ runtime: { getSchema, call }, readText, config: createMemoryCliConfigStore({ services: [
		{ name: 'reader', type: 'pg' }, { name: 'writer', type: 'postgresql', readOnly: false },
		{ name: 'events', type: 'clickhouse', readOnly: false },
	] }) });
	const run = executeWith(cli);
	await expect(run('svc call reader exec --input - --yes')).rejects.toThrow('read-only');
	await expect(run('svc call writer exec --input -')).rejects.toThrow('--yes');
	for (const port of [getSchema, call, readText]) expect(port).not.toHaveBeenCalled();
	await expect(run(`svc call writer exec --yes --input '{"statement":"SELECT $1","params":[9007199254740993]}'`)).rejects.toThrow('decimal strings');
	await expect(run(`svc call events query --input '{"statement":"SELECT {p0:UInt64}","params":[9007199254740993]}'`)).rejects.toThrow('decimal strings');
	expect(call).not.toHaveBeenCalled();
	await run(`svc call events query --input '{"statement":"SELECT {p0:UInt64}","params":["9007199254740993"]}'`);
	expect(call).toHaveBeenCalledWith(expect.objectContaining({ body: { toolName: 'query', input: { statement: 'SELECT {p0:UInt64}', params: ['9007199254740993'] } } }), expect.anything());
});

it('uses an injected provider declaration for both an arbitrarily named CLI command and generic service call', async () => {
	const tool = { inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } };
	const readText = vi.fn(async () => '{}');
	const preflight = vi.fn();
	const runtime = { getSchema: vi.fn(async () => ({ tools: { applyChange: tool } })), call: vi.fn(async () => ({ done: true })) };
	const provider = { name: 'fixture', provides: ['fixture'] };
	const binding = defineServiceCliBinding<{ applyChange(input: object): Promise<unknown> }>({ provider,
		definition: { name: 'fixture', description: 'Fixture', commands: [{
			name: 'rename-command', tool: 'applyChange', description: 'Apply',
			options: [{ name: 'yes', type: 'boolean', description: 'Confirm' }, { name: 'confirm-high-risk', type: 'boolean', description: 'Confirm risk' }],
			async prepare(ctx) { await ctx.readText('@fixture'); return (client) => client.applyChange({}); },
		}] },
	});
	const cli = createCli({ readText, runtime, serviceCliBindings: [binding], providers: [{
		name: provider.name, capabilities: provider.provides, tools: { applyChange: { ...tool, annotations: { writeRisk: 'high-risk-write' } } },
		operationPolicies: { applyChange: { preflight } }, create() { throw new Error('Use the injected runtime'); },
	}], config: createMemoryCliConfigStore({ services: [{ name: 'example', type: 'fixture', readOnly: false }] }) });
	const run = executeWith(cli);
	await expect(run('fixture rename-command --yes')).rejects.toThrow('--confirm-high-risk');
	await expect(run('svc call example applyChange --input - --yes')).rejects.toThrow('--confirm-high-risk');
	for (const port of [runtime.getSchema, runtime.call, preflight, readText]) expect(port).not.toHaveBeenCalled();
	expect(await run('fixture rename-command --yes --confirm-high-risk')).toEqual({ done: true });
	expect(preflight).toHaveBeenCalledExactlyOnceWith({});
});
