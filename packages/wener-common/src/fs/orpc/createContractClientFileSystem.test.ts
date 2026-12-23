import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRouterClient, implement } from '@orpc/server';
import { createMemoryFileSystem } from '@wener/common/fs';
import { createNodeFileSystem } from '@wener/common/fs/node';
import { expect, it, vi } from 'vitest';
import { createContractClientFileSystem } from './createContractClientFileSystem';
import { FileSystemContract } from './FileSystemContract';
import { createFileSystemContractImpl } from './server/createFileSystemContractImpl';

const bytes = Uint8Array.of(10, 20, 30, 40, 50, 60);
const shared = new Uint8Array(new SharedArrayBuffer(2));
shared.set([70, 80]);

it.each([
	{ name: 'full buffer', view: bytes, expected: [10, 20, 30, 40, 50, 60] },
	{ name: 'short prefix', view: bytes.subarray(0, 2), expected: [10, 20] },
	{ name: 'nonzero offset', view: bytes.subarray(1, 3), expected: [20, 30] },
	{ name: 'pooled Buffer', view: Buffer.from([11, 22, 33, 44]).subarray(1, 3), expected: [22, 33] },
	{ name: 'empty prefix', view: bytes.subarray(0, 0), expected: [] },
	{ name: 'empty interior', view: bytes.subarray(2, 2), expected: [] },
	{ name: 'DataView', view: new DataView(bytes.buffer, 1, 3), expected: [20, 30, 40] },
	{ name: 'Uint16Array', view: new Uint16Array(bytes.buffer, 2, 1), expected: [30, 40] },
	{ name: 'shared buffer', view: shared, expected: [70, 80] },
])('transmits only visible bytes in each direction: $name', async ({ view, expected }) => {
	const memory = createMemoryFileSystem();
	const binary = view instanceof Uint8Array ? view : new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
	vi.spyOn(memory, 'readFile').mockResolvedValue(binary);
	const sent = vi.fn();
	const client = createRouterClient({
		...createFileSystemContractImpl(memory),
		writeFile: implement(FileSystemContract).writeFile.handler(({ input }) => {
			sent([...Buffer.from(input.base64, 'base64')]);
			return {};
		}),
	});
	const remote = createContractClientFileSystem(client);
	await remote.writeFile('/data', view);
	expect(sent).toHaveBeenCalledWith(expected);
	const { base64 } = await client.readFile({ path: '/data' });
	expect([...Buffer.from(base64, 'base64')]).toEqual(expected);
	expect([...(await remote.readFile('/data'))]).toEqual(expected);
});

it('forwards byte limits and listing options and rejects oversized responses', async () => {
	const memory = createMemoryFileSystem();
	await memory.writeFile('/data', bytes);
	const read = vi.spyOn(memory, 'readFile');
	const list = vi.spyOn(memory, 'readdir');
	const remote = createContractClientFileSystem(createRouterClient(createFileSystemContractImpl(memory)));
	expect([...(await remote.readFile('/data', { maxBytes: 2 }))]).toEqual([10, 20]);
	expect(read).toHaveBeenCalledWith('/data', { encoding: 'binary', maxBytes: 2 });
	expect(await remote.readFile('/data', { maxBytes: 0 })).toHaveLength(0);
	read.mockResolvedValueOnce(bytes);
	await expect(remote.readFile('/data', { maxBytes: 2 })).rejects.toThrow('exceeded maxBytes 2');
	for (const hidden of [true, false]) {
		const options = { cursor: 'opaque-token', hidden, maxEntries: 1 };
		await remote.readdir('/', options);
		expect(list).toHaveBeenLastCalledWith('/', expect.objectContaining(options));
	}
});

it('preserves UTF-8 BOM bytes and text on local and remote reads, including bounded reads', async () => {
	const root = await mkdtemp(join(tmpdir(), 'fs-orpc-'));
	try {
		const bom = [0xef, 0xbb, 0xbf, 0x41];
		for (const local of [createMemoryFileSystem(), createNodeFileSystem({ root })]) {
			const remote = createContractClientFileSystem(createRouterClient(createFileSystemContractImpl(local)));
			await remote.writeFile('/bom', Uint8Array.from(bom));
			for (const fs of [local, remote]) {
				expect(await fs.readFile('/bom', { encoding: 'text' })).toBe('\uFEFFA');
				expect(await fs.readFile('/bom', { encoding: 'text', maxBytes: 3 })).toBe('\uFEFF');
				expect([...(await fs.readFile('/bom', { encoding: 'binary' }))]).toEqual(bom);
				expect([...(await fs.readFile('/bom', { maxBytes: 3 }))]).toEqual(bom.slice(0, 3));
			}
		}
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
