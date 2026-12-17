import * as PublicCatalog from '@wener/common/service/catalog';
import { createMemoryCliConfigStore } from 'common/context';
import * as LegacyCatalog from 'common/service/catalog';
import { describe, expect, it, vi } from 'vitest';
import { createWebCli } from './web';

function output() {
	const lines: string[] = [];
	return {
		lines,
		io: {
			signal: new AbortController().signal,
			stdout: (text: string) => {
				lines.push(text);
			},
		},
	};
}

describe('service list effective catalog view (WOC-009)', () => {
	it('keeps the old catalog entry as a re-export of the public implementation', () => {
		expect(Object.keys(LegacyCatalog).sort()).toEqual(Object.keys(PublicCatalog).sort());
		expect(LegacyCatalog.createConfiguredServiceCatalog).toBe(PublicCatalog.createConfiguredServiceCatalog);
		expect(LegacyCatalog.createMemoryServiceCatalog).toBe(PublicCatalog.createMemoryServiceCatalog);
	});

	it('projects one context without initializing any runtime, provider ports, or credentials', async () => {
		const config = createMemoryCliConfigStore({
			services: [{
				name: 'metrics', type: 'prom', id: 'upstream-routing-id', title: 'Metrics', summary: 'Dashboards',
				baseUrl: 'https://fixture.invalid', headers: { Authorization: 'fixture-only' },
				options: { password: '${secrets.FIXTURE_ONLY}' },
			}],
			contexts: { local: {}, other: { services: [{ name: 'metrics', type: 'system', readOnly: false }] } },
		});
		const load = vi.spyOn(config, 'load');
		const unused = vi.fn(() => { throw new Error('Discovery must not open a runtime'); });
		const cli = createWebCli({ config, getEnv: unused, fetch: unused, hostExtensions: [{ name: 'fixture', providerPorts: unused }] });
		const { io, lines } = output();
		await cli.executeLine('svc list --json', io);
		await cli.executeLine('svc get metrics --json', io);
		expect(load).toHaveBeenCalledTimes(2);
		expect(JSON.parse(lines.pop()!)).toEqual({
			id: 'metrics', key: 'metrics', type: 'prometheus', title: 'Metrics', summary: 'Dashboards', readonly: true,
		});
		const catalog = await cli.serviceCatalog({ context: 'other' });
		expect(await catalog.getService({ id: 'metrics' })).toMatchObject({ type: 'system', readonly: false });
		const schema = await catalog.listServiceSchema({ type: 'redis' });
		expect(schema.items).toMatchObject([{ type: 'redis', publicConfigSchema: expect.any(Object) }]);
		expect((await catalog.listService({ type: 'redis' })).items).toEqual([]);
		expect(unused).not.toHaveBeenCalled();
	});

	it('lists registered types even when the host cannot load configuration', async () => {
		const load = vi.fn(async () => { throw new Error('No selected config'); });
		const cli = createWebCli({ config: { load, save: vi.fn() } });
		const { io, lines } = output();
		await cli.executeLine('svc providers --json', io);
		expect(JSON.parse(lines.pop()!)).toContainEqual({ name: 'linear' });
		await cli.executeLine('svc type list --json', io);
		expect(JSON.parse(lines.pop()!)).toContainEqual(expect.objectContaining({ name: 'linear' }));
		await cli.executeLine('svc type info prom --json', io);
		expect(JSON.parse(lines.pop()!)).toMatchObject({ name: 'prometheus' });
		expect(load).not.toHaveBeenCalled();
	});

	it('keeps type discovery independent of an unrelated provider schema exporter', async () => {
		const create = vi.fn(() => { throw new Error('Discovery must not create a client'); });
		const toJSONSchema = vi.fn(() => { throw new Error('Broken legacy converter'); });
		const safeParse = (data: unknown) => ({ success: true as const, data });
		const cli = createWebCli({ providers: [
			{ name: 'broken-converter', create, optionsSchema: { safeParse, toJSONSchema } },
			{ name: 'broken-schema', create, optionsSchema: { safeParse, jsonSchema: { invalid: toJSONSchema } } },
			{ name: 'legacy-type', create, optionsSchema: { safeParse, toJSONSchema: () => ({ type: 'object' }) } },
		] });
		const { io, lines } = output();
		await cli.executeLine('svc providers --json', io);
		expect(JSON.parse(lines.pop()!)).toContainEqual({ name: 'broken-schema' });
		await cli.executeLine('svc type list --json', io);
		expect(JSON.parse(lines.pop()!)).toContainEqual(expect.objectContaining({ name: 'broken-converter', options: 'no' }));
		await cli.executeLine('svc type info system --json', io);
		expect(JSON.parse(lines.pop()!)).toMatchObject({ name: 'system' });
		await cli.executeLine('svc type info legacy-type --json', io);
		expect(JSON.parse(lines.pop()!)).toMatchObject({ name: 'legacy-type', optionsSchema: { type: 'object' } });
		const schemas = await (await cli.serviceCatalog()).listServiceSchema({ query: 'broken-' });
		expect(schemas.items.map(({ type }) => type)).toEqual(['broken-converter', 'broken-schema']);
		expect(schemas.items.every(({ publicConfigSchema }) => publicConfigSchema === undefined)).toBe(true);
		expect(toJSONSchema).not.toHaveBeenCalled();
		expect(create).not.toHaveBeenCalled();
	});

	it('does not truncate the existing CLI list at the first catalog page', async () => {
		const services = Array.from({ length: 55 }, (_, i) => ({ name: `system-${i}`, type: 'system' }));
		const cli = createWebCli({ config: createMemoryCliConfigStore({ services }) });
		const { io, lines } = output();
		await cli.executeLine('svc list --format "json(name)"', io);
		expect(JSON.parse(lines.pop()!)).toEqual(services.map(({ name }) => ({ name })));
	});

	it('shares type cursors across contexts but keeps instance cursors in their original snapshot', async () => {
		const config = createMemoryCliConfigStore({
			services: [{ name: 'primary', type: 'system' }, { name: 'secondary', type: 'system' }],
			contexts: { local: {}, other: {} },
		});
		const cli = createWebCli({ config });
		const local = await cli.serviceCatalog();
		const other = await cli.serviceCatalog({ context: 'other' });
		const types = await local.listServiceSchema({ limit: 1 });
		expect(types.nextCursor).toBeDefined();
		const next = await other.listServiceSchema({ limit: 1, cursor: types.nextCursor });
		expect(next.items).toHaveLength(1);
		expect(next.items[0].type).not.toBe(types.items[0].type);
		const services = await local.listService({ limit: 1 });
		expect(services.nextCursor).toBeDefined();
		await expect(other.listService({ limit: 1, cursor: services.nextCursor })).rejects.toThrow('catalog cursor');
	});

	it('marks a known provider instance as the default with no ambiguity', async () => {
		const cli = createWebCli({
			config: createMemoryCliConfigStore({
				services: [{ name: 'system', type: 'system' }],
				defaults: { system: 'system' },
			}),
		});
		const { io, lines } = output();
		await cli.executeLine('service list --json', io);
		const [entry] = JSON.parse(lines.pop() ?? '');
		expect(entry).toMatchObject({
			name: 'system',
			provider: 'system',
			status: 'known',
			disabled: false,
			default: true,
			ambiguous: false,
		});
	});

	it('flags a configured type with no matching provider as unknown', async () => {
		const cli = createWebCli({
			config: createMemoryCliConfigStore({ services: [{ name: 'ghost', type: 'ghost-type' }] }),
		});
		const { io, lines } = output();
		await cli.executeLine('service list --json', io);
		const [entry] = JSON.parse(lines.pop() ?? '');
		expect(entry).toMatchObject({ name: 'ghost', provider: 'ghost-type', status: 'unknown', default: false });
		expect(entry.capabilities).toEqual([]);
	});

	it('flags two enabled instances of the same provider as ambiguous without a unique default', async () => {
		const cli = createWebCli({
			config: createMemoryCliConfigStore({
				services: [
					{ name: 'primary', type: 'system' },
					{ name: 'secondary', type: 'system' },
				],
			}),
		});
		const { io, lines } = output();
		await cli.executeLine('service list --json', io);
		const entries = JSON.parse(lines.pop() ?? '');
		expect(entries.every((entry: { ambiguous: boolean }) => entry.ambiguous)).toBe(true);
		expect(entries.every((entry: { default: boolean }) => !entry.default)).toBe(true);
	});

	it('resolves ambiguity when one of two instances is the explicit default', async () => {
		const cli = createWebCli({
			config: createMemoryCliConfigStore({
				services: [
					{ name: 'primary', type: 'system' },
					{ name: 'secondary', type: 'system' },
				],
				defaults: { system: 'primary' },
			}),
		});
		const { io, lines } = output();
		await cli.executeLine('service list --json', io);
		const entries = JSON.parse(lines.pop() ?? '') as Array<{ name: string; default: boolean; ambiguous: boolean }>;
		const primary = entries.find((entry) => entry.name === 'primary')!;
		const secondary = entries.find((entry) => entry.name === 'secondary')!;
		expect(primary).toMatchObject({ default: true, ambiguous: false });
		expect(secondary).toMatchObject({ default: false, ambiguous: false });
	});

	it('reports a disabled instance without counting it toward ambiguity', async () => {
		const cli = createWebCli({
			config: createMemoryCliConfigStore({
				services: [
					{ name: 'primary', type: 'system' },
					{ name: 'secondary', type: 'system', disabled: true },
				],
			}),
		});
		const { io, lines } = output();
		await cli.executeLine('service list --json', io);
		const entries = JSON.parse(lines.pop() ?? '') as Array<{ name: string; disabled: boolean; ambiguous: boolean }>;
		const primary = entries.find((entry) => entry.name === 'primary')!;
		const secondary = entries.find((entry) => entry.name === 'secondary')!;
		expect(primary.ambiguous).toBe(false);
		expect(secondary).toMatchObject({ disabled: true, ambiguous: false });
	});
});
