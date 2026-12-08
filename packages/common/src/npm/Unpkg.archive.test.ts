import { create, WriteEntry } from 'tar';
import { expect, it, vi } from 'vitest';
import { SQLiteStorage } from './SQLiteStorage';
import { Unpkg } from './Unpkg';
import type { UnpkgStorage } from './UnpkgStorage';

it.each([false, true])('serves uncached files from a gzip archive (interrupt write: %s)', async (interrupt) => {
	const archive = await new Response(create({ gzip: true }, [
		new WriteEntry({ path: 'package/index.js' }, 'export default 1;'),
		new WriteEntry({ path: 'package/data.bin' }, new Uint8Array([0, 42, 255])),
	])).arrayBuffer();
	const files = new Map<string, BufferSource>();
	const metadata = { _id: 'fixture@1.0.0', name: 'fixture', version: '1.0.0', dist: { tarball: 'https://registry.test/fixture.tgz' } };
	let raw: BufferSource | undefined;
	let interrupted = false;
	let indexed = false;
	const readRaw = vi.fn(() => raw);
	const storage: UnpkgStorage = {
		async init() {},
		saveRawFile: ({ data }) => { raw = data; },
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
		markArchiveIndexed: () => { indexed = true; },
		getPackageFileDataByPackageAndPath: ({ path }) => files.get(path),
		getPackageMetaByNameAndVersion: () => JSON.stringify(metadata),
		savePackage() {},
	};
	const fetch = vi.fn(async () => new Response(archive));
	const options = { fetch, storage, logger: { ...console, info() {}, trace() {}, warn() {} } };
	const unpkg = new Unpkg(options);
	if (interrupt) {
		await expect(unpkg.getPackageFile('fixture@1.0.0/data.bin')).rejects.toThrow('fixture write interrupted');
		expect([...files.keys()]).toEqual(['/index.js']);
		expect(indexed).toBe(false);
	}
	await expect(unpkg.getPackageFile('fixture@1.0.0/data.bin')).resolves.toEqual(Buffer.from([0, 42, 255]));
	await expect(unpkg.getPackageFile('fixture@1.0.0/index.js')).resolves.toEqual(Buffer.from('export default 1;'));
	expect(indexed).toBe(true);
	readRaw.mockClear();
	await expect(unpkg.getPackageFile('fixture@1.0.0/absent')).rejects.toMatchObject({ status: 404 });
	await expect(new Unpkg(options).getPackageFile('fixture@1.0.0/absent')).rejects.toMatchObject({ status: 404 });
	expect(readRaw).not.toHaveBeenCalled();
	expect(fetch).toHaveBeenCalledExactlyOnceWith(metadata.dist.tarball);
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
