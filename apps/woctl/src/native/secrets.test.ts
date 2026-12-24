import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SecretOperationCompletedError } from '@wener/common/secret';
import { bindMacosKeychain } from './macos-keychain';
import { createNativeSecretService } from './secrets';

const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
const key = { service: 'fixture.service', name: 'profile' };

beforeEach(() => Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' }));
afterEach(() => Object.defineProperty(process, 'platform', platform));

it('loads once on first use, and does not load without macOS', async () => {
	const mock = { get: vi.fn().mockReturnValue(null), create: vi.fn(), set: vi.fn(), delete: vi.fn().mockReturnValue(true) };
	const load = vi.fn(async () => mock);
	const store = createNativeSecretService(load)!;
	expect(load).not.toHaveBeenCalled();
	const value = '\uFEFF"\n\u0000:\\ \u{1F512}';
	await expect(store.get(key)).resolves.toBeNull();
	await store.create(key, value);
	await store.set(key, value);
	await expect(store.delete(key)).resolves.toBe(true);
	expect(load).toHaveBeenCalledOnce();
	expect(mock.create).toHaveBeenCalledExactlyOnceWith(key, value);
	expect(mock.set).toHaveBeenCalledExactlyOnceWith(key, value);
	Object.defineProperty(process, 'platform', { ...platform, value: 'linux' });
	expect(createNativeSecretService(load)).toBeUndefined();
});

it('rejects invalid and pre-aborted requests before loading native code', async () => {
	const load = vi.fn();
	const store = createNativeSecretService(load)!;
	for (const name of ['', 'nul\0byte', '\uD800', '\u{1F512}'.repeat(65)]) {
		await expect(store.get({ ...key, name })).rejects.toThrow('Invalid macOS Keychain key');
	}
	for (const value of ['\uD800', '\u{1F512}'.repeat(4097)]) {
		await expect(store.create(key, value)).rejects.toThrow('Invalid macOS Keychain value');
		await expect(store.set(key, value)).rejects.toThrow('Invalid macOS Keychain value');
	}
	await expect(store.set(key, '')).rejects.toThrow('Invalid macOS Keychain value');
	const signal = AbortSignal.abort(new Error('Cancelled'));
	await expect(store.delete(key, { signal })).rejects.toBe(signal.reason);
	expect(load).not.toHaveBeenCalled();
});

it('does not dispatch after an abort while loading and does not expose loader errors', async () => {
	const get = vi.fn();
	const pending = Promise.withResolvers<{ get: typeof get; create: () => void; set: () => void; delete: () => boolean }>();
	const load = vi.fn(() => pending.promise);
	const store = createNativeSecretService(load)!;
	const controller = new AbortController();
	const result = expect(store.get(key, { signal: controller.signal })).rejects.toThrow('Cancelled');
	controller.abort(new Error('Cancelled'));
	pending.resolve({ get, create: () => undefined, set: () => undefined, delete: () => false });
	await result;
	expect(get).not.toHaveBeenCalled();

	const broken = createNativeSecretService(async () => { throw new Error('fixture-private-loader-detail'); })!;
	await expect(broken.get(key)).rejects.toThrow(/^The in-process macOS Keychain backend is unavailable;/u);
});

/** A fake C boundary: use the real query builder without loading Security.framework or opening a keychain. */
function fakeKeychain() {
	let sequence = 1000n;
	const pointers = new Map<bigint, unknown>();
	const symbols = new Map<string, bigint>();
	const alloc = (value: unknown) => { const ref = sequence++; pointers.set(ref, value); return ref; };
	const symbol = (name: string) => {
		if (!symbols.has(name)) symbols.set(name, sequence++);
		return symbols.get(name)!;
	};
	let allowed = 1;
	let status = 0;
	let updateStatus = 0;
	let stored: Buffer = Buffer.from('🔒 fixture', 'utf8');
	const calls = {
		CFStringCreateWithCString: (_: unknown, text: string) => alloc(text),
		CFDataCreate: (_: unknown, value: Buffer) => alloc(Buffer.from(value)),
		CFDataGetLength: (ref: bigint) => (pointers.get(ref) as Buffer).byteLength,
		CFDataGetBytePtr: (ref: bigint) => ref,
		CFGetTypeID: () => 2,
		CFDataGetTypeID: () => 2,
		CFArrayCreate: (_: unknown, values: bigint[]) => alloc(values.map((ref) => pointers.get(ref))),
		CFDictionaryCreate: (_: unknown, keys: bigint[], values: bigint[]) => alloc(new Map(keys.map((key, i) => [key, pointers.get(values[i]) ?? values[i]]))),
		CFRelease: vi.fn((ref: bigint) => pointers.delete(ref)),
		SecKeychainCopyDefault: (output: bigint[]) => { output[0] = alloc('default keychain'); return 0; },
		SecKeychainGetUserInteractionAllowed: (output: number[]) => { output[0] = allowed; return 0; },
		SecKeychainSetUserInteractionAllowed: vi.fn((value: number) => { allowed = value; return 0; }),
		SecItemAdd: vi.fn((ref: bigint, out: unknown) => {
			expect(allowed).toBe(0);
			expect(out).toBeNull();
			expect(pointers.get(ref)).toEqual(new Map<bigint, unknown>([
				[symbol('kSecClass'), symbol('kSecClassGenericPassword')],
				[symbol('kSecUseKeychain'), 'default keychain'],
				[symbol('kSecAttrService'), key.service],
				[symbol('kSecAttrAccount'), key.name],
				[symbol('kSecValueData'), Buffer.from('fixture')],
			]));
			return status;
		}),
		SecItemUpdate: vi.fn((ref: bigint, data: bigint) => {
			expect(allowed).toBe(0);
			expect(pointers.get(ref)).toEqual(new Map<bigint, unknown>([
				[symbol('kSecClass'), symbol('kSecClassGenericPassword')],
				[symbol('kSecAttrService'), key.service],
				[symbol('kSecAttrAccount'), key.name],
				[symbol('kSecMatchSearchList'), ['default keychain']],
			]));
			expect(pointers.get(data)).toEqual(new Map([[symbol('kSecValueData'), Buffer.from('fixture')]]));
			return updateStatus;
		}),
		SecItemCopyMatching: vi.fn((ref: bigint, out: bigint[]) => {
			expect(allowed).toBe(0);
			expect((pointers.get(ref) as Map<bigint, unknown>).get(symbol('kSecMatchSearchList'))).toEqual(['default keychain']);
			out[0] = status ? -1n : alloc(stored);
			return status;
		}),
		SecItemDelete: vi.fn((ref: bigint) => {
			expect((pointers.get(ref) as Map<bigint, unknown>).get(symbol('kSecMatchSearchList'))).toEqual(['default keychain']);
			return status;
		}),
	};
	const koffi = {
		load: () => ({ symbol, func: (declaration: string) => calls[declaration.split('(')[0].split(/[\s*]+/u).at(-1)! as keyof typeof calls] }),
		decode: (ref: bigint) => ref,
		view: (ref: bigint) => pointers.get(ref),
	};
	return { store: bindMacosKeychain(koffi as unknown as Parameters<typeof bindMacosKeychain>[0]), pointers, calls,
		status: (next: number) => { status = next; }, updateStatus: (next: number) => { updateStatus = next; },
		data: (next: Buffer) => { stored = next; }, allowed: () => allowed };
}

it('only updates after a duplicate add, changes only the value, and does not retry or delete on failure', () => {
	const f = fakeKeychain();
	f.store.set(key, 'fixture');
	expect(f.calls.SecItemUpdate).not.toHaveBeenCalled();
	f.status(-25308);
	expect(() => f.store.set(key, 'fixture')).toThrow('access denied');
	expect(f.calls.SecItemUpdate).not.toHaveBeenCalled();
	f.status(-25299);
	f.store.set(key, 'fixture');
	f.updateStatus(-25300);
	expect(() => f.store.set(key, 'fixture')).toThrow('operation failed');
	expect(f.calls.SecItemAdd).toHaveBeenCalledTimes(4);
	expect(f.calls.SecItemUpdate).toHaveBeenCalledTimes(2);
	expect(f.calls.SecItemCopyMatching).not.toHaveBeenCalled();
	expect(f.calls.SecItemDelete).not.toHaveBeenCalled();
	expect(f.allowed()).toBe(1);
	expect(f.pointers.size).toBe(0);
});

it('adds without overwriting, uses the same default keychain for lookup and deletion, and releases native references', () => {
	const f = fakeKeychain();
	f.store.create(key, 'fixture');
	expect(f.store.get(key)).toBe('🔒 fixture');
	expect(f.store.delete(key)).toBe(true);
	f.status(-25299);
	expect(() => f.store.create(key, 'fixture')).toThrow('item already exists');
	f.status(-25300);
	expect(f.store.get(key)).toBeNull();
	expect(f.store.delete(key)).toBe(false);
	f.status(-25308);
	expect(() => f.store.get(key)).toThrow('access denied');
	f.status(0);
	f.calls.CFRelease.mockImplementationOnce(() => { throw new Error('fixture cleanup failure'); });
	expect(() => f.store.set(key, 'fixture')).toThrow(SecretOperationCompletedError);
	expect(f.allowed()).toBe(1);
	for (const value of [Buffer.alloc(16 * 1024 + 1), Buffer.from([0xff, 0xc0])]) {
		f.status(0);
		f.data(value);
		expect(() => f.store.get(key)).toThrow('Invalid data');
	}
	// The deliberately failed CFRelease stays allocated, while every other reference is still cleaned up.
	expect(f.pointers.size).toBe(1);
	expect(f.allowed()).toBe(1);
	expect(f.calls.SecKeychainSetUserInteractionAllowed.mock.calls.flat()).toEqual(Array.from({ length: 10 }, () => [0, 1]).flat());
	expect(f.calls.CFRelease).not.toHaveBeenCalledWith(-1n);
});

it('preserves the original Keychain error even when restoring interaction fails', () => {
	const f = fakeKeychain();
	f.status(-25308);
	const setInteraction = f.calls.SecKeychainSetUserInteractionAllowed;
	const setMode = setInteraction.getMockImplementation()!;
	setInteraction.mockImplementation((mode) => mode === 0 ? setMode(mode) : -50);
	expect(() => f.store.get(key)).toThrow('macOS Keychain access denied');
	expect(setInteraction.mock.calls).toEqual([[0], [1]]);
	expect(f.pointers.size).toBe(0);
});
