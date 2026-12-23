import { connectMcpServer as connect } from '@wener/client/mcp/node';
import type { McpHostPorts } from '@wener/common/service/mcp';
import { MCP_CLIENT_INFO } from '../const';

export const connectMcpServer: McpHostPorts['connect'] = (config, signal) =>
	connect(config, signal, { clientInfo: MCP_CLIENT_INFO });
