import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { CliUsageError } from '@wener/common/cli';
import { getAgentCliOutputDefaults } from '@wener/common/cli/getAgentCliOutputDefaults';
import { DEFAULT_CONFIG_DIRECTORY, DEFAULT_CONFIG_FILENAME, ENV, LEGACY_ENV } from '../const';
import type { CliHost } from '../createCli';
import { createFileConfigStore } from './config';
import { createNativeFeishuAuthStore } from './feishu-auth-store';
import { createNativeFeishuAuthorization } from './feishu-authorization';
import { createNativeFeishuArchive } from './feishu-archive';
import { createNativeFeishuEventSourceFactory } from './feishu-event';
import { createFeishuHostExtension } from '../commands/feishu-host';
import { createTelegramMtprotoCommand } from '../commands/telegram-mtproto';
import { connectMcpServer } from './mcp';
import { createNativeSqlDriver } from './sql';
import { loadNativeEnv } from './env';
import { createPdfCommand } from './pdf';
import { createXlsxCommand } from './xlsx';
import { createNativeXlsx } from './xlsx/workbook';
import { openNativeByteSource } from './byte-source';
import { listNativeFiles } from './file-list';
import {
	createNativePaths,
	NATIVE_WRITE_POLICIES,
	removeNativeFile,
	renameNativeFile,
	writeNativeFile,
} from './file-output';
import { renderNativeDocument } from './render-document';
import { createNativeRedisDriver } from './redis';
import { createNodeEdgeTtsSocketFactory } from '@wener/client/tts/node';
import { createNodeFileSystem } from '@wener/common/fs/server';
import { getTelegramMtprotoIdentity, loginTelegramMtproto } from '@wener/client/telegram/mtproto';
import { createNativeSecretService } from './secrets';
import { createTelegramMtprotoTerminal } from './telegram-mtproto-terminal';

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
async function readNativeInput(value: string, { signal, maxBytes }: { signal: AbortSignal; maxBytes: number }): Promise<Buffer> {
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
	return {
		config,
		getConfigRevision: config.getSnapshotRevision,
		hostExtensions: [
			createFeishuHostExtension({
				authStore: createNativeFeishuAuthStore(resolve(homedir(), DEFAULT_CONFIG_DIRECTORY, 'feishu-auth')),
				authorization: createNativeFeishuAuthorization(),
				archive: createNativeFeishuArchive(cwd),
				eventSource: createNativeFeishuEventSourceFactory({ config, getEnv }),
			}),
		],
		commands: [createPdfCommand(), createXlsxCommand(), createTelegramMtprotoCommand(secrets ? {
			secrets, client: { login: loginTelegramMtproto, whoami: getTelegramMtprotoIdentity }, terminal: createTelegramMtprotoTerminal(),
		} : undefined)],
		renderDocument: renderNativeDocument,
		sqlDriver: createNativeSqlDriver,
		redisDriver: createNativeRedisDriver,
		edgeTtsSocketFactory: createNodeEdgeTtsSocketFactory(),
		// Relative fs roots resolve against the working directory; the node fs confines access to that root.
		createLocalFileSystem: ({ root }) => createNodeFileSystem({ root: resolve(cwd, root) }),
		info: { runtime: 'node', node: process.version, platform: process.platform, arch: process.arch, cwd, configPath: options.config },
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
		},
		term: {
			kind: process.stdout.isTTY ? 'tty' : 'virtual',
			stdinIsTTY: process.stdin.isTTY ?? false,
			stdoutIsTTY: process.stdout.isTTY ?? false,
			columns: process.stdout.columns,
			rows: process.stdout.rows,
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
