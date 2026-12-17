export type CatalogRequestOptions = { signal?: AbortSignal };

/** An open, registered type identifier. */
export type ServiceType = string;

export type ServiceInfo = {
	/** An opaque instance identifier, unique within this catalog. */
	id: string;
	/** Optional stable short name for configuration and CLI references. */
	key?: string;
	type: ServiceType;
	title?: string;
	summary?: string;
	description?: string;
	/** Describes the operating mode, not the caller's permissions. */
	readonly: boolean;
};

export type GetServiceRequest = { id: string; key?: never } | { key: string; id?: never };

export type ListServiceRequest = {
	/** An exact type identifier. Aliases, if any, are resolved by the caller. */
	type?: ServiceType;
	query?: string;
	/** Opaque and scoped to this list and its filters. */
	cursor?: string;
	limit?: number;
};

export type CatalogPage<T> = { items: readonly T[]; nextCursor?: string };
export type ListServiceResult = CatalogPage<ServiceInfo>;

export type ServiceConfigSchema = boolean | Readonly<Record<string, unknown>>;

/** A registered type, independent of its instances. */
export type ServiceSchema = {
	type: ServiceType;
	title?: string;
	summary?: string;
	description?: string;
	/** Deliberately public JSON Schema, including all defaults, examples and reference targets. */
	publicConfigSchema?: ServiceConfigSchema;
};

export type ListServiceSchemaRequest = ListServiceRequest;
export type ListServiceSchemaResult = CatalogPage<ServiceSchema>;

/** Read-only service discovery. Does not contain endpoints, resolve credentials, or authorize calls. */
export interface IServiceCatalog {
	/** An unknown or undiscoverable instance returns undefined. */
	getService(input: GetServiceRequest, options?: CatalogRequestOptions): Promise<ServiceInfo | undefined>;
	listService(input?: ListServiceRequest, options?: CatalogRequestOptions): Promise<ListServiceResult>;
	/** A registered type may be visible even when it has no visible instances. */
	listServiceSchema(input?: ListServiceSchemaRequest, options?: CatalogRequestOptions): Promise<ListServiceSchemaResult>;
}
