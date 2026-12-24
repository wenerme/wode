import { BaseEntity } from '@mikro-orm/core';
import type { EntityManager } from '@mikro-orm/sql';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { FileSystemErrorCode } from '../FileSystemError';
import { runFileSystemBenchmark } from '../tests/runFileSystemBenchmark';
import {
	runFileSystemTestBasic,
	runFileSystemTestCopyOperations,
	runFileSystemTestDirectoryOperations,
	runFileSystemTestEdgeCases,
	runFileSystemTestFileOperations,
	runFileSystemTestRemoveOperations,
	runFileSystemTestRenameOperations,
	runFileSystemTestStreams,
	runFileSystemTestValidation,
} from '../tests/runFileSystemTest';
import { createDatabaseFileSystem, FileNodeContentEntity, FileNodeMetaEntity } from './createDatabaseFileSystem';
import { loadTestDatabase } from './loadTestDatabase';

const unsupportedCapabilities = {
	writableStream: false,
	readableStream: false,
	readStream: false,
	writeStream: false,
	abort: false,
};

describe('DatabaseFileSystem', () => {
	let fs: ReturnType<typeof createDatabaseFileSystem>;
	let em: EntityManager;
	let orm: Awaited<ReturnType<typeof loadTestDatabase>>['orm'];

	beforeEach(async () => {
		const { em: entityManager, orm: database } = await loadTestDatabase();
		em = entityManager as any;
		orm = database;

		fs = createDatabaseFileSystem({
			getEntityManager: () => (em as any).fork(),
		});

		// Setup initial state: ensure root directory exists and create /README.txt
		const rootNode = await fs.ensureRootNode();

		// Create /README.txt file using EntityManager
		const content = Buffer.from('Hello');
		const readmeFile = em.create(FileNodeMetaEntity, {
			filename: 'README.txt',
			parent: rootNode,
			kind: 'file',
			size: content.length,
			content: content,
			atime: new Date(),
			btime: new Date(),
			ctime: new Date(),
			mtime: new Date(),
		} as any);
		await em.persist(readmeFile).flush();
	}, 30000);

	afterEach(async () => {
		await orm?.close(true);
	});

	test('basic stat/list/root behavior', async () => {
		await runFileSystemTestBasic(fs);
	}, 60000);

	test('input validation', async () => {
		await runFileSystemTestValidation(fs);
	}, 60000);

	test('streams are capability-gated', async () => {
		await runFileSystemTestStreams(fs, unsupportedCapabilities);
	}, 60000);

	test('file operations', async () => {
		await runFileSystemTestFileOperations(fs);
	}, 60000);

	test('directory operations', async () => {
		await runFileSystemTestDirectoryOperations(fs);
	}, 60000);

	test('remove operations', async () => {
		await runFileSystemTestRemoveOperations(fs);
	}, 60000);

	test('rm protects root metadata and external content through root aliases', async () => {
		const large = 'x'.repeat(1024);
		await fs.writeFile('/keep/external.bin', large);
		const root = await em.findOneOrFail(FileNodeMetaEntity, { parent: null });
		const external = await em.findOneOrFail(FileNodeMetaEntity, { filename: 'external.bin' });

		await expect(fs.rm('/tmp/..', { recursive: true })).rejects.toMatchObject({ code: FileSystemErrorCode.EBUSY });
		await expect(fs.rm('/')).rejects.toMatchObject({ code: FileSystemErrorCode.EBUSY });
		for (const path of ['/', '//', '/./', '/..', '/keep//../', '.', './', '..', 'tmp/..', 'tmp/../../']) {
			await expect(fs.rm(path, { recursive: true, force: true })).rejects.toMatchObject({
				code: FileSystemErrorCode.EBUSY,
			});
		}

		expect(await em.count(FileNodeMetaEntity, { id: root.id, parent: null, filename: '' })).toBe(1);
		expect(await em.count(FileNodeContentEntity, { node: external })).toBe(1);
		expect(await fs.readFile('/keep/external.bin', { encoding: 'text' })).toBe(large);
		expect(await fs.readFile('/README.txt', { encoding: 'text' })).toBe('Hello');
	});

	test('rm rejects root before requesting an entity manager', async () => {
		const offline = createDatabaseFileSystem({
			getEntityManager: () => {
				throw new Error('unexpected database access');
			},
		});
		await expect(offline.rm('tmp/../', { force: true })).rejects.toMatchObject({ code: FileSystemErrorCode.EBUSY });
	});

	test('recursive rm deletes inline nodes and their external content only within the subtree', async () => {
		const large = 'x'.repeat(1024);
		await fs.writeFile('/remove/inline.txt', 'inline');
		await fs.writeFile('/remove/nested/external.bin', large);
		await fs.writeFile('/keep/other.bin', large);

		const inline = await em.findOneOrFail(FileNodeMetaEntity, { filename: 'inline.txt' });
		const external = await em.findOneOrFail(FileNodeMetaEntity, { filename: 'external.bin' });
		const kept = await em.findOneOrFail(FileNodeMetaEntity, { filename: 'other.bin' });
		expect(await em.count(FileNodeContentEntity, { node: inline })).toBe(0);
		expect(await em.count(FileNodeContentEntity, { node: external })).toBe(1);
		expect(await em.count(FileNodeContentEntity)).toBe(2);

		await expect(fs.rm('/remove', { force: true })).rejects.toMatchObject({ code: FileSystemErrorCode.ENOTEMPTY });
		expect(await em.count(FileNodeContentEntity, { node: external })).toBe(1);
		await fs.rm('keep/../remove/', { recursive: true });

		expect(await em.count(FileNodeContentEntity, { node: external })).toBe(0);
		expect(await em.count(FileNodeMetaEntity, { id: { $in: [inline.id, external.id] } })).toBe(0);
		expect(await em.count(FileNodeMetaEntity, { filename: 'nested' })).toBe(0);
		expect(await fs.exists('/remove')).toBe(false);
		expect(await em.count(FileNodeContentEntity, { node: kept })).toBe(1);
		expect(await em.count(FileNodeContentEntity)).toBe(1);
		expect(await fs.readFile('/keep/other.bin', { encoding: 'text' })).toBe(large);
		await fs.rm('/keep/other.bin');
		expect(await em.count(FileNodeContentEntity)).toBe(0);
	});

	test('recursive rm reloads an already initialized directory collection', async () => {
		await fs.mkdir('/remove');
		const cached = em.fork();
		const folder = await cached.findOneOrFail(FileNodeMetaEntity, { filename: 'remove' }, { populate: ['children'] });
		expect(folder.children.getItems()).toHaveLength(0);
		await fs.writeFile('/remove/added-later.bin', 'x'.repeat(1024));

		await createDatabaseFileSystem({ getEntityManager: () => cached }).rm('/remove', { recursive: true });
		expect(await em.count(FileNodeMetaEntity, { filename: 'added-later.bin' })).toBe(0);
		expect(await em.count(FileNodeContentEntity)).toBe(0);
	});

	test('recursive rm keeps an external file moved out of a cached directory', async () => {
		const large = 'x'.repeat(1024);
		await fs.writeFile('/remove/moved.bin', large);
		await fs.mkdir('/keep');
		const cached = em.fork();
		const folder = await cached.findOneOrFail(FileNodeMetaEntity, { filename: 'remove' }, { populate: ['children'] });
		const [file] = folder.children.getItems();
		expect(file.filename).toBe('moved.bin');
		await fs.rename('/remove/moved.bin', '/keep/moved.bin');

		await createDatabaseFileSystem({ getEntityManager: () => cached }).rm('/remove', { recursive: true });
		const keep = await em.findOneOrFail(FileNodeMetaEntity, { filename: 'keep' });
		expect(await em.count(FileNodeMetaEntity, { id: file.id, parent: keep })).toBe(1);
		expect(await em.count(FileNodeContentEntity, { node: file.id })).toBe(1);
		expect(await fs.readFile('/keep/moved.bin', { encoding: 'text' })).toBe(large);
	});

	test('recursive rm follows stored parent links even in an existing malformed subtree', async () => {
		const large = 'x'.repeat(1024);
		await fs.writeFile('/remove/parent.bin', large);
		await fs.writeFile('/child.bin', large);
		const parent = await em.findOneOrFail(FileNodeMetaEntity, { filename: 'parent.bin' });
		// Model a legacy child linked to a non-directory node, regardless of API validation.
		await em.nativeUpdate(FileNodeMetaEntity, { filename: 'child.bin' }, { parent });
		expect(await fs.exists('/remove/parent.bin/child.bin')).toBe(true);

		await fs.rm('/remove', { recursive: true });
		expect(await em.count(FileNodeMetaEntity, { filename: { $in: ['parent.bin', 'child.bin'] } })).toBe(0);
		expect(await em.count(FileNodeContentEntity)).toBe(0);
	});

	test('recursive rm rolls back external content cleanup if deleting metadata fails', async () => {
		const large = 'x'.repeat(1024);
		await fs.writeFile('/remove/nested/fail.bin', large);
		await em.execute(`create trigger block_test_delete before delete on file_node_meta
			when old.filename = 'fail.bin' begin select raise(abort, 'blocked fixture delete'); end`);

		await expect(fs.rm('/remove', { recursive: true })).rejects.toThrow('blocked fixture delete');
		expect(await fs.readFile('/remove/nested/fail.bin', { encoding: 'text' })).toBe(large);
		expect(await em.count(FileNodeContentEntity)).toBe(1);
	});

	test('recursive rm joins a caller transaction and can be rolled back by the caller', async () => {
		const large = 'x'.repeat(1024);
		await fs.writeFile('/remove/nested/outer.bin', large);
		await expect(
			em.transactional(async (tx) => {
				await createDatabaseFileSystem({ getEntityManager: () => tx }).rm('/remove', { recursive: true });
				expect(await tx.count(FileNodeContentEntity)).toBe(0);
				throw new Error('fixture outer rollback');
			}),
		).rejects.toThrow('fixture outer rollback');
		expect(await fs.readFile('/remove/nested/outer.bin', { encoding: 'text' })).toBe(large);
	});

	test('rename operations', async () => {
		await runFileSystemTestRenameOperations(fs);
	}, 60000);

	test('copy operations', async () => {
		await runFileSystemTestCopyOperations(fs);
	}, 60000);

	test('edge cases', async () => {
		await runFileSystemTestEdgeCases(fs);
	}, 60000);

	test('root node exists', async () => {
		const stat = await fs.stat('/');
		expect(stat.kind).toBe('directory');
	});

	test('benchmark smoke', async () => {
		const result = await runFileSystemBenchmark(fs, {
			smallFileCount: 30,
			largeFileCount: 6,
			largeFileSize: 8 * 1024,
			concurrency: 6,
			log: () => {},
		});
		expect(result.ops).toBeGreaterThan(0);
		expect(result.bytesRead).toBe(result.bytesWritten);
		expect(result.opsPerSecond).toBeGreaterThan(0);
	}, 60000);

	test('defineEntity runtime shape and storage paths', async () => {
		const meta = new FileNodeMetaEntity();
		const contentEntity = new FileNodeContentEntity();
		expect(meta).toBeInstanceOf(BaseEntity);
		expect(contentEntity).toBeInstanceOf(BaseEntity);
		expect(typeof meta.assign).toBe('function');
		expect(typeof contentEntity.assign).toBe('function');

		await fs.writeFile('/small.txt', 'small');
		const smallNode = await em.findOneOrFail(FileNodeMetaEntity, { filename: 'small.txt' });
		expect(Buffer.from(smallNode.content ?? []).toString()).toBe('small');
		expect(await em.findOne(FileNodeContentEntity, { node: smallNode })).toBeNull();

		const large = 'x'.repeat(1024);
		await fs.writeFile('/large.bin', large);
		const largeNode = await em.findOneOrFail(FileNodeMetaEntity, { filename: 'large.bin' });
		const largeContent = await em.findOneOrFail(FileNodeContentEntity, { node: largeNode });
		expect(largeNode.content).toBeNull();
		await em.populate(largeContent, ['content']);
		expect(Buffer.from(largeContent.content).toString()).toBe(large);
		expect(await fs.readFile('/large.bin', { encoding: 'text' })).toBe(large);
	});
});
