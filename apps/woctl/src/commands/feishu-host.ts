import type { FeishuAuthStore } from '@wener/common/service/feishu';
import type { CliHostExtension, WoctlCommand } from '../createCli';
import type { FeishuArchiveHost } from './feishu-archive';
import { createFeishuAuthCommand, type FeishuAuthorizationHost } from './feishu-auth';
import type { FeishuEventSourceFactory } from './feishu-event';
import { createFeishuWorkflowCommands } from './feishu-workflow';

/** Native capabilities the local Feishu commands use; a host without them still lists the commands. */
export interface FeishuHostPorts {
	authStore?: FeishuAuthStore;
	authorization?: FeishuAuthorizationHost;
	archive?: FeishuArchiveHost;
	eventSource?: FeishuEventSourceFactory;
}

/** Local Feishu commands merged into `woctl feishu`; they share the Feishu provider registration. */
function createFeishuHostCommand(ports: FeishuHostPorts): WoctlCommand {
	return {
		name: 'feishu',
		serviceProvider: 'feishu',
		description: 'Feishu commands',
		commands: [createFeishuAuthCommand(ports), ...createFeishuWorkflowCommands(ports)],
	};
}

/**
 * Feishu host capabilities as one extension: the local commands, and the auth store handed only to
 * the Feishu provider, as data keyed by its provider name.
 */
export function createFeishuHostExtension(ports: FeishuHostPorts = {}): CliHostExtension {
	return {
		name: 'feishu',
		commands: () => [createFeishuHostCommand(ports)],
		// Grants are keyed by the context, the service and the app, never by a configuration revision.
		providerPorts: ({ context }) =>
			ports.authStore ? { feishu: { auth: { store: ports.authStore, context } } } : undefined,
	};
}
