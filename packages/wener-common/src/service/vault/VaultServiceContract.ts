import { type ContractRouterClient, type InferContractRouterInputs, type InferContractRouterOutputs, oc } from '@orpc/contract';
import type { VaultJsonObject } from '@wener/client/vault';
import { z } from 'zod';
import { CliConfigNameSchema } from '../config';
import type { ServiceToolMeta } from '../runtime/contract';
import type { ServiceWriteRisk } from '../runtime/types';

export const VaultPathSchema = z.string().min(1).max(4096).refine((value) =>
	!/[\\%\p{Cc}\p{Cs}]/u.test(value) && value.split('/').every((part) => part && part !== '.' && part !== '..'),
);
const mount = CliConfigNameSchema;
const key = { mount, path: VaultPathSchema };
const directory = z.string().refine((value) => VaultPathSchema.safeParse(value.replace(/\/$/u, '')).success);
const positive = z.int().positive();
const versions = z.array(positive).min(1).max(100).refine((values) => new Set(values).size === values.length);
const history = z.strictObject({ ...key, versions });
const version = z.strictObject({
	number: positive, createdAt: z.string().optional(), deletedAt: z.string().optional(), destroyed: z.boolean().optional(),
});
// Keep the original object (including own __proto__ keys). The client bounds and validates the entire JSON tree before encoding.
const data = z.custom<VaultJsonObject>((value) => value !== null && typeof value === 'object' && !Array.isArray(value)
	&& [null, Object.prototype].includes(Object.getPrototypeOf(value))).meta({ type: 'object' });
const receipt = z.strictObject({ requestId: z.string().optional(), version: positive.optional() });
const databaseCredentials = z.strictObject({ username: z.string().min(1), password: z.string().min(1) });
const databaseLease = z.strictObject({ id: z.string().min(1).max(4608), ttlSeconds: positive, renewable: z.boolean() });
export const VaultDatabaseRoleInputSchema = z.strictObject({ mount, role: CliConfigNameSchema });
export const VaultDatabaseRevokeInputSchema = VaultDatabaseRoleInputSchema.extend({ leaseId: databaseLease.shape.id });

export const VaultStatusInputSchema = z.strictObject({}).default({});
export const VaultStatusOutputSchema = z.strictObject({
	httpStatus: z.int(), initialized: z.boolean(), sealed: z.boolean(), standby: z.boolean(),
	performanceStandby: z.boolean().optional(), version: z.string().optional(),
});
export const VaultWhoamiInputSchema = z.strictObject({}).default({});
export const VaultWhoamiOutputSchema = z.strictObject({ policies: z.array(z.string()), ttlSeconds: z.int().nonnegative(), renewable: z.boolean() });

const vault = oc.$meta<ServiceToolMeta>({});
function read(description: string) {
	return { description, readOnlyHint: true, destructiveHint: false };
}
function writeMeta(description: string, writeRisk: ServiceWriteRisk) {
	return { description, readOnlyHint: false, destructiveHint: true, writeRisk };
}
function write<I extends z.ZodType>(input: I, description: string, writeRisk: ServiceWriteRisk) {
	return vault.input(input).output(receipt).meta(writeMeta(description, writeRisk));
}

export const VaultServiceContract = {
	status: vault.input(VaultStatusInputSchema).output(VaultStatusOutputSchema).meta(read('Check cluster health without a token.')),
	whoami: vault.input(VaultWhoamiInputSchema).output(VaultWhoamiOutputSchema).meta(read('Show token policies, TTL and renewability.')),
	kvList: vault.input(z.strictObject({ mount, path: directory.optional() }))
		.output(z.strictObject({ keys: z.array(z.string()) })).meta(read('List one level of keys in a configured KV mount.')),
	kvMetadata: vault.input(z.strictObject(key)).output(z.strictObject({
		currentVersion: z.int().nonnegative(), oldestVersion: z.int().nonnegative(), versions: z.record(z.string(), version),
	})).meta(read('Inspect KV v2 versions without reading values.')),
	kvRead: vault.input(z.strictObject({ ...key, version: positive.optional() }))
		.output(z.strictObject({ data, version: version.optional() })).meta(read('Read a secret value.')),
	kvCreate: write(z.strictObject({ ...key, data }), 'Create a new KV v2 secret with CAS zero.', 'write'),
	kvPut: write(z.strictObject({ ...key, data, cas: positive.optional() }), 'Replace the entire secret.', 'high-risk-write'),
	kvPatch: write(z.strictObject({ ...key, patch: data, cas: positive }), 'Merge patch a KV v2 secret.', 'write'),
	kvDeleteLatest: write(z.strictObject(key), 'Soft-delete the latest KV v2 version.', 'write'),
	kvDeleteVersions: write(history, 'Soft-delete selected KV v2 versions.', 'write'),
	kvUndeleteVersions: write(history, 'Restore selected KV v2 versions.', 'write'),
	kvDestroyVersions: write(history, 'Permanently destroy selected KV v2 versions.', 'high-risk-write'),
	kvPurgeMetadata: write(z.strictObject(key), 'Permanently purge all KV v2 versions and metadata.', 'high-risk-write'),
	kvDeleteV1: write(z.strictObject(key), 'Permanently delete a KV v1 key.', 'high-risk-write'),
	databaseStaticCredentials: vault.input(VaultDatabaseRoleInputSchema)
		.output(z.strictObject({ credentials: databaseCredentials, ttlSeconds: z.int().nonnegative().optional() }))
		.meta(read('Read the current credentials of a configured static database role.')),
	databaseIssue: vault.input(VaultDatabaseRoleInputSchema).output(z.strictObject({ credentials: databaseCredentials, lease: databaseLease }))
		.meta(writeMeta('Create a leased account for a configured dynamic database role.', 'write')),
	databaseRevoke: write(VaultDatabaseRevokeInputSchema, 'Synchronously revoke one lease for a configured dynamic database role.', 'high-risk-write'),
};

export type VaultDatabaseOperation = 'databaseStaticCredentials' | 'databaseIssue' | 'databaseRevoke';
export type VaultOperation = keyof typeof VaultServiceContract;
export type VaultServiceInputs = InferContractRouterInputs<typeof VaultServiceContract>;
export type VaultServiceOutputs = InferContractRouterOutputs<typeof VaultServiceContract>;
export type VaultServiceClientContext = { timeoutMs?: number };
export type IVaultServiceContract = ContractRouterClient<typeof VaultServiceContract, VaultServiceClientContext>;
export type VaultServiceCallOptions = NonNullable<Parameters<IVaultServiceContract['kvRead']>[1]>;

export function getVaultWriteRisk(operation: VaultOperation): ServiceWriteRisk | undefined {
	if (!Object.hasOwn(VaultServiceContract, operation)) throw new Error('Unknown Vault operation');
	return VaultServiceContract[operation]['~orpc'].meta.writeRisk;
}
