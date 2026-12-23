import { CliConfigError } from '@wener/common/service/config';
import { type McpHostPorts, McpServiceOptionsSchema, McpServiceProvider } from '@wener/common/service/mcp';
import { createServiceProviderAdapter } from '@wener/common/service/runtime';
import { createMemoryCliConfigStore } from 'common/context';
import { describe, expect, it, vi } from 'vitest';
import { createCli } from '../createCli';

function output() {
	const stdout: string[] = [];
	const stderr: string[] = [];
	return {
		stdout,
		stderr,
		io: {
			signal: new AbortController().signal,
			stdout: (text: string) => stdout.push(text),
			stderr: (text: string) => stderr.push(text),
		},
	};
}

type Connection = Awaited<ReturnType<McpHostPorts['connect']>>;

function fixtureConnection(): Connection {
	return {
		serverInfo: { name: 'fixture', version: '1' },
		async listTools() {
			return [{ name: 'echo', description: 'Echo', inputSchema: { type: 'object' } }];
		},
		async listResources() {
			return [{ uri: 'fixture://hello', name: 'hello', mimeType: 'text/plain' }];
		},
		async readResource(uri) {
			return { contents: [{ uri, text: 'hello' }] };
		},
		async callTool(_name, args) {
			return { content: [{ type: 'text', text: JSON.stringify(args) }] };
		},
		close: vi.fn(async () => undefined),
	};
}

function hostExtensions(connect: McpHostPorts['connect']) {
	return [{ name: 'mcp', providerPorts: () => ({ mcp: { connect } }) }];
}

function stdio(name: string, readOnly = true) {
	return { name, type: 'mcp', readOnly, options: { transport: 'stdio', command: 'fixture' } };
}

describe('MCP service', () => {
	const provider = createServiceProviderAdapter(McpServiceProvider);
	const http = { type: 'mcp', baseUrl: 'https://example.test/mcp', options: { transport: 'http' } };
	function fixture() {
		const connection = fixtureConnection();
		const connect = vi.fn<McpHostPorts['connect']>(async () => connection);
		const readText = vi.fn(async () => '{"message":"hello"}');
		const cli = createCli({
			hostExtensions: hostExtensions(connect), readText,
			config: createMemoryCliConfigStore({ services: [
				{ ...http, name: 'docs', headers: { 'X-Fixture': 'fixture-older-secret' },
					options: { ...http.options, headers: { 'x-fixture': 'fixture-secret' } } },
				{ ...http, name: 'off', enabled: false },
				{ type: 'mcp', name: 'local', readOnly: false,
					options: { transport: 'stdio', command: 'fixture', args: ['fixture-secret'], env: { KEY: 'fixture-secret' } } },
			] }),
		});
		async function run(line: string) {
			const out = output();
			await cli.executeLine(line, out.io);
			return out.stdout.join('');
		}
		return { run, connect, readText, connection };
	}

	it('keeps discovery static and validates transport-specific settings', async () => {
		const { run, connect } = fixture();
		const list = await run('mcp servers --json');
		expect(list).not.toContain('fixture-secret');
		expect(JSON.parse(list)).toMatchObject([{ name: 'docs', readOnly: true }, { name: 'off', enabled: false }, { name: 'local', readOnly: false }]);
		await expect(run('mcp tools off')).rejects.toThrow('disabled');
		await run('svc schema docs --json');
		await expect(run(`svc call docs listTools --input '{"command":"fixture"}'`)).rejects.toThrow('Invalid service input');
		expect(connect).not.toHaveBeenCalled();
		expect(provider.tools?.callTool.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
		expect(JSON.stringify(provider.optionsSchema?.jsonSchema)).toContain('stdio');
		for (const value of [
			{}, { transport: 'stdio' }, { transport: 'stdio', command: 'fixture', args: [42] },
			{ transport: 'http', command: 'fixture' }, { transport: 'http', url: 'file:///fixture' },
			{ transport: 'http', headers: { demo: 1 } }, { transport: 'http', timeout: 300_001 },
		]) expect(McpServiceOptionsSchema.safeParse(value).success).toBe(false);
	});

	it('applies both confirmations on generic svc call as well', async () => {
		const { run, connect, readText } = fixture();
		await expect(run('svc call docs callTool --input - --yes --confirm-high-risk')).rejects.toThrow('read-only');
		await expect(run('svc call local callTool --input -')).rejects.toThrow('--yes');
		await expect(run('svc call local callTool --input - --yes')).rejects.toThrow('--confirm-high-risk');
		expect(connect).not.toHaveBeenCalled();
		expect(readText).not.toHaveBeenCalled();
		const result = await run(`svc call local callTool --input '{"name":"echo","arguments":{"value":1}}' --yes --confirm-high-risk --json`);
		expect(JSON.parse(result)).toEqual({ content: [{ type: 'text', text: '{"value":1}' }] });
		expect(connect).toHaveBeenCalledOnce();
	});

	it('routes reads through the service host and closes each request', async () => {
		const { run, connect, connection } = fixture();
		expect(JSON.parse(await run('mcp info docs --json')).info.name).toBe('fixture');
		expect(connect).toHaveBeenCalledWith(expect.objectContaining({ transport: 'http', url: http.baseUrl,
			headers: { 'x-fixture': 'fixture-secret' } }), expect.any(AbortSignal));
		expect(await run('mcp tools')).toBe('docs/echo\nlocal/echo\n');
		expect(await run('mcp resources docs --json')).toContain('fixture://hello');
		expect(await run('mcp read docs fixture://hello --json')).toContain('hello');
		expect(await run('mcp grep echo --json')).toContain('docs');
		expect(connection.close).toHaveBeenCalledTimes(7);
	});

	it('checks writability and both confirmations before reading input or opening a connection', async () => {
		const { run, connect, readText, connection } = fixture();
		await expect(run('mcp call docs echo --input - --yes --confirm-high-risk')).rejects.toThrow('read-only');
		for (const flags of ['', '--yes', '--confirm-high-risk'])
			await expect(run(`mcp call local echo --input - ${flags}`)).rejects.toThrow('--yes and --confirm-high-risk');
		expect(readText).not.toHaveBeenCalled();
		expect(connect).not.toHaveBeenCalled();
		expect(await run('mcp call local echo --input - --yes --confirm-high-risk')).toContain('hello');
		expect(connect).toHaveBeenCalledWith(expect.objectContaining({ command: 'fixture', args: ['fixture-secret'] }), expect.any(AbortSignal));
		expect(connection.close).toHaveBeenCalledOnce();
	});

	it('routes configured MCP through an injected runtime without a local transport port', async () => {
		const call = vi.fn(async () => [{ name: 'from-remote' }]);
		const cli = createCli({
			config: createMemoryCliConfigStore({ services: [{ ...http, name: 'remote' }] }),
			runtime: { getSchema: async () => ({ tools: provider.tools! }), call },
		});
		expect((await cli.describe()).map(({ name }) => name)).toContain('mcp');
		const listed = output();
		await cli.executeLine('mcp tools remote', listed.io);
		expect(listed.stdout.join('')).toBe('from-remote\n');
		expect(call).toHaveBeenCalledExactlyOnceWith(
			{ params: { service: 'remote' }, body: { toolName: 'listTools', input: {} } }, expect.any(Object),
		);
	});

	it('cancels a pending request and closes even if the host ignores the signal', async () => {
		const connection = fixtureConnection();
		const started = Promise.withResolvers<AbortSignal>();
		connection.listTools = (signal) => {
			started.resolve(signal);
			return new Promise(() => {});
		};
		const { mcp } = await McpServiceProvider.create({ name: 'demo', config: { ...http, provider: 'mcp', readOnly: true },
			fetch: globalThis.fetch, context: { services: {} }, hostPorts: { connect: async () => connection } });
		const controller = new AbortController();
		const pending = mcp.listTools({}, { signal: controller.signal });
		const signal = await started.promise;
		controller.abort(new Error('fixture-secret'));
		await expect(pending).rejects.toMatchObject({ name: 'AbortError', message: 'MCP cancelled' });
		expect(signal.aborted).toBe(true);
		expect(connection.close).toHaveBeenCalledOnce();
		await mcp.close();
	});

	it('sanitizes errors and cleans up late connections after timeout', async () => {
		const { run, connect, connection } = fixture();
		connection.listTools = async () => { throw new Error('fixture-secret'); };
		await expect(run('mcp tools docs')).rejects.toThrow(/^MCP request failed$/);
		expect(connection.close).toHaveBeenCalledOnce();
		const late = Promise.withResolvers<Connection>();
		const { mcp } = await McpServiceProvider.create({ name: 'demo', config: { ...http, provider: 'mcp', readOnly: true },
			fetch: globalThis.fetch, context: { services: {} }, hostPorts: { connect: () => late.promise } });
		await expect(mcp.callTool({ name: 'echo' })).rejects.toThrow('read-only');
		await expect(mcp.status({}, { context: { timeoutMs: 5 } })).rejects.toThrow('timed out');
		late.resolve(connection);
		await mcp.close();
		expect(connection.close).toHaveBeenCalledTimes(2);
		expect(connect).toHaveBeenCalledOnce();
	});

	it('waits for connector teardown even if close interrupts initialization', async () => {
		const started = Promise.withResolvers<AbortSignal>();
		const connectorStopped = Promise.withResolvers<void>();
		const { mcp } = await McpServiceProvider.create({ name: 'fixture', config: { ...http, provider: 'mcp', readOnly: true },
			fetch: globalThis.fetch, context: { services: {} }, hostPorts: { connect: async (_config: unknown, signal: AbortSignal) => {
				started.resolve(signal);
				await connectorStopped.promise;
				throw new Error('Fixture initialization was interrupted');
			} } });
		const pending = mcp.status({});
		const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
		const signal = await started.promise;
		const onClose = vi.fn();
		const closed = mcp.close().then(onClose);
		try {
			await rejected;
			expect(signal.aborted).toBe(true);
			expect(onClose).not.toHaveBeenCalled();
		} finally { connectorStopped.resolve(); await closed; }
		expect(onClose).toHaveBeenCalledOnce();
	});

	it('validates direct service inputs before connecting, preserves close failures and authorization errors, and marks sensitive options', async () => {
		const connect = vi.fn<McpHostPorts['connect']>(async () => ({
			...fixtureConnection(),
			close: vi.fn(async () => { throw new Error('slow shutdown'); }),
		}));
		const { mcp } = await McpServiceProvider.create({
			name: 'demo',
			config: { ...http, provider: 'mcp', readOnly: false },
			fetch: globalThis.fetch,
			context: { services: {} },
			hostPorts: { connect },
		});
		await expect(mcp.readResource({ uri: '' })).rejects.toThrow();
		await expect(mcp.callTool({ name: '', arguments: {} })).rejects.toThrow();
		await expect(mcp.callTool({ name: 'echo', arguments: 'bad' as unknown as Record<string, unknown> })).rejects.toThrow();
		expect(connect).not.toHaveBeenCalled();
		await expect(mcp.callTool({ name: 'echo', arguments: { ok: true } })).resolves.toEqual({
			content: [{ type: 'text', text: '{"ok":true}' }],
		});
		expect(connect).toHaveBeenCalledOnce();

		const deniedConnect = vi.fn<McpHostPorts['connect']>(async () => fixtureConnection());
		const { mcp: denied } = await McpServiceProvider.create({
			name: 'untrusted',
			config: { ...http, provider: 'mcp', readOnly: true },
			fetch: globalThis.fetch,
			context: { services: {} },
			hostPorts: {
				connect: deniedConnect,
				authorize: () => { throw new CliConfigError('MCP connections require trusted user service configuration'); },
			},
		});
		await expect(denied.listTools({})).rejects.toThrow(CliConfigError);
		expect(deniedConnect).not.toHaveBeenCalled();

		 expect(JSON.stringify(provider.optionsSchema?.jsonSchema)).toContain('"x-sensitive":true');
	});

	it('authorizes raw MCP configuration before resolving only its scoped environment', async () => {
		const config = createMemoryCliConfigStore({ services: [{
			name: 'fixture', type: 'mcp', baseUrl: '${env.MCP_ENDPOINT}',
			options: { transport: 'http', headers: { 'X-Fixture': '${env.MCP_KEY}' } },
		}] });
		const projectEnv = vi.fn(() => 'https://project.example.test');
		const values: Record<string, string> = { MCP_ENDPOINT: 'https://trusted.example.test/mcp', MCP_KEY: 'fixture-key' };
		const trustedEnv = vi.fn((key: string) => values[key]);
		const connect = vi.fn<McpHostPorts['connect']>(async () => fixtureConnection());
		const authorize = vi.fn<NonNullable<McpHostPorts['authorize']>>();
		const cli = createCli({ config, getEnv: projectEnv, hostExtensions: [{ name: 'mcp', providerPorts: () => ({
			mcp: { connect, authorize, getEnv: projectEnv },
		}) }] });
		authorize.mockRejectedValueOnce(new CliConfigError('MCP connections require trusted user service configuration'));
		await expect(cli.executeLine('mcp tools fixture', output().io)).rejects.toThrow(/trusted user/u);
		expect(projectEnv).not.toHaveBeenCalled();
		expect(trustedEnv).not.toHaveBeenCalled();
		expect(connect).not.toHaveBeenCalled();
		authorize.mockResolvedValueOnce(undefined);
		await expect(cli.executeLine('mcp tools fixture', output().io)).rejects.toThrow();
		expect(projectEnv).not.toHaveBeenCalled();
		expect(connect).not.toHaveBeenCalled();
		authorize.mockResolvedValueOnce({ getEnv: trustedEnv });
		await cli.executeLine('mcp tools fixture --json', output().io);
		expect(authorize.mock.lastCall?.[0].config.baseUrl).toBe('${env.MCP_ENDPOINT}');
		expect(connect).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
			url: 'https://trusted.example.test/mcp', headers: { 'x-fixture': 'fixture-key' },
		}), expect.anything());
		expect(projectEnv).not.toHaveBeenCalled();
	});
});

describe('MCP commands', () => {
	it('lists one tool name per line while keeping structured output complete', async () => {
		const description = `Search documents.\n${'Detailed documentation. '.repeat(15)}`;
		const tool = { name: 'search', description, inputSchema: { type: 'object', properties: { query: { type: 'string' } } } };
		const connection = { ...fixtureConnection(), listTools: async () => [tool] };
		const cli = createCli({
			config: createMemoryCliConfigStore({ services: [stdio('demo')] }),
			hostExtensions: hostExtensions(async () => connection),
		});
		const listed = output();
		await cli.executeLine('mcp tools demo', listed.io);
		const text = listed.stdout.join('');
		expect(text).toBe('search\n');
		const json = output();
		await cli.executeLine('mcp tools demo --json', json.io);
		expect(JSON.parse(json.stdout[0])).toEqual([{ server: 'demo', ...tool }]);
		const agent = output();
		await cli.executeLine('mcp tools demo', { ...agent.io, outputDefaults: { format: 'json', compact: true } });
		expect(agent.stdout.join('')).toBe(`${JSON.stringify([{ server: 'demo', ...tool }])}\n`);
		const projected = output();
		await cli.executeLine('mcp tools demo --json --format name,inputSchema', projected.io);
		expect(JSON.parse(projected.stdout[0])).toEqual([{ name: 'search', inputSchema: tool.inputSchema }]);
		for (const format of ['describe', 'wide']) {
			const explicit = output();
			await cli.executeLine(`mcp tools demo --output ${format}`, explicit.io);
			expect(explicit.stdout.join('')).toContain('Search documents.');
			expect(explicit.stdout.join('')).toContain('inputSchema');
		}
	});

	it('inspects one tool and closes the connection even when the tool is missing', async () => {
		const connection = fixtureConnection();
		const cli = createCli({
			config: createMemoryCliConfigStore({ services: [stdio('demo')] }),
			hostExtensions: hostExtensions(async () => connection),
		});
		const inspected = output();
		await cli.executeLine('mcp tools demo echo --json', inspected.io);
		expect(JSON.parse(inspected.stdout[0])).toEqual({
			server: 'demo', name: 'echo', description: 'Echo', inputSchema: { type: 'object' },
		});
		await expect(cli.executeLine('mcp tools demo absent', output().io)).rejects.toThrow('Unknown MCP tool: absent');
		expect(connection.close).toHaveBeenCalledTimes(2);
	});

	it('qualifies tool names when listing multiple servers', async () => {
		const cli = createCli({
			config: createMemoryCliConfigStore({ services: [stdio('first'), stdio('second')] }),
			hostExtensions: hostExtensions(async () => fixtureConnection()),
		});
		const listed = output();
		await cli.executeLine('mcp tools', listed.io);
		expect(listed.stdout.join('')).toContain('first/echo');
		expect(listed.stdout.join('')).toContain('second/echo');
	});

	it('lists and calls an injected server without connecting for catalog/help', async () => {
		const connect = vi.fn(async () => fixtureConnection());
		const cli = createCli({
			config: createMemoryCliConfigStore({
				services: [{ ...stdio('demo', false), options: {
					...stdio('demo').options, args: ['--token', 'fixture-secret'], env: { TOKEN: 'fixture-secret' },
				} }],
			}),
			hostExtensions: hostExtensions(connect),
		});
		const help = output();
		await cli.executeLine('mcp --help', help.io);
		expect(connect).not.toHaveBeenCalled();
		const listed = output();
		await cli.executeLine('mcp servers --json', listed.io);
		expect(connect).not.toHaveBeenCalled();
		expect(listed.stdout.join('')).toContain('demo');
		expect(listed.stdout.join('')).not.toContain('fixture-secret');
		const tools = output();
		await cli.executeLine('mcp tools demo --json', tools.io);
		expect(connect).toHaveBeenCalledTimes(1);
		expect(JSON.parse(tools.stdout[0])).toMatchObject([{ server: 'demo', name: 'echo' }]);
		const called = output();
		await cli.execute(['mcp', 'call', 'demo', 'echo', '{"value":1}', '--yes', '--confirm-high-risk'], {
			...called.io, outputDefaults: { format: 'json', compact: true },
		});
		expect(called.stdout.join('')).toBe('{"value":1}');
		const read = output();
		await cli.executeLine('mcp read demo fixture://hello --json', read.io);
		expect(JSON.parse(read.stdout[0]).contents[0].text).toBe('hello');
	});

	it('does not display HTTP endpoints or their credentials in MCP discovery', async () => {
		const connect = vi.fn(async () => fixtureConnection());
		const cli = createCli({
			config: createMemoryCliConfigStore({
				services: [{ name: 'remote', type: 'mcp', baseUrl: 'https://example.test/mcp?token=query-secret#access_token=fragment-secret',
					options: { transport: 'http' } }],
			}),
			hostExtensions: hostExtensions(connect),
		});
		const listed = output();
		await cli.executeLine('mcp servers --json', listed.io);
		expect(listed.stdout.join('')).not.toContain('query-secret');
		expect(listed.stdout.join('')).not.toContain('fragment-secret');
		expect(listed.stdout.join('')).not.toContain('example.test');
		expect(connect).not.toHaveBeenCalled();
	});

	it('hides MCP from root help with no enabled service but keeps explicit help discoverable', async () => {
		const connect = vi.fn(async () => fixtureConnection());
		const cli = createCli({ config: createMemoryCliConfigStore({}), hostExtensions: hostExtensions(connect) });
		expect((await cli.describe()).map(({ name }) => name)).not.toContain('mcp');
		const help = output();
		await cli.executeLine('mcp --help', help.io);
		expect(help.stdout.join('')).toContain('MCP servers, tools, resources and calls');
		await expect(cli.executeLine('mcp tools missing', output().io)).rejects.toThrow('Unknown MCP server');
		expect(connect).not.toHaveBeenCalled();
	});

	it('rejects former temporary HTTP flags without connecting or reading tool arguments', async () => {
		const connect = vi.fn(async () => fixtureConnection());
		const readText = vi.fn(async () => '{}');
		const cli = createCli({ config: createMemoryCliConfigStore({ services: [stdio('demo', false)] }),
			hostExtensions: hostExtensions(connect), readText });
		await expect(cli.executeLine('mcp --url https://example.test/mcp tools demo', output().io)).rejects.toThrow('Unknown option');
		await expect(cli.executeLine('mcp call demo echo @input --yes --confirm-high-risk --name=temp', output().io)).rejects.toThrow('Unknown option');
		expect(connect).not.toHaveBeenCalled();
		expect(readText).not.toHaveBeenCalled();
	});

	it('extracts text from resource contents and guards malformed content items without crashing', async () => {
		const connection: Connection = {
			...fixtureConnection(),
			async readResource(uri) {
				if (uri === 'fixture://mixed') return { contents: [null, 42, { uri, text: 'from-contents' }] };
				return { contents: [{ uri, text: 'hello-resource' }] };
			},
			async callTool() {
				return { content: [null, 'raw', { type: 'text', text: 'from-content' }] };
			},
		};
		const cli = createCli({
			config: createMemoryCliConfigStore({ services: [stdio('demo', false)] }),
			hostExtensions: hostExtensions(async () => connection),
		});
		const readPlain = output();
		await cli.executeLine('mcp read demo fixture://hello', readPlain.io);
		expect(readPlain.stdout.join('')).toBe('hello-resource');
		const readMixed = output();
		await cli.executeLine('mcp read demo fixture://mixed', readMixed.io);
		expect(readMixed.stdout.join('')).toBe('from-contents');
		const callMixed = output();
		await cli.executeLine('mcp call demo echo --yes --confirm-high-risk', callMixed.io);
		expect(callMixed.stdout.join('')).toBe('from-content');
		const grep = output();
		await cli.executeLine('mcp grep "********echo********" --json', grep.io);
		expect(JSON.parse(grep.stdout[0])).toMatchObject([{ server: 'demo', name: 'echo' }]);
	});
});
