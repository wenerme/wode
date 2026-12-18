import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { getTelegramMtprotoIdentity, loginTelegramMtproto } from '@wener/client/telegram/mtproto';
import { createNodeEdgeTtsSocketFactory } from '@wener/client/tts/node';
import { CliUsageError } from '@wener/common/cli';
import { getAgentCliOutputDefaults } from '@wener/common/cli/getAgentCliOutputDefaults';
import { createNodeFileSystem } from '@wener/common/fs/server';
import { createFeishuHostExtension } from '../commands/feishu-host';
import { createSecretCommand } from '../commands/secret';
import { createTelegramMtprotoCommand } from '../commands/telegram-mtproto';
import { DEFAULT_CONFIG_DIRECTORY, DEFAULT_CONFIG_FILENAME, ENV, LEGACY_ENV } from '../const';
import type { CliHost } from '../createCli';
import { openNativeByteSource } from './byte-source';
import { createNativeConfigSecretLookup } from './config-secrets';
import { createFileConfigStore } from './config';
import { loadNativeEnv } from './env';
import { createNativeFeishuArchive } from './feishu-archive';
import { createNativeFeishuAuthStore } from './feishu-auth-store';
import { createNativeFeishuAuthorization } from './feishu-authorization';
import { createNativeFeishuEventSourceFactory } from './feishu-event';
import { listNativeFiles } from './file-list';
import {
	createNativePaths,
	NATIVE_WRITE_POLICIES,
	removeNativeFile,
	renameNativeFile,
	writeNativeFile,
} from './file-output';
import { connectMcpServer } from './mcp';
import { createPdfCommand } from './pdf';
import { createNativeRedisDriver } from './redis';
import { renderNativeDocument } from './render-document';
import { createNativeSecretService } from './secrets';
import { createNativeSqlDriver } from './sql';
import { createTelegramMtprotoTerminal } from './telegram-mtproto-terminal';
import { convertTerminalImageToPng, loadNativeMarkdownImage } from './terminal-image';
import { createNativeVaultHost } from './vault';
import { createXlsxCommand } from './xlsx';
import { createNativeXlsx } from './xlsx/workbook';

export { createFileConfigStore } from './config';

/** Resolve Node-only bootstrap options without constructing clients or writing configuration. */
export function getNativeCommandOptions(argv: readonly string[]): { argv: string[]; config: string } {
	const args: string[] = [];
	let config =
		process.env[ENV.config] ||
		process.env[LEGACY_ENV.config] ||
		resolve(homedir(), DEFAULT_CONFIG_DIRECTORY, DEFAULT_CONFIG_FILENAME);
	for (let i = 0; i < argv.length; i++) {
		const token = argv[i];
		if (token === '--') {
			args.push(...argv.slice(i));
			break;
		}
		if (token === '--config' || token.startsWith('--config=')) {
			const value = token === '--config' ? argv[++i] : token.slice('--config='.length);
			if (!value || value.startsWith('-')) throw new CliUsageError('--config requires a file path');
			config = value;
		} else args.push(token);
	}
	if (args.length === 1 && ['--version', '-v'].includes(args[0])) args[0] = 'version';
	return { argv: args, config: resolve(config) };
}

/** Bounded `@file` or `-` (stdin) read shared by text and binary input. */
async function readNativeInput(
	value: string,
	{ signal, maxBytes }: { signal: AbortSignal; maxBytes: number },
): Promise<Buffer> {
	const stream = value === '-' ? process.stdin : createReadStream(resolve(value.slice(1)), { signal });
	const chunks: Buffer[] = [];
	let size = 0;
	const onAbort = () => stream.destroy(new Error('Input cancelled'));
	signal.addEventListener('abort', onAbort, { once: true });
	try {
		signal.throwIfAborted();
		for await (const chunk of stream) {
			const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
			size += bytes.length;
			if (size > maxBytes) throw new CliUsageError('Input exceeds size limit');
			chunks.push(bytes);
		}
		return Buffer.concat(chunks);
	} finally {
		signal.removeEventListener('abort', onAbort);
	}
}

/** Node ports; importing this module does not install process signal handlers or execute a command. */
export function createNativeHost(options: { config: string }): CliHost {
	const cwd = process.cwd();
	let environment: Readonly<Record<string, string>> | undefined;
	const config = createFileConfigStore(options.config, { cwd, projectLookup: true });
	const getEnv = (name: string) => (environment ??= loadNativeEnv(cwd))[name] ?? process.env[name];
	const secrets = createNativeSecretService();
	const vault = createNativeVaultHost(config, undefined, createNativeConfigSecretLookup(secrets));
	return {
		config,
		vault,
		getConfigRevision: config.getSnapshotRevision,
		hostExtensions: [
			{ name: 'vault', providerPorts: ({ config }) => config ? { vault: { ...vault.connection(config) } } : undefined },
			createFeishuHostExtension({
				authStore: createNativeFeishuAuthStore(resolve(homedir(), DEFAULT_CONFIG_DIRECTORY, 'feishu-auth')),
				authorization: createNativeFeishuAuthorization(),
				archive: createNativeFeishuArchive(cwd),
				eventSource: createNativeFeishuEventSourceFactory({ config, getEnv }),
			}),
		],
		commands: [
			createSecretCommand(secrets),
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
		renderDocument: renderNativeDocument,
		...(process.platform === 'win32'
			? {}
			: {
					convertLegacyWordToDocx: async (data, options) => {
						const { convertLegacyWordToDocx } = await import('common/word/node');
						return convertLegacyWordToDocx(data, options);
					},
				}),
		loadMarkdownImage: (href, options) => loadNativeMarkdownImage(href, { ...options, cwd }),
		convertTerminalImageToPng,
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
		getEnv,
		outputDefaults: getAgentCliOutputDefaults(),
		env: {
			[ENV.context]: process.env[ENV.context] ?? process.env[LEGACY_ENV.context],
			[ENV.logLevel]: process.env[ENV.logLevel] ?? process.env[LEGACY_ENV.logLevel],
			TERM: process.env.TERM,
			TERM_PROGRAM: process.env.TERM_PROGRAM,
			NO_COLOR: process.env.NO_COLOR,
			FORCE_COLOR: process.env.FORCE_COLOR,
			COLORTERM: process.env.COLORTERM,
			KITTY_WINDOW_ID: process.env.KITTY_WINDOW_ID,
			GHOSTTY_RESOURCES_DIR: process.env.GHOSTTY_RESOURCES_DIR,
			WEZTERM_PANE: process.env.WEZTERM_PANE,
			ITERM_SESSION_ID: process.env.ITERM_SESSION_ID,
			LC_TERMINAL: process.env.LC_TERMINAL,
			WT_SESSION: process.env.WT_SESSION,
			VTE_VERSION: process.env.VTE_VERSION,
			TMUX: process.env.TMUX,
			STY: process.env.STY,
			ZELLIJ: process.env.ZELLIJ,
			ZELLIJ_SESSION_NAME: process.env.ZELLIJ_SESSION_NAME,
			ZELLIJ_PANE_ID: process.env.ZELLIJ_PANE_ID,
			COLUMNS: process.env.COLUMNS,
			LINES: process.env.LINES,
		},
		term: {
			kind: process.stdout.isTTY ? 'tty' : 'virtual',
			stdinIsTTY: process.stdin.isTTY ?? false,
			stdoutIsTTY: process.stdout.isTTY ?? false,
			columns: process.stdout.columns,
			rows: process.stdout.rows,
			colorDepth: process.stdout.getColorDepth?.(),
		},
		async writeText(path, content, { signal }) {
			signal.throwIfAborted();
			const destination = resolve(path);
			await mkdir(dirname(destination), { recursive: true });
			await writeFile(destination, content, { encoding: 'utf8', mode: 0o600, signal });
		},
		writeBytes: (path, content, options) => writeNativeFile(path, content, options),
		paths: createNativePaths(cwd),
		writePolicies: NATIVE_WRITE_POLICIES,
		xlsx: createNativeXlsx(),
		listFiles: (path, options) => listNativeFiles(cwd, path, options),
		removeFile: (path, options) => removeNativeFile(path, options),
		renameFile: (from, to, options) => renameNativeFile(from, to, options),
		async readText(value, options) {
			return (await readNativeInput(value, options)).toString('utf8');
		},
		async readBytes(value, options) {
			const buffer = await readNativeInput(value, options);
			return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
		},
		openBytes: (value, { signal, noFollow }) =>
			openNativeByteSource(resolve(value.slice(1)), signal, noFollow ? { noFollow } : {}),
		mcp: { connect: connectMcpServer },
	};
}
