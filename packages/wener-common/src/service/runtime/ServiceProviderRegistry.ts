import type { CliServiceConfig } from '../config';
import type { ServiceProvider } from './types';

export class ServiceProviderRegistry {
	readonly #providers = new Map<string, ServiceProvider>();
	readonly #aliases = new Map<string, ServiceProvider>();
	constructor(providers: readonly ServiceProvider[] = []) {
		for (const provider of providers) this.register(provider);
	}
	register(provider: ServiceProvider): this {
		const names = [provider.name, ...(provider.aliases ?? [])];
		if (
			new Set(names).size !== names.length ||
			names.some((name) => this.#providers.has(name) || this.#aliases.has(name))
		)
			throw new Error('Duplicate service provider');
		this.#providers.set(provider.name, provider);
		for (const alias of provider.aliases ?? []) this.#aliases.set(alias, provider);
		return this;
	}
	get(name: string): ServiceProvider {
		const provider = this.find(name);
		if (!provider) throw new Error('Unknown service provider');
		return provider;
	}
	find(name: string): ServiceProvider | undefined {
		return this.#providers.get(name) ?? this.#aliases.get(name);
	}
	resolveName(name: string): string | undefined {
		return this.find(name)?.name;
	}
	selectionKey(type: string): string {
		const provider = this.find(type);
		return JSON.stringify([provider?.name ?? type, provider?.selectAlias?.(type)?.key ?? null]);
	}

	getOptionsSchema(type: string) {
		const provider = this.find(type);
		return provider?.selectAlias?.(type)?.optionsSchema ?? provider?.optionsSchema;
	}
	matchesServiceType(config: Readonly<CliServiceConfig>, type: string): boolean {
		const target = this.find(type);
		if (!target) return config.provider === type;
		return this.find(config.provider) === target && (target.selectAlias?.(type)?.matches(config) ?? true);
	}
	list(): string[] {
		return [...this.#providers.keys()];
	}
	listProviders(): ServiceProvider[] {
		return [...this.#providers.values()];
	}
}
