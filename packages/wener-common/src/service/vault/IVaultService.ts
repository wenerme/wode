import type { MaybePromise } from '@wener/utils';
import type { CliServiceConfig, ConfigCredentialScope } from '../config';
import { defineServiceCapability } from '../registry/ServiceCapability';
import type { ServiceHostPorts } from '../runtime/types';
import type { IVaultServiceContract } from './VaultServiceContract';

export interface IVaultService extends IVaultServiceContract {
	readonly type: 'vault';
	readonly readOnly: boolean;
}

export const VaultServiceCapability = defineServiceCapability<IVaultService>('vault');

export interface VaultConnectionScope extends ConfigCredentialScope {
	allowHttpLoopback?: boolean;
	authorizeOrigin(origin: string, namespace: string | undefined): boolean;
}

export interface VaultServiceHostPort extends ServiceHostPorts {
	authorize(request: { name: string; config: Readonly<CliServiceConfig> }): MaybePromise<VaultConnectionScope>;
}
