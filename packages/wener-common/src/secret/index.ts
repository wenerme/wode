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

/** A host-local credential store. Do not expose it through the service registry or RPC. */
export interface ISecretService {
	/** Return null only when the item is absent. */
	get(key: SecretKey, options?: SecretOperationOptions): Promise<string | null>;
	/** Insert without replacing an existing item, including on concurrent calls. */
	create(key: SecretKey, value: string, options?: SecretOperationOptions): Promise<void>;
	/** Return false only when the item is absent. */
	delete(key: SecretKey, options?: SecretOperationOptions): Promise<boolean>;
}
