import type { ServiceProviderDefinition } from '../registry';
import { parseVaultServiceOptions, VaultSecretFields, VaultServiceOptionsSchema } from './config';
import { createVaultService } from './createVaultService';
import { type IVaultService, VaultServiceCapability, type VaultServiceHostPort } from './IVaultService';
import { VaultMetadataContract, VaultOperations } from './operations';

export const VaultServiceProvider: ServiceProviderDefinition<IVaultService> = {
	name: 'vault',
	aliases: ['openbao'],
	title: 'Vault / OpenBao',
	description: 'Check cluster health, token identity and KV metadata.',
	provides: [VaultServiceCapability],
	configResolution: 'provider',
	secretFields: VaultSecretFields,
	localRuntimeOnly: true,
	optionsSchema: VaultServiceOptionsSchema,
	checkConfig: parseVaultServiceOptions,
	operations: VaultOperations,
	contract: VaultMetadataContract,
	async create({ name, config, hostPorts, fetch }) {
		if (typeof hostPorts?.authorize !== 'function') throw new Error('Vault authorization unavailable');
		const host = hostPorts as VaultServiceHostPort;
		return { vault: await createVaultService({ name, config, host, fetch }) };
	},
};
