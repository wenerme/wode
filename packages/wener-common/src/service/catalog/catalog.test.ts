import { createConfiguredServiceCatalog, createMemoryServiceCatalog, type ServiceInfo } from '@wener/common/service/catalog';
import { describe, expect, it } from 'vitest';

function entry(id: string, key = id, type = 'db'): ServiceInfo {
	return { id, key, type, readonly: true };
}

describe('memory service catalog', () => {
	it('uses the same index for seeded and dynamically registered metadata without retaining connection fields', async () => {
		const seeded = { ...entry('id-1', 'primary'), baseUrl: 'https://fixture.invalid', options: { token: 'fixture-only' } };
		const { catalog, registerService, unregisterService } = createMemoryServiceCatalog({ services: [seeded] });
		const added = { ...entry('id-2', 'constructor'), title: 'Dynamic entry' };
		registerService(added);
		added.title = 'Outside mutation';
		expect(await catalog.getService({ key: 'constructor' })).toMatchObject({ id: 'id-2', title: 'Dynamic entry' });
		const found = (await catalog.getService({ id: 'id-1' }))!;
		expect(found).toEqual(entry('id-1', 'primary'));
		found.key = 'Mutated copy';
		expect(await catalog.getService({ key: 'primary' })).toEqual(entry('id-1', 'primary'));
		expect((await catalog.listService()).items.map(({ id }) => id)).toEqual(['id-1', 'id-2']);
		expect(() => registerService(entry('id-1', 'fresh-key'))).toThrow('Duplicate');
		expect(() => registerService(entry('fresh-id', 'primary'))).toThrow('Duplicate');
		expect(unregisterService('id-2')).toBe(true);
		expect(unregisterService('id-2')).toBe(false);
		expect(await catalog.getService({ key: 'constructor' })).toBeUndefined();
		registerService(entry('id-3', 'constructor'));
		expect(await catalog.getService({ key: 'constructor' })).toMatchObject({ id: 'id-3' });
		expect(Object.keys(catalog).sort()).toEqual(['getService', 'listService', 'listServiceSchema']);
	});

	it('registers and copies type schemas independently of service instances', async () => {
		const configSchema = { properties: { region: { type: 'string' } } };
		const { catalog, registerServiceSchema, unregisterServiceSchema } = createMemoryServiceCatalog({ services: [entry('only-db')] });
		registerServiceSchema({ type: 'future', publicConfigSchema: false, title: 'No instances yet' });
		registerServiceSchema({ type: 'db', publicConfigSchema: configSchema });
		configSchema.properties.region.type = 'number';
		expect((await catalog.listService({ type: 'future' })).items).toEqual([]);
		expect((await catalog.listServiceSchema({ query: 'INSTANCES' })).items).toMatchObject([{ type: 'future', publicConfigSchema: false }]);
		const [schema] = (await catalog.listServiceSchema({ type: 'db' })).items;
		expect(schema.publicConfigSchema).toEqual({ properties: { region: { type: 'string' } } });
		schema.description = 'Outside mutation';
		expect((await catalog.listServiceSchema({ type: 'db' })).items[0].description).toBeUndefined();
		expect(() => registerServiceSchema({ type: 'db' })).toThrow('Duplicate');
		expect(unregisterServiceSchema('db')).toBe(true);
		expect((await catalog.listServiceSchema({ type: 'db' })).items).toEqual([]);
		expect(await catalog.getService({ id: 'only-db' })).toMatchObject({ type: 'db' });
	});

	it('paginates exact type and query filters with snapshot-local cursors', async () => {
		const seed = { services: [entry('p-1'), entry('p-2'), entry('p-3', 'p-3', 'http'), entry('other')] };
		const { catalog, registerService } = createMemoryServiceCatalog(seed);
		const first = await catalog.listService({ type: 'db', query: 'P-', limit: 1 });
		expect(first.items).toEqual([entry('p-1')]);
		expect(first.nextCursor).toBeDefined();
		const next = { type: 'db', query: ' p- ', limit: 2, cursor: first.nextCursor };
		await expect(catalog.listService(next)).resolves.toEqual({ items: [entry('p-2')] });
		await expect(catalog.listService({ ...next, type: 'http' })).rejects.toThrow('cursor');
		await expect(catalog.listService({ ...next, query: 'other' })).rejects.toThrow('cursor');
		await expect(catalog.listServiceSchema(next)).rejects.toThrow('cursor');
		await expect(createMemoryServiceCatalog(seed).catalog.listService(next)).rejects.toThrow('cursor');
		registerService(entry('p-4'));
		await expect(catalog.listService(next)).rejects.toThrow('stale');
	});

	it.each(['listService', 'listServiceSchema'] as const)('%s defaults to 50 and paginates at the 500-item limit', async (method) => {
		const types = Array.from({ length: 502 }, (_, i) => `type-${i}`);
		const { catalog } = createMemoryServiceCatalog({
			services: types.map((type) => entry(type, type, type)),
			schemas: types.map((type) => ({ type })),
		});
		const defaultPage = await catalog[method]();
		expect(defaultPage.items.map(({ type }) => type)).toEqual(types.slice(0, 50));
		expect(defaultPage.nextCursor).toBeDefined();

		const first = await catalog[method]({ limit: 500 });
		expect(first.items.map(({ type }) => type)).toEqual(types.slice(0, 500));
		expect(first.nextCursor).toBeDefined();
		const last = await catalog[method]({ limit: 500, cursor: first.nextCursor });
		expect(last.items.map(({ type }) => type)).toEqual(types.slice(500));
		expect(last.nextCursor).toBeUndefined();
	});

	it.each([0, -1, 1.5, 501, NaN, Infinity])('rejects page size %s in both list methods', async (limit) => {
		const { catalog } = createMemoryServiceCatalog();
		await expect(catalog.listService({ limit })).rejects.toThrow('page size');
		await expect(catalog.listServiceSchema({ limit })).rejects.toThrow('page size');
	});

	it('honors cancellation for all reads', async () => {
		const { catalog } = createMemoryServiceCatalog();
		const reason = new Error('fixture cancelled');
		const options = { signal: AbortSignal.abort(reason) };
		await expect(catalog.getService({ id: 'unused' }, options)).rejects.toBe(reason);
		await expect(catalog.listService(undefined, options)).rejects.toBe(reason);
		await expect(catalog.listServiceSchema(undefined, options)).rejects.toBe(reason);
	});
});

it('projects an already resolved service set without needing a CLI context or exposing connection values', async () => {
	const services = {
		main: {
			provider: 'pg', id: 'upstream-id', title: 'Database', readOnly: false,
			baseUrl: 'https://fixture.invalid', headers: { Authorization: 'fixture-only' },
		},
	};
	const configuredServices = { ...services, off: { provider: 'pg', disabled: true, readOnly: true } };
	const { catalog, getEntry } = createConfiguredServiceCatalog({ services, configuredServices, defaults: { sql: 'main' } }, {
		resolveProviderName: (type) => type === 'pg' ? 'sql' : undefined,
	});
	await expect(catalog.getService({ key: 'main' })).resolves.toEqual({
		id: 'main', key: 'main', type: 'sql', title: 'Database', readonly: false,
	});
	await expect(catalog.getService({ id: 'upstream-id' })).resolves.toBeUndefined();
	expect(getEntry('main')).toMatchObject({ isDefault: true, ambiguous: false });
	expect(getEntry('off')).toMatchObject({ enabled: false, isDefault: false });
});
