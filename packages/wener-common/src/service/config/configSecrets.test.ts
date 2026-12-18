import { expect, it, vi } from 'vitest';
import { createServiceRuntime } from '../runtime/createServiceRuntime';
import { ServiceProviderRegistry } from '../runtime/ServiceProviderRegistry';
import { assertServiceSecretReferences, ConfigSecretNamePattern, hasServiceSecretReference, resolveConfigCredential } from './configSecrets';

const ref = '${secrets.FIXTURE}';

it('allows exact references only in provider-approved fields without querying a host', () => {
	const service = { provider: 'fixture', readOnly: true, options: { token: ref } };
	const fields = [['options', 'token']];
	expect(hasServiceSecretReference(service)).toBe(true);
	expect(assertServiceSecretReferences(service, fields)).toBe(true);
	expect(() => assertServiceSecretReferences(service)).toThrow();
	for (const token of [`Bearer ${ref}`, `${ref}\n`, '${secrets.}', '${secrets.invalid-name}', `${ref}/${ref}`]) {
		expect(() => assertServiceSecretReferences({ ...service, options: { token } }, fields)).toThrow();
	}
	expect(() => assertServiceSecretReferences({ ...service, options: { url: `https://x.test/?token=${ref}` } }, fields)).toThrow();
	expect(() => assertServiceSecretReferences({ ...service, baseUrl: 'https://${env.HOST}/' }, fields)).toThrow(/literal HTTPS/u);
	expect(ConfigSecretNamePattern.test('FIXTURE\n')).toBe(false);
	expect(assertServiceSecretReferences({ ...service, options: { token: '${env.FIXTURE}' } }, fields)).toBe(false);
});

it('resolves literal, environment and local values once without fallback or leaked errors', async () => {
	const getSecret = vi.fn<(key: string) => Promise<string | null>>().mockResolvedValue('${env.NEVER}');
	const getEnv = vi.fn((key: string) => key === 'VALUE' ? ref : undefined);
	await expect(resolveConfigCredential('literal', { getEnv, getSecret })).resolves.toBe('literal');
	await expect(resolveConfigCredential('${env.VALUE}', { getEnv, getSecret })).resolves.toBe(ref);
	expect(getSecret).not.toHaveBeenCalled();
	await expect(resolveConfigCredential(ref, { getEnv, getSecret })).resolves.toBe('${env.NEVER}');
	expect(getEnv.mock.calls).toEqual([['VALUE']]);
	getSecret.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('private-fixture-message'));
	await expect(resolveConfigCredential(ref, { getEnv, getSecret })).rejects.toThrow(/missing/u);
	await expect(resolveConfigCredential(ref, { getEnv, getSecret })).rejects.toThrow('Unable to read the configured local secret');
	await expect(resolveConfigCredential(ref, { getEnv })).rejects.toThrow(/unavailable/u);
	expect(getEnv).toHaveBeenCalledTimes(1);
});

it('rejects cancelled calls before lookup or before a late result can be used', async () => {
	const getSecret = vi.fn<() => Promise<string>>();
	await expect(resolveConfigCredential(ref, { getSecret, signal: AbortSignal.abort() })).rejects.toThrow();
	expect(getSecret).not.toHaveBeenCalled();
	const controller = new AbortController();
	let finish!: (secret: string) => void;
	getSecret.mockImplementation(() => new Promise<string>((resolve) => { finish = resolve; }));
	const pending = resolveConfigCredential(ref, { getSecret, signal: controller.signal });
	await Promise.resolve();
	controller.abort();
	await expect(pending).rejects.toThrow();
	finish('late');
});

it('rejects unregistered secret fields before creating a legacy runtime adapter', async () => {
	const service = { provider: 'fixture', readOnly: true, options: { token: ref } };
	const create = vi.fn();
	const getEnv = vi.fn();
	const runtime = createServiceRuntime({
		context: { services: { test: service } }, providers: new ServiceProviderRegistry([{ name: 'fixture', create }]), getEnv,
	});
	try {
		await expect(runtime.getSchema({ params: { service: 'test' } })).rejects.toThrow(/supported credential field/u);
		expect(create).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
	} finally {
		await runtime.close();
	}
});
