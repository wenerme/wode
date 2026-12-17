import { buildServiceCatalogView, type ServiceCatalogViewOptions } from '../runtime/serviceCatalogView';
import type { ResolvedServiceContext } from '../runtime/types';
import { createMemoryServiceCatalog } from './createMemoryServiceCatalog';
import type { IServiceCatalog, ServiceInfo } from './IServiceCatalog';

export interface ConfiguredServiceCatalogOptions extends Omit<ServiceCatalogViewOptions, 'defaults'> {
	types?: Pick<IServiceCatalog, 'listServiceSchema'>;
}

/** Project the effective config once; never read connection configuration through the catalog. */
export function createConfiguredServiceCatalog(
	context: ResolvedServiceContext & Pick<ServiceCatalogViewOptions, 'defaults'>,
	options: ConfiguredServiceCatalogOptions,
) {
	const configs = context.configuredServices ?? context.services;
	const view = buildServiceCatalogView(context, { ...options, defaults: context.defaults });
	const entries = new Map(view.map((entry) => [entry.name, entry]));
	const { catalog: memory } = createMemoryServiceCatalog({ services: view.map((entry): ServiceInfo => {
		const config = configs[entry.name];
		return {
			// config.id is an upstream routing parameter, not a catalog identifier.
			id: entry.name,
			key: entry.name,
			type: entry.canonicalProvider ?? entry.configuredProvider,
			title: config.title,
			summary: typeof config.summary === 'string' ? config.summary : undefined,
			description: typeof config.description === 'string' ? config.description : undefined,
			readonly: entry.readOnly,
		};
	}) });
	const catalog: IServiceCatalog = {
		...memory,
		listServiceSchema: (input, callOptions) => (options.types ?? memory).listServiceSchema(input, callOptions),
	};
	// Host diagnostics are a companion projection, not part of the portable discovery contract.
	return { catalog, getEntry: (id: string) => entries.get(id) };
}

export type ConfiguredServiceCatalog = ReturnType<typeof createConfiguredServiceCatalog>;
