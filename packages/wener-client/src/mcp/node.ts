import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import {
	connectHttpMcp,
	createMcpConnection,
	initializeMcpClient,
	JsonRpcClient,
	type JsonRpcMessage,
	type JsonRpcResponse,
	type McpClientOptions,
	type McpConnection,
	type McpServerConfig,
} from './connectMcpServer';

export type {
	ConnectMcpServerOptions,
	McpClientOptions,
	McpConnection,
	McpResource,
	McpServerConfig,
	McpTool,
} from './index';
export { connectHttpMcp, parseHttpResponse } from './index';

export async function connectMcpServer(
	config: McpServerConfig,
	signal: AbortSignal,
	options: McpClientOptions = {},
): Promise<McpConnection> {
	if (config.enabled === false) throw new Error('MCP server is disabled');
	signal.throwIfAborted();
	if (config.transport === 'http') return connectHttpMcp(config, signal, options);
	return connectStdioMcp(config, signal, options);
}

export async function connectStdioMcp(
	config: McpServerConfig,
	signal: AbortSignal,
	options: McpClientOptions = {},
): Promise<McpConnection> {
	if (config.enabled === false) throw new Error('MCP server is disabled');
	signal.throwIfAborted();
	if (!config.command) throw new Error('MCP stdio server requires command');
	let child: ChildProcessWithoutNullStreams;
	let buffer = '';
	let closing = false;
	let client!: JsonRpcClient;
	const pendingStart: Array<JsonRpcResponse> = [];
	const onLine = (line: string) => {
		if (!line.trim()) return;
		let message: JsonRpcResponse;
		try {
			message = JSON.parse(line) as JsonRpcResponse;
		} catch {
			return;
		}
		if (client) client.resolve(message);
		else pendingStart.push(message);
	};
	child = spawn(config.command, config.args ?? [], {
		cwd: config.cwd,
		env: { ...process.env, ...(config.env ?? {}) },
		stdio: ['pipe', 'pipe', 'pipe'],
	});
	const exited = new Promise<void>((resolve) => child.once('close', () => resolve()));
	child.stdout.setEncoding('utf8');
	child.stderr.resume();
	child.stdout.on('data', (chunk: string) => {
		buffer += chunk;
		for (;;) {
			const index = buffer.indexOf('\n');
			if (index < 0) break;
			const line = buffer.slice(0, index);
			buffer = buffer.slice(index + 1);
			onLine(line);
		}
	});
	const transportError = new Promise<never>((_, reject) => {
		child.once('error', reject);
		child.stdin.on('error', reject);
		child.once('exit', (code, detail) => {
			if (!closing) reject(new Error(`MCP server exited (${code ?? detail ?? 'unknown'})`));
		});
	});
	const send = async (message: JsonRpcMessage) => {
		if (!child.stdin.writable) throw new Error('MCP server stdin is closed');
		child.stdin.write(`${JSON.stringify(message)}\n`);
	};
	const close = async () => {
		closing = true;
		const running = () => child.pid !== undefined && child.exitCode === null && child.signalCode === null;
		if (running()) child.kill();
		child.stdin.destroy();
		child.stdout.destroy();
		child.stderr.destroy();
		let force: ReturnType<typeof setTimeout> | undefined;
		let deadline: ReturnType<typeof setTimeout> | undefined;
		try {
			await Promise.race([
				exited,
				new Promise<never>((_, reject) => {
					force = setTimeout(() => {
						try {
							if (running()) child.kill('SIGKILL');
						} catch {
							/* bounded by deadline */
						}
					}, 150);
					deadline = setTimeout(() => {
						child.unref();
						reject(new Error('MCP server did not exit'));
					}, 1_000);
				}),
			]);
		} finally {
			clearTimeout(force);
			clearTimeout(deadline);
		}
	};
	client = new JsonRpcClient(send, close);
	void transportError.catch((error) => client.rejectAll(error));
	try {
		const info = await Promise.race([initializeMcpClient(client, signal, config.timeout ?? 30_000, options), transportError]);
		for (const message of pendingStart) client.resolve(message);
		return createMcpConnection(client, info as Record<string, unknown>, config.timeout ?? 30_000);
	} catch (error) {
		await client.close().catch(() => undefined);
		throw error;
	}
}
