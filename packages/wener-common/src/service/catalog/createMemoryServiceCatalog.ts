import type { CatalogPage, IServiceCatalog, ListServiceRequest, ServiceInfo, ServiceSchema } from './IServiceCatalog';

export interface MemoryServiceCatalogSeed {
	services?: Iterable<ServiceInfo>;
	schemas?: Iterable<ServiceSchema>;
}

const maxLimit = 500;
let nextCatalogId = 0;

/**
 * Browser-safe in-memory store for an already visible set of descriptions. Pass only `catalog` to readers;
 * the registration functions are for the owning host, not discovery clients.
 */
export function createMemoryServiceCatalog(seed: MemoryServiceCatalogSeed = {}) {
	const catalogId = ++nextCatalogId;
	let revision = 0;
	const services = new Map<string, ServiceInfo>();
	const serviceKeys = new Map<string, ServiceInfo>();
	const schemas = new Map<string, ServiceSchema>();
	let serviceOrder: ServiceInfo[] | undefined;
	let schemaOrder: ServiceSchema[] | undefined;

	function registerService({ id, key, type, title, summary, description, readonly }: ServiceInfo): void {
		if (!id.trim() || !type.trim() || (key !== undefined && !key.trim())) throw new Error('Invalid catalog service');
		if (services.has(id) || (key !== undefined && serviceKeys.has(key))) throw new Error('Duplicate catalog service id or key');
		// Copy only declared metadata. Structural typing must not carry extra instance fields into discovery.
		const item: ServiceInfo = { id, type, key, title, summary, description, readonly };
		services.set(id, item);
		if (key !== undefined) serviceKeys.set(key, item);
		serviceOrder = undefined;
		revision++;
	}

	function unregisterService(id: string): boolean {
		const item = services.get(id);
		if (!item) return false;
		services.delete(id);
		if (item.key !== undefined) serviceKeys.delete(item.key);
		serviceOrder = undefined;
		revision++;
		return true;
	}

	function registerServiceSchema({ type, title, summary, description, publicConfigSchema }: ServiceSchema): void {
		if (!type.trim()) throw new Error('Invalid catalog service type');
		if (schemas.has(type)) throw new Error('Duplicate catalog service type');
		schemas.set(type, structuredClone({ type, title, summary, description, publicConfigSchema }));
		schemaOrder = undefined;
		revision++;
	}

	function unregisterServiceSchema(type: string): boolean {
		if (!schemas.delete(type)) return false;
		schemaOrder = undefined;
		revision++;
		return true;
	}

	for (const service of seed.services ?? []) registerService(service);
	for (const schema of seed.schemas ?? []) registerServiceSchema(schema);

	function list<T extends ServiceSchema>(
		entries: readonly T[],
		kind: 'service' | 'schema',
		{ type, query, cursor, limit = 50 }: ListServiceRequest,
		searchKeys?: (entry: T) => readonly (string | undefined)[],
	): CatalogPage<T> {
		if (!Number.isSafeInteger(limit) || limit < 1 || limit > maxLimit) throw new Error('Invalid service catalog page size');
		const needle = query?.trim().toLowerCase() || '';
		const prefix = `${encodeURIComponent(JSON.stringify([catalogId, revision, kind, type, needle]))}:`;
		let offset = 0;
		if (cursor !== undefined) {
			const position = cursor.startsWith(prefix) ? cursor.slice(prefix.length) : '';
			offset = Number(position);
			if (!Number.isSafeInteger(offset) || offset < 1 || String(offset) !== position)
				throw new Error('Invalid or stale service catalog cursor');
		}
		const matching = type === undefined && !needle ? entries : entries.filter((entry) =>
			(type === undefined || entry.type === type) &&
			(!needle || [entry.type, entry.title, entry.summary, entry.description, ...(searchKeys?.(entry) ?? [])]
				.some((value) => value?.toLowerCase().includes(needle))),
		);
		if (cursor !== undefined && offset >= matching.length) throw new Error('Invalid or stale service catalog cursor');
		const end = offset + Math.min(limit, matching.length - offset);
		const items = structuredClone(matching.slice(offset, end));
		return end < matching.length ? { items, nextCursor: `${prefix}${end}` } : { items };
	}

	const catalog: IServiceCatalog = {
		async getService(input, { signal } = {}) {
			signal?.throwIfAborted();
			const item = input.id === undefined ? serviceKeys.get(input.key) : services.get(input.id);
			return item && { ...item };
		},
		async listService(input = {}, { signal } = {}) {
			signal?.throwIfAborted();
			return list(serviceOrder ??= [...services.values()], 'service', input, (item) => [item.id, item.key]);
		},
		async listServiceSchema(input = {}, { signal } = {}) {
			signal?.throwIfAborted();
			return list(schemaOrder ??= [...schemas.values()], 'schema', input);
		},
	};
	return { catalog, registerService, unregisterService, registerServiceSchema, unregisterServiceSchema };
}
