import { assertServiceSecretReferences } from './configSecrets';
import { CliConfigError } from './configObject';
import type { CliServiceConfig } from './ServiceConfig';

export interface ServiceConfigAdmission {
	/** Inspect raw config without I/O. Await any promise and discard the result. Use non-sensitive CliConfigError messages. */
	checkConfig?(config: Readonly<CliServiceConfig>): unknown;
	/** Whole local secret references are permitted only at these exact paths. */
	secretFields?: readonly (readonly string[])[];
}

/** Guard both runtime entry points. A true result reserves resolution for the provider's authorized host. */
export async function assertServiceProviderConfig(config: Readonly<CliServiceConfig>, provider: ServiceConfigAdmission): Promise<boolean> {
	const localSecret = assertServiceSecretReferences(config, provider.secretFields);
	try {
		await provider.checkConfig?.(config);
	} catch (error) {
		// Preserve explicit, safe config errors and the registry's existing fallback for unexpected errors.
		if (error instanceof CliConfigError) throw error;
		// eslint-disable-next-line preserve-caught-error -- A provider's exception may contain credentials.
		throw new Error('Failed to create service');
	}
	return localSecret;
}
