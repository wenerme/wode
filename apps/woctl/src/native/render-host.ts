import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { CliUsageError } from '@wener/common/cli/CliCommand';
import type { RenderHost } from '../commands/render';
import { ENV, LEGACY_ENV } from '../const';
import { openNativeByteSource } from './byte-source';
import { loadNativeEnv } from './env';
import { createNativePaths, NATIVE_WRITE_POLICIES, removeNativeFile, writeNativeFile } from './file-output';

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

/** Native render and service commands share these ports; no config or service registry is opened here. */
export function createNativeRenderHost(cwd: string): RenderHost & { getEnv(name: string): string | undefined } {
	let environment: Readonly<Record<string, string>> | undefined;
	return {
		getEnv: (name) => (environment ??= loadNativeEnv(cwd))[name] ?? process.env[name],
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
		async renderDocument(source, options) {
			const { renderNativeDocument } = await import('./render-document');
			return renderNativeDocument(source, options);
		},
		...(process.platform === 'win32'
			? {}
			: {
					convertLegacyWordToDocx: async (data, options) => {
						const { convertLegacyWordToDocx } = await import('common/word/node');
						return convertLegacyWordToDocx(data, options);
					},
				}),
		async loadMarkdownImage(href, options) {
			const { loadNativeMarkdownImage } = await import('./terminal-image');
			return loadNativeMarkdownImage(href, { ...options, cwd });
		},
		async convertTerminalImageToPng(data, signal) {
			const { convertTerminalImageToPng } = await import('./terminal-image');
			return convertTerminalImageToPng(data, signal);
		},
		async writeText(path, content, { signal }) {
			signal.throwIfAborted();
			const destination = resolve(path);
			await mkdir(dirname(destination), { recursive: true });
			await writeFile(destination, content, { encoding: 'utf8', mode: 0o600, signal });
		},
		writeBytes: writeNativeFile,
		paths: createNativePaths(cwd),
		writePolicies: NATIVE_WRITE_POLICIES,
		removeFile: removeNativeFile,
		async readText(value, options) {
			return (await readNativeInput(value, options)).toString('utf8');
		},
		async readBytes(value, options) {
			const buffer = await readNativeInput(value, options);
			return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
		},
		openBytes: (value, { signal, noFollow }) =>
			openNativeByteSource(resolve(value.slice(1)), signal, noFollow ? { noFollow } : {}),
	};
}
