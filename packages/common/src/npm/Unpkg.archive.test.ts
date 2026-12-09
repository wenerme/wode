import { create, WriteEntry } from 'tar';
import { expect, it, vi } from 'vitest';
import { SQLiteStorage } from './SQLiteStorage';
import { Unpkg } from './Unpkg';
import type { UnpkgStorage } from './UnpkgStorage';

const metadata = {
	_id: 'fixture@1.0.0',
	name: 'fixture',
	version: '1.0.0',
	dist: { tarball: 'https://registry.test/fixture.tgz' },
};
const quietLogger = { ...console, info() {}, trace() {}, warn() {} };

it.each([false, true])('serves uncached files from a gzip archive (interrupt write: %s)', async (interrupt) => {
	const archive = await new Response(
		create({ gzip: true }, [
			new WriteEntry({ path: 'package/', type: 'Directory' }),
			new WriteEntry({ path: 'package/link.js', type: 'SymbolicLink', linkpath: 'index.js' }),
			new WriteEntry({ path: 'package/invalid-link', type: 'SymbolicLink' }),
			new WriteEntry({ path: 'package/index.js' }, 'export default 1;'),
			new WriteEntry({ path: 'package/data.bin' }, new Uint8Array([0, 42, 255])),
			new WriteEntry({ path: 'root.txt', type: 'ContiguousFile' }, 'root file'),
		]),
	).arrayBuffer();
	const files = new Map<string, BufferSource>();
	let raw: BufferSource | undefined;
	let interrupted = false;
	let indexed = false;
	const readRaw = vi.fn(() => raw);
	const storage: UnpkgStorage = {
		async init() {},
		saveRawFile: ({ data }) => {
			raw = data;
		},
		getRawFileDataByUrl: readRaw,
		async savePackageFile({ path, data }) {
			await new Promise<void>((resolve) => setImmediate(resolve));
			if (interrupt && !interrupted && path === '/data.bin') {
				interrupted = true;
				throw new Error('fixture write interrupted');
			}
			files.set(path, data);
		},
		hasPackageFile: () => files.size > 0,
		isArchiveIndexed: () => indexed,
		markArchiveIndexed: () => {
			indexed = true;
		},
		getPackageFileDataByPackageAndPath: ({ path }) => files.get(path),
		getPackageMetaByNameAndVersion: () => JSON.stringify(metadata),
		savePackage() {},
	};
	const fetch = vi.fn(async () => new Response(archive));
	const warn = vi.fn();
	const options = { fetch, storage, logger: { ...quietLogger, warn } };
	const unpkg = new Unpkg(options);
	if (interrupt) {
		await expect(unpkg.getPackageFile('fixture@1.0.0/data.bin')).rejects.toThrow('fixture write interrupted');
		expect([...files.keys()]).toEqual(['/index.js']);
		expect(indexed).toBe(false);
	}
	await expect(unpkg.getPackageFile('fixture@1.0.0/data.bin')).resolves.toEqual(Buffer.from([0, 42, 255]));
	await expect(unpkg.getPackageFile('fixture@1.0.0/index.js')).resolves.toEqual(Buffer.from('export default 1;'));
	await expect(unpkg.getPackageFile('fixture@1.0.0/root.txt')).resolves.toEqual(Buffer.from('root file'));
	expect([...files.keys()]).toEqual(['/index.js', '/data.bin', '/root.txt']);
	expect(warn).toHaveBeenCalledWith(expect.stringContaining('TAR_ENTRY_INVALID'));
	expect(indexed).toBe(true);
	readRaw.mockClear();
	await expect(unpkg.getPackageFile('fixture@1.0.0/absent')).rejects.toMatchObject({ status: 404 });
	await expect(new Unpkg(options).getPackageFile('fixture@1.0.0/absent')).rejects.toMatchObject({ status: 404 });
	expect(readRaw).not.toHaveBeenCalled();
	expect(fetch).toHaveBeenCalledExactlyOnceWith(metadata.dist.tarball);
});

it('rejects a truncated file without marking the archive indexed', async () => {
	const archive = await new Response(
		create({}, [new WriteEntry({ path: 'package/index.js' }, 'export default 1;')]),
	).arrayBuffer();
	const storage = new SQLiteStorage({ database: ':memory:' });
	await storage.init();
	try {
		storage.savePackage({ name: metadata.name, version: metadata.version, meta: JSON.stringify(metadata) });
		const unpkg = new Unpkg({ storage, fetch: async () => new Response(archive.slice(0, 513)), logger: quietLogger });
		await expect(unpkg.getPackageFile('fixture@1.0.0/index.js')).rejects.toMatchObject({ code: 'TAR_BAD_ARCHIVE' });
		expect(storage.hasPackageFile(metadata._id)).toBe(false);
		expect(storage.isArchiveIndexed(metadata._id)).toBe(false);
	} finally {
		storage.cache.close();
	}
});

it('stores the archive completion marker separately from cached files in SQLite', async () => {
	const storage = new SQLiteStorage({ database: ':memory:' });
	await storage.init();
	try {
		const id = 'fixture@1.0.0';
		storage.savePackageFile({ package: id, path: '/index.js', size: 1, data: new Uint8Array([42]) });
		expect(storage.hasPackageFile(id)).toBe(true);
		expect(storage.isArchiveIndexed(id)).toBe(false);
		storage.markArchiveIndexed(id);
		const reopened = new SQLiteStorage({ cache: storage.cache });
		await reopened.init();
		expect(reopened.isArchiveIndexed(id)).toBe(true);
		expect(reopened.isArchiveIndexed('fixture@1.0.1')).toBe(false);
	} finally {
		storage.cache.close();
	}
});
