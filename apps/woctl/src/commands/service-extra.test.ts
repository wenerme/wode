import type { ServiceProvider, ServiceRuntimeClient } from '@wener/common/service';
import { createMemoryCliConfigStore, parseCliConfig } from 'common/context';
import { describe, expect, it, vi } from 'vitest';
import { APP_NAME } from '../const';
import { createWebCli } from '../web';

function output() {
	const lines: string[] = [];
	return {
		lines,
		io: {
			signal: new AbortController().signal,
			columns: 400,
			stdout: (text: string) => {
				lines.push(text);
			},
		},
	};
}
function serviceConfig() {
	return parseCliConfig({ services: [{ name: 'system', type: 'system' }], defaults: { system: 'system' } });
}

describe('service discovery and defaults', () => {
	it('uses the shared output selection for renderer DSL and explicit example projections', async () => {
		const cli = createWebCli({ config: createMemoryCliConfigStore(serviceConfig()) });
		const { io, lines } = output();
		await cli.executeLine("service inspect system --format 'json(name)'", io);
		expect(lines).toHaveLength(1);
		expect(JSON.parse(lines.pop() ?? '')).toEqual([{ name: 'info' }, { name: 'echo' }]);
		await cli.executeLine('service inspect system --format example', io);
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain(`${APP_NAME} service call`);
		expect(lines[0]).not.toContain('Call examples:');
	});
	it('prints complete examples at 80 columns and preserves their selected context', async () => {
		const initial = serviceConfig();
		initial.contexts.other = { services: { gateway: { provider: 'system', readOnly: true } }, defaults: {} };
		const cli = createWebCli({ config: createMemoryCliConfigStore(initial) });
		const { io, lines } = output();
		await cli.executeLine('service inspect gateway --context other', { ...io, columns: 80 });
		const example = lines
			.join('\n')
			.split('\n')
			.find((line) => line.startsWith(`${APP_NAME} service call`) && line.includes("'echo'"));
		expect(example).toContain("--context 'other'");
		expect(example).toContain('--input');
		expect(example).not.toContain('--...');
		await cli.executeLine((example ?? '').replace(new RegExp(`^${APP_NAME} `), ''), io);
		expect(JSON.parse(lines.pop() ?? '')).toEqual({ text: '<text>' });
	});
	it('keeps default changes within the selected context and validates provider/service pairs', async () => {
		const config = createMemoryCliConfigStore(serviceConfig());
		const cli = createWebCli({ config });
		const { io, lines } = output();
		await cli.executeLine('service add second --type system', io);
		await cli.executeLine('service default set system second', io);
		await cli.executeLine('context create other', io);
		await cli.executeLine('service default set system system --context other', io);
		expect((await config.load()).contexts.local.defaults.system).toBe('second');
		await expect(cli.executeLine('service default set http system', io)).rejects.toThrow('provider');
		await expect(cli.executeLine('service default set system absent', io)).rejects.toThrow('Unknown service');
		await cli.executeLine('service default unset system', io);
		await cli.executeLine('service default show --json', io);
		expect(JSON.parse(lines.pop() ?? '')).toEqual({ system: 'system' });
		expect((await config.load()).contexts.other.defaults.system).toBe('system');
	});
	it('adds generic service fields and validates provider options before saving', async () => {
		const config = createMemoryCliConfigStore(serviceConfig());
		const cli = createWebCli({ config });
		const { io } = output();
		await cli.executeLine(
			'service add observe --type openobserve --base-url https://observe.example.test --title Observability --header x-tenant=default --option organization=default --option timeoutMs=1000',
			io,
		);
		const saved = await config.load();
		expect(saved.contexts.local.services.observe).toMatchObject({
			type: 'openobserve',
			baseUrl: 'https://observe.example.test',
			title: 'Observability',
			headers: { 'x-tenant': 'default' },
			options: { organization: 'default', timeoutMs: 1000 },
		});
		await expect(cli.executeLine('service add invalid --type openobserve --option unsupported=true', io)).rejects.toThrow(
			'Invalid options for service type',
		);
	});
	it('inspects configured provider options without opening a service connection', async () => {
		const config = createMemoryCliConfigStore(parseCliConfig({
			services: [{ name: 'observe', type: 'openobserve', baseUrl: 'https://observe.example.test', options: { organization: 'default' } }],
		}));
		const cli = createWebCli({ config });
		const { io, lines } = output();
		await cli.executeLine('service inspect observe --options --json', io);
		const value = JSON.parse(lines.pop() ?? '');
		expect(value.service).toMatchObject({ name: 'observe', type: 'openobserve', configuredOptionKeys: ['organization'] });
		expect(value.service.optionsSchema.properties.organization).toEqual({ type: 'string' });
	});
	it('shows service type metadata without loading configuration or credentials', async () => {
		const cli = createWebCli({ config: createMemoryCliConfigStore(parseCliConfig({})) });
		const { io, lines } = output();
		await cli.executeLine('service type openobserve --json', io);
		const value = JSON.parse(lines.pop() ?? '');
		expect(value).toMatchObject({ name: 'openobserve', aliases: ['oo'], capabilities: ['openobserve'] });
		expect(value.optionsSchema.properties.organization).toEqual({ type: 'string' });
	});
	it('renders a service options schema as a TypeScript type alias', async () => {
		const cli = createWebCli({ config: createMemoryCliConfigStore(parseCliConfig({})) });
		const { io, lines } = output();
		await cli.executeLine('service type openobserve --typescript', io);
		expect(lines.join('')).toContain('export type OpenObserveServiceOptions =');
		expect(lines.join('')).toContain('organization?: string');
	});
	it('renders service method contracts for Apollo', async () => {
		const cli = createWebCli({ config: createMemoryCliConfigStore(parseCliConfig({})) });
		const { io, lines } = output();
		await cli.executeLine('service type apollo --typescript', io);
		expect(lines.join('')).toContain('export type ApolloServiceOptions =');
		expect(lines.join('')).toContain('export interface ApolloService');
		expect(lines.join('')).toContain('readConfig(input:');
	});
	it('lists canonical types in name order through svc in both JSON and table output', async () => {
		const cli = createWebCli({ config: createMemoryCliConfigStore(parseCliConfig({})) });
		const { io, lines } = output();
		await cli.executeLine('svc type list --json', io);
		const rows = JSON.parse(lines.pop() ?? '') as Array<{ name: string; aliases: string[] }>;
		const names = rows.map((row) => row.name);
		expect(names).toContain('apollo');
		expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')));
		expect(rows).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ name: 'edge-tts', aliases: [] }),
				expect.objectContaining({ name: 's3', aliases: [] }),
			]),
		);
		await cli.executeLine('svc type list --output table', io);
		const table = (lines.pop() ?? '').trimEnd().split('\n');
		expect(table[0]).toMatch(/^TYPE\s+ALIASES\s+CAPABILITIES/u);
		expect(table.slice(1, -1).map((line) => line.split(/\s+/u)[0])).toEqual(names);
	});
	it('does not resolve the removed provider and S3 command aliases', async () => {
		const create = vi.fn(() => {
			throw new Error('Provider must not be opened');
		});
		const cli = createWebCli({ config: createMemoryCliConfigStore(parseCliConfig({})) });
		const { io } = output();
		for (const name of ['edge', 's3mini'])
			await expect(cli.execute(['svc', 'type', name, '--json'], io)).rejects.toThrow('Unknown service provider');
		await expect(cli.executeLine('s3mini --help', io)).rejects.toThrow('Unknown command');
		await cli.executeLine('s3 --help', io);

		// The removed names no longer reserve slots in the registry for custom providers.
		const custom = createWebCli({ providers: ['edge', 's3mini'].map((name) => ({ name, create })) });
		const result = output();
		for (const name of ['edge', 's3mini']) {
			await custom.execute(['svc', 'type', name, '--json'], result.io);
			expect(JSON.parse(result.lines.pop() ?? '')).toMatchObject({ name });
		}
		expect(create).not.toHaveBeenCalled();
	});
	it('builds nested provider options from dotted keys', async () => {
		const custom: ServiceProvider = {
			name: 'custom',
			optionsSchema: { safeParse: (value) => ({ success: true, data: value }) },
			create: () => ({ getSchema: async () => ({ tools: {} }), call: async () => ({}) }),
		};
		const config = createMemoryCliConfigStore(parseCliConfig({}));
		const cli = createWebCli({ config, providers: [custom] });
		const { io } = output();
		await cli.executeLine('service add custom --type custom --option auth.username=alice --option timeout=1000', io);
		expect((await config.load()).contexts.local.services.custom).toMatchObject({
			options: { auth: { username: 'alice' }, timeout: 1000 },
		});
	});
	it('discovers read-only tools, emits required-input examples and retains the original JSON schema', async () => {
		const schema = {
			tools: {
				read: {
					description: 'Read data',
					inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
					annotations: { readOnlyHint: true },
				},
				mutateTool: { inputSchema: {}, annotations: { readOnlyHint: false } },
			},
		};
		const call = vi.fn(async () => ({ ok: true }));
		const runtime: ServiceRuntimeClient = { getSchema: async () => schema, call };
		const cli = createWebCli({ runtime, config: createMemoryCliConfigStore(serviceConfig()) });
		const { io, lines } = output();
		await cli.executeLine('service inspect system --output describe', io);
		const discovery = lines.pop() ?? '';
		expect(discovery).toContain('read');
		expect(discovery).toContain('<path>');
		expect(discovery).not.toContain('mutateTool');
		await cli.executeLine('service inspect system --writable --output describe', io);
		expect(lines.pop()).toContain('mutateTool');
		await cli.executeLine('service inspect system --json', io);
		expect(JSON.parse(lines.pop() ?? '')).toEqual(schema);
		expect(call).not.toHaveBeenCalled();
	});
});
