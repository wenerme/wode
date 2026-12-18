import { VAULT_DATABASE_ROLE_PATTERN, encodeVaultKvMount, validateVaultOrigin } from '@wener/client/vault';
import { z } from 'zod';
import { assertServiceSecretReferences, CliConfigError, CliConfigNameSchema, type CliServiceConfig, hasConfigEnvTemplate, previewConfigUrl } from '../config';
import { VaultPathSchema } from './VaultServiceContract';

export const VaultSecretFields = [['options', 'auth', 'token']] as const;

const staticPath = VaultPathSchema.refine((value) => !hasConfigEnvTemplate(value));
const mountPath = staticPath.refine((path) => {
	try { return Boolean(encodeVaultKvMount(path)); }
	catch { return false; }
});
const kvMount = z.strictObject({ path: mountPath, engine: z.literal('kv'), version: z.union([z.literal(1), z.literal(2)]) });
const databaseMount = z.strictObject({
	path: mountPath,
	engine: z.literal('database'),
	roles: z.record(CliConfigNameSchema, z.strictObject({ name: z.string().regex(VAULT_DATABASE_ROLE_PATTERN), kind: z.enum(['static', 'dynamic']) })),
});
const mounts = z.record(CliConfigNameSchema, z.discriminatedUnion('engine', [kvMount, databaseMount])).refine((entries) => {
	const kinds = new Map<string, 'kv1' | 'kv2' | 'database'>();
	for (const mount of Object.values(entries)) {
		const { path } = mount;
		const kind = mount.engine === 'kv' ? (`kv${mount.version}` as const) : 'database';
		if (kinds.has(path) && kinds.get(path) !== kind) return false;
		kinds.set(path, kind);
	}
	// KV versions use different routes and confirmation policies, as do other engines.
	for (const [path, kind] of kinds) {
		let index = path.lastIndexOf('/');
		while (index > 0) {
			const ancestor = kinds.get(path.slice(0, index));
			if (ancestor !== undefined && ancestor !== kind) return false;
			index = path.lastIndexOf('/', index - 1);
		}
	}
	return true;
});
export const VaultServiceOptionsSchema = z.strictObject({
	auth: z.strictObject({ method: z.literal('token'), token: z.string().min(1).regex(/^[!-~]+$/u) }).optional(),
	namespace: staticPath.regex(/^[!-~]+$/u).optional(),
	mounts: mounts.default({}),
});

export function parseVaultServiceOptions(config: Readonly<CliServiceConfig>) {
	try {
		assertServiceSecretReferences(config, VaultSecretFields);
		if (!config.baseUrl || config.headers !== undefined) throw new Error();
		const preview = previewConfigUrl(config.baseUrl);
		// The host still has to explicitly enable HTTP for this specific connection.
		if (preview !== undefined) validateVaultOrigin(preview, { allowHttpLoopback: true });
		return VaultServiceOptionsSchema.parse(config.options === undefined ? {} : config.options);
	} catch {
		throw new CliConfigError('Invalid Vault service configuration');
	}
}
