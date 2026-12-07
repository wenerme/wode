import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { ISecretService, SecretKey } from '@wener/common/secret';

const maxKeyBytes = 256;
const maxValueBytes = 16 * 1024;
// JSON may escape each input byte to six characters (e.g. "\u0000").
const maxWireBytes = 128 * 1024;
const timeoutMs = 30_000;
type Operation = 'get' | 'create' | 'delete';

const unavailable = () =>
	new Error('macOS Keychain helper unavailable. Ensure keychain.swift is installed beside woctl and enable Xcode tools (xcode-select --install).');
const invalidReply = () => new Error('Invalid reply from macOS Keychain helper');
const aborted = () => new DOMException('macOS Keychain operation cancelled', 'AbortError');

function validString(value: unknown, limit: number): value is string {
	return typeof value === 'string' && value.length <= limit && value.isWellFormed() && Buffer.byteLength(value) <= limit;
}

function validKeyPart(value: unknown): value is string {
	return validString(value, maxKeyBytes) && value.length > 0 && !value.includes('\0');
}

function runHelper(request: string, signal?: AbortSignal): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) return reject(aborted());
		let child: ReturnType<typeof spawn>;
		try {
			const moduleUrl = typeof __filename === 'string' ? pathToFileURL(__filename) : import.meta.url;
			const helper = fileURLToPath(new URL('./keychain.swift', moduleUrl));
			child = spawn('/usr/bin/swift', [helper], {
				detached: true, // Give the Swift driver and frontend a private process group for cancellation.
				stdio: ['pipe', 'pipe', 'ignore'],
				env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin' },
			});
		} catch {
			return reject(unavailable());
		}
		const stdin = child.stdin!;
		const stdout = child.stdout!;
		const chunks: Buffer[] = [];
		let size = 0;
		let settled = false;
		let writeFailed = false;
		const finish = (error?: Error, terminate = false) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			signal?.removeEventListener('abort', onAbort);
			if (terminate && child.pid !== undefined) {
				try { process.kill(-child.pid, 'SIGKILL'); }
				catch { child.kill('SIGKILL'); }
			}
			stdin.destroy();
			stdout.destroy();
			if (error) reject(error);
			else resolve(Buffer.concat(chunks, size));
			chunks.length = 0;
		};
		const onAbort = () => finish(aborted(), true);
		const timer = setTimeout(() => finish(new Error('macOS Keychain operation timed out'), true), timeoutMs);
		child.on('error', () => finish(unavailable(), true));
		child.once('close', (code) => finish(code !== 0 ? unavailable() : writeFailed ? invalidReply() : undefined));
		// Swift startup failures can close stdin before reading. Let the exit status classify that case.
		stdin.on('error', () => { writeFailed = true; });
		stdout.on('error', () => finish(invalidReply(), true));
		stdout.on('data', (chunk: Buffer) => {
			if (settled) return;
			size += chunk.length;
			if (size > maxWireBytes) finish(invalidReply(), true);
			else chunks.push(chunk);
		});
		signal?.addEventListener('abort', onAbort, { once: true });
		if (signal?.aborted) onAbort();
		else stdin.end(request, 'utf8');
	});
}

function request(op: 'get', key: SecretKey, value: undefined, signal?: AbortSignal): Promise<string | null>;
function request(op: 'create', key: SecretKey, value: string, signal?: AbortSignal): Promise<void>;
function request(op: 'delete', key: SecretKey, value: undefined, signal?: AbortSignal): Promise<boolean>;
async function request(
	op: Operation, key: SecretKey, value: string | undefined, signal?: AbortSignal,
): Promise<string | boolean | null | void> {
	if (signal?.aborted) throw aborted();
	const service = key?.service;
	const name = key?.name;
	if (!validKeyPart(service) || !validKeyPart(name)) throw new Error('Invalid macOS Keychain key');
	if (op === 'create' && !validString(value, maxValueBytes)) throw new Error('Invalid macOS Keychain value');
	const input = JSON.stringify(op === 'create' ? { op, service, name, value } : { op, service, name });
	if (Buffer.byteLength(input) > maxWireBytes) throw new Error('Invalid macOS Keychain request');
	const data = await runHelper(input, signal);
	let reply: Record<string, unknown>;
	let wire: string;
	try {
		wire = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data);
		reply = JSON.parse(wire);
	} catch {
		throw invalidReply();
	}
	if (!reply || typeof reply !== 'object' || Array.isArray(reply)) throw invalidReply();
	const status = reply.status;
	const count = Object.keys(reply).length;
	// Count field separators outside JSON strings so duplicate fields cannot be silently collapsed.
	if (wire.match(/"(?:[^"\\]|\\.)*"|:/gs)?.filter((token) => token === ':').length !== count) throw invalidReply();
	if (op === 'get' && status === 'found' && count === 2 && validString(reply.value, maxValueBytes)) return reply.value;
	if (count !== 1) throw invalidReply();
	if (status === 'missing' && op !== 'create') return op === 'get' ? null : false;
	if (status === 'created' && op === 'create') return;
	if (status === 'deleted' && op === 'delete') return true;
	if (status === 'duplicate' && op === 'create') throw new Error('macOS Keychain item already exists');
	if (status === 'denied') throw new Error('macOS Keychain access denied. Check that the default keychain is unlocked and accessible.');
	if (status === 'unavailable') throw new Error('The default macOS Keychain is unavailable');
	if (status === 'failed') throw new Error('macOS Keychain operation failed');
	throw invalidReply();
}

export function createNativeSecretService(): ISecretService | undefined {
	if (process.platform !== 'darwin') return undefined;
	return {
		get: (key, options) => request('get', key, undefined, options?.signal),
		create: (key, value, options) => request('create', key, value, options?.signal),
		delete: (key, options) => request('delete', key, undefined, options?.signal),
	};
}
