import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { getTelegramMtprotoIdentity, loginTelegramMtproto } from '@wener/client/telegram/mtproto';
import { createNodeEdgeTtsSocketFactory } from '@wener/client/tts/node';
import { createNodeFileSystem } from '@wener/common/fs/node';
import { AgentEnvironmentKeys } from '@wener/common/runtime/agent';
import { CliConfigError } from '@wener/common/service/config';
import type { McpHostPorts } from '@wener/common/service/mcp';
import { createFeishuHostExtension } from '../commands/feishu-host';
import { createSecretCommand } from '../commands/secret';
import { createTelegramMtprotoCommand } from '../commands/telegram-mtproto';
import { DEFAULT_CONFIG_DIRECTORY } from '../const';
import type { CliHost } from '../createCli';
import { createFileConfigStore } from './config';
import { createNativeConfigSecrets, createNativeServiceSecretPort, hasTrustedNativeCredentialRuntime } from './config-secrets';
import { createNativeFeishuArchive } from './feishu-archive';
import { createNativeFeishuAuthStore } from './feishu-auth-store';
import { createNativeFeishuAuthorization } from './feishu-authorization';
import { createNativeFeishuEventSourceFactory } from './feishu-event';
import { listNativeFiles } from './file-list';
import { renameNativeFile } from './file-output';
import { connectMcpServer } from './mcp';
import { createNativeNatsConnection } from './nats';
import { createPdfCommand } from './pdf';
import { createNativeRedisDriver } from './redis';
import { createNativeRenderHost } from './render-host';
import { createNativeLocalSecretOutput, type NativeSecretStdoutOwner } from './secret-output';
import { createNativeSecretService } from './secrets';
import { createNativeSqlDriver } from './sql';
import { createTelegramMtprotoTerminal } from './telegram-mtproto-terminal';
import { createNativeVaultHost } from './vault';
import { createXlsxCommand } from './xlsx';
import { createNativeXlsx } from './xlsx/workbook';

export { getNativeCommandOptions } from './command-options';
export { createFileConfigStore } from './config';

/** Node ports; importing this module does not install process signal handlers or execute a command. */
export interface NativeHostOptions {
	config: string;
	/** Only an owning CLI process may terminate itself to interrupt a pending secret stdout write. */
	secretStdoutOwner?: NativeSecretStdoutOwner;
}

export function createNativeHost(options: NativeHostOptions): CliHost {
	const cwd = process.cwd();
	const config = createFileConfigStore(options.config, { cwd, projectLookup: true });
	const renderHost = createNativeRenderHost(cwd);
	const secrets = createNativeSecretService();
	const configSecrets = createNativeConfigSecrets(secrets);
	const getSecret = configSecrets?.get;
	const vault = createNativeVaultHost(config, undefined, getSecret);
	return {
		...renderHost,
		// Agent metadata is from the launcher, not the project's lazy dotenv/credential lookup.
		env: { ...renderHost.env, ...Object.fromEntries(AgentEnvironmentKeys.map((key) => [key, process.env[key]])) },
		config,
		vault,
		getConfigRevision: config.getSnapshotRevision,
		hostExtensions: [
			{
				name: 'mcp',
				providerPorts: ({ config: snapshot }) => snapshot
					? {
						mcp: {
							connect: connectMcpServer,
							async authorize({ name, config: serviceConfig }) {
								if (!hasTrustedNativeCredentialRuntime()) throw new CliConfigError('MCP connections require a trusted runtime');
								await config.assertTrustedMcpService(snapshot, name, serviceConfig);
								return { getEnv: (key) => Object.hasOwn(process.env, key) ? process.env[key] : undefined };
							},
						} satisfies McpHostPorts,
					}
					: undefined,
			},
			{ name: 'nats', providerPorts: () => ({ nats: { connect: createNativeNatsConnection } }) },
			{ name: 'vault', providerPorts: ({ config }) => config ? { vault: { ...vault.connection(config) } } : undefined },
			{ name: 'linear-secrets', providerPorts: ({ config: snapshot }) => snapshot
				? { linear: { ...createNativeServiceSecretPort(config, snapshot, ['linear'], getSecret) } } : undefined },
			createFeishuHostExtension({
				authStore: createNativeFeishuAuthStore(resolve(homedir(), DEFAULT_CONFIG_DIRECTORY, 'feishu-auth')),
				authorization: createNativeFeishuAuthorization(),
				archive: createNativeFeishuArchive(cwd),
				eventSource: createNativeFeishuEventSourceFactory({ config, getEnv: renderHost.getEnv }),
			}),
		],
		commands: [
			createSecretCommand(configSecrets, createNativeLocalSecretOutput(options.secretStdoutOwner)),
			createPdfCommand(),
			createXlsxCommand(),
			createTelegramMtprotoCommand(
				secrets
					? {
							secrets,
							client: { login: loginTelegramMtproto, whoami: getTelegramMtprotoIdentity },
							terminal: createTelegramMtprotoTerminal(),
						}
					: undefined,
			),
		],
		sqlDriver: createNativeSqlDriver,
		redisDriver: createNativeRedisDriver,
		edgeTtsSocketFactory: createNodeEdgeTtsSocketFactory(),
		// Relative fs roots resolve against the working directory; the node fs confines access to that root.
		createLocalFileSystem: ({ root }) => createNodeFileSystem({ root: resolve(cwd, root) }),
		info: {
			runtime: 'node',
			node: process.version,
			platform: process.platform,
			arch: process.arch,
			cwd,
			configPath: options.config,
		},
		xlsx: createNativeXlsx(),
		listFiles: (path, options) => listNativeFiles(cwd, path, options),
		renameFile: (from, to, options) => renameNativeFile(from, to, options),
	};
}
