import { type CliCommand, type CliOptions, CliUsageError } from '@wener/common/cli';
import { getCliOutputOptions } from '@wener/common/cli/getCliOutputOptions';
import { serviceCliConfirmOptions, serviceCliConfirmWrite } from '@wener/common/service/cli';
import { type IMcpServiceContract, McpServiceContract, type McpServiceOutputs } from '@wener/common/service/mcp';
import { createRemoteServiceToolClient } from '@wener/common/service/runtime/client';
import type { CliServiceConfig } from 'common/context';
import { formatJsonSchemaTypeScriptExpression } from 'common/utils';
import { optionString, readCommandText, writeCommandOutput } from '../command-utils';
import type { CliExecution, WoctlCommand } from '../createCli';

type ServerEntry = { name: string; enabled: boolean; transport?: string; service: CliServiceConfig };
type McpTool = McpServiceOutputs['listTools'][number];

const typescriptOption = { name: 'typescript', type: 'boolean' as const, description: 'Show tool contracts as TypeScript' };

function serverRow(server: string, { server: _remoteServer, ...fields }: Record<string, unknown>) {
	return { server, ...fields };
}

function writeToolInfo(
	server: string,
	tool: McpTool,
	options: CliOptions,
	context: CliExecution,
) {
	if (options.typescript !== true) return writeCommandOutput(serverRow(server, tool), options, context);
	writeToolContracts([tool], context, server);
}

function writeToolContracts(
	tools: readonly McpTool[],
	context: CliExecution,
	server?: string,
) {
	const title = server?.split(/[^\p{L}\p{N}$]+/u).filter(Boolean)
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('') || 'Mcp';
	const interfaceName = `${/^[\p{ID_Start}_$]/u.test(title) ? title : `Mcp${title}`}Tools`;
	const schemaType = (value: unknown) => formatJsonSchemaTypeScriptExpression(
		value && typeof value === 'object' && !Array.isArray(value)
			? value as Parameters<typeof formatJsonSchemaTypeScriptExpression>[0]
			: undefined,
	);
	const methods = tools.map((tool) => {
		const toolName = String(tool.name);
		const name = /^[A-Za-z_$][\w$]*$/u.test(toolName) ? toolName : JSON.stringify(toolName);
		const description = typeof tool.description === 'string' && tool.description
			? `  /** ${tool.description.replace(/\*\//gu, '* /').replace(/[\r\n]/gu, ' ')} */\n`
			: '';
		const input = schemaType(tool.inputSchema);
		const output = schemaType(tool.outputSchema);
		return `${description}  ${`${name}(input: ${input}): Promise<${output}>;`.replace(/\n/gu, '\n  ')}`;
	});
	context.stdout(`export interface ${interfaceName} {\n${methods.join('\n')}\n}\n`);
}

function servers(context: CliExecution, options: CliOptions): ServerEntry[] {
	const resolved = context.getConfigContext(options);
	return Object.entries(resolved.configuredServices ?? resolved.services)
		.filter(([, config]) => context.getServiceCapabilities?.(config.provider).includes('mcp'))
		.map(([name, service]) => {
			const transport = service.options?.transport;
			return { name, enabled: Object.hasOwn(resolved.services, name), service,
				transport: transport === 'http' || transport === 'stdio' ? transport : undefined };
		});
}

function selectServer(context: CliExecution, name: string, options: CliOptions): ServerEntry {
	const server = servers(context, options).find((entry) => entry.name === name);
	if (!server) throw new CliUsageError(`Unknown MCP server: ${name}`);
	if (!server.enabled) throw new CliUsageError(`MCP server is disabled: ${name}`);
	return server;
}

function selectedServers(context: CliExecution, options: CliOptions, name?: string): ServerEntry[] {
	return name === undefined ? servers(context, options).filter((entry) => entry.enabled) : [selectServer(context, name, options)];
}

async function request<T>(
	context: CliExecution, options: CliOptions, entry: ServerEntry, invoke: (client: IMcpServiceContract) => Promise<T>,
): Promise<T> {
	return context.withServices(options, async (runtime) =>
		invoke(await createRemoteServiceToolClient<IMcpServiceContract>(runtime, entry.name, { signal: context.signal })));
}

function listTools(context: CliExecution, options: CliOptions, entry: ServerEntry) {
	return request(context, options, entry, (client) => client.listTools());
}

function safeServer(entry: ServerEntry) {
	return {
		name: entry.name, enabled: entry.enabled, readOnly: entry.service.readOnly !== false, transport: entry.transport, provider: 'mcp',
	};
}

function textResult(value: unknown): string {
	if (typeof value === 'string') return value;
	if (value && typeof value === 'object') {
		const record = value as { content?: unknown; contents?: unknown };
		if (Array.isArray(record.content)) {
			const text = record.content
				.filter((item): item is { type: 'text'; text: string } =>
					Boolean(
						item &&
							typeof item === 'object' &&
							(item as { type?: unknown }).type === 'text' &&
							typeof (item as { text?: unknown }).text === 'string' &&
							(item as { text: string }).text,
					),
				)
				.map((item) => item.text)
				.join('\n');
			if (text) return text;
		}
		if (Array.isArray(record.contents)) {
			const text = record.contents
				.filter((item): item is { text: string } =>
					Boolean(
						item &&
							typeof item === 'object' &&
							typeof (item as { text?: unknown }).text === 'string' &&
							(item as { text: string }).text,
					),
				)
				.map((item) => item.text)
				.join('\n');
			if (text) return text;
		}
	}
	return JSON.stringify(value, null, 2);
}

function jsonOption(options: CliOptions): boolean {
	return options.json === true;
}

function listCommand(): CliCommand<CliExecution> {
	return {
		name: 'servers',
		aliases: ['list'],
		description: 'List configured MCP servers without connecting',
		run: ({ options }, context) => writeCommandOutput(servers(context, options).map(safeServer), options, context),
	};
}

function toolsCommand(): CliCommand<CliExecution> {
	return {
		name: 'tools',
		arguments: '[server] [tool]',
		description: 'List MCP tool names, or inspect one tool',
		options: [typescriptOption],
		async run({ args, options }, context) {
			const selected = selectedServers(context, options, args[0]);
			const rows: Record<string, unknown>[] = [];
			for (const server of selected) {
				const tools = await listTools(context, options, server);
				if (args[1]) {
					const tool = tools.find((item) => item.name === args[1]);
					if (!tool) throw new CliUsageError(`Unknown MCP tool: ${args[1]}`);
					return writeToolInfo(server.name, tool, options, context);
				}
				for (const tool of tools) rows.push(serverRow(server.name, tool));
			}
			if (options.typescript === true) {
				return writeToolContracts(rows.map((tool) => ({
					...tool, name: selected.length > 1 ? `${tool.server}/${tool.name}` : String(tool.name),
				})), context, selected.length === 1 ? selected[0].name : undefined);
			}
			const output = getCliOutputOptions(context, options);
			if (output.fields?.length || options.output !== undefined || options.json === true) {
				writeCommandOutput(rows, options, context);
				return;
			}
			const names = rows.map((tool) => selected.length > 1 ? `${tool.server}/${tool.name}` : String(tool.name));
			if (names.length) context.stdout(`${names.join('\n')}\n`);
		},
	};
}

function resourcesCommand(): CliCommand<CliExecution> {
	return {
		name: 'resources',
		arguments: '[server]',
		description: 'List MCP resources',
		async run({ args, options }, context) {
			const rows: Record<string, unknown>[] = [];
			for (const server of selectedServers(context, options, args[0])) {
				const resources = await request(context, options, server, (client) => client.listResources());
				for (const resource of resources) rows.push(serverRow(server.name, resource));
			}
			writeCommandOutput(rows, options, context);
		},
	};
}

function readCommand(): CliCommand<CliExecution> {
	return {
		name: 'read',
		output: 'fixed',
		arguments: '<server> <uri>',
		description: 'Read an MCP resource',
		async run({ args, options }, context) {
			const entry = selectServer(context, args[0], options);
			const result = await request(context, options, entry, (client) => client.readResource({ uri: args[1] }));
			if (jsonOption(options)) writeCommandOutput(result, options, context);
			else context.stdout(textResult(result));
		},
	};
}

function infoCommand(): CliCommand<CliExecution> {
	return {
		name: 'info',
		arguments: '<server> [tool]',
		description: 'Show MCP server or tool information',
		options: [typescriptOption],
		async run({ args, options }, context) {
			const entry = selectServer(context, args[0], options);
			if (!args[1] && options.typescript !== true) {
				const { serverInfo } = await request(context, options, entry, (client) => client.status());
				writeCommandOutput({ server: safeServer(entry), info: serverInfo }, options, context);
				return;
			}
			const tools = await listTools(context, options, entry);
			if (!args[1]) return writeToolContracts(tools, context, entry.name);
			const tool = tools.find((item) => item.name === args[1]);
			if (!tool) throw new CliUsageError(`Unknown MCP tool: ${args[1]}`);
			writeToolInfo(entry.name, tool, options, context);
		},
	};
}

function callCommand(): CliCommand<CliExecution> {
	const risk = McpServiceContract.callTool['~orpc'].meta.writeRisk!;
	return {
		name: 'call',
		output: 'fixed',
		arguments: '<server> <tool> [input]',
		options: [
			{ name: 'input', aliases: ['i'], description: 'JSON, @file, or - to read stdin' },
			...serviceCliConfirmOptions(risk),
		],
		description: 'Call an MCP tool',
		async run({ args, options }, context) {
			const entry = selectServer(context, args[0], options);
			serviceCliConfirmWrite(risk, options, entry.service.readOnly !== false, 'MCP service tool calls');
			const raw = args[2] ?? optionString(options, 'input') ?? '{}';
			const text = await readCommandText(raw, context);
			let input: unknown;
			try {
				input = JSON.parse(text);
			} catch {
				throw new CliUsageError('MCP tool input must be valid JSON');
			}
			if (!input || typeof input !== 'object' || Array.isArray(input))
				throw new CliUsageError('MCP tool input must be a JSON object');
			const tool = { name: args[1], arguments: input as Record<string, unknown> };
			const result = await request(context, options, entry, (client) => client.callTool(tool));
			if (jsonOption(options)) writeCommandOutput(result, options, context);
			else context.stdout(textResult(result));
		},
	};
}

function grepCommand(): CliCommand<CliExecution> {
	return {
		name: 'grep',
		arguments: '<pattern>',
		description: 'Search MCP tools',
		async run({ args, options }, context) {
			const pattern = args[0]
				.replace(/[.+^${}()|[\]\\]/g, '\\$&')
				.replace(/\*+/g, '.*')
				.replace(/\?/g, '.');
			const regex = new RegExp(pattern, 'i');
			const rows: Record<string, unknown>[] = [];
			for (const server of selectedServers(context, options)) {
				for (const tool of await listTools(context, options, server))
					if (regex.test(`${server.name}/${tool.name} ${tool.description ?? ''}`))
						rows.push(serverRow(server.name, tool));
			}
			writeCommandOutput(rows, options, context);
		},
	};
}

export function createMcpCommand(): WoctlCommand {
	return {
		name: 'mcp',
		serviceCapability: 'mcp',
		description: 'MCP servers, tools, resources and calls',
		commands: [
			listCommand(),
			toolsCommand(),
			resourcesCommand(),
			readCommand(),
			infoCommand(),
			callCommand(),
			grepCommand(),
		],
	};
}
