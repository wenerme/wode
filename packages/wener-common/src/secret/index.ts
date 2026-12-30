export interface SecretKey {
	readonly service: string;
	readonly name: string;
}

export interface SecretOperationOptions {
	readonly signal?: AbortSignal;
}

/** A host finished a local mutation, but could not finish its post-operation cleanup. Do not retry as if nothing happened. */
export class SecretOperationCompletedError extends Error {
	readonly operationCompleted = true;

	constructor(message = 'Secret operation completed but host cleanup failed') {
		super(message);
		this.name = 'SecretOperationCompletedError';
	}
}

/** The requested operation is part of the interface but unavailable in the selected host backend. */
export class SecretOperationUnsupportedError extends Error {
	constructor(readonly operation: keyof ISecretService) {
		super(`Local secret ${operation} is not supported by the selected credential backend`);
		this.name = 'SecretOperationUnsupportedError';
	}
}

/** A host-local credential store. Do not expose it through the service registry or RPC. */
export interface ISecretService {
	/** Return null only when the item is absent. */
	get(key: SecretKey, options?: SecretOperationOptions): Promise<string | null>;
	/** Enumerate names in one exact service namespace without reading values. Reject if unsupported; [] means no matches. */
	list(service: string, options?: SecretOperationOptions): Promise<readonly string[]>;
	/** Insert without replacing an existing item, including on concurrent calls. */
	create(key: SecretKey, value: string, options?: SecretOperationOptions): Promise<void>;
	/** Return false only when the item is absent. */
	delete(key: SecretKey, options?: SecretOperationOptions): Promise<boolean>;
}
