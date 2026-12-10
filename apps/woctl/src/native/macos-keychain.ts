import type { SecretKey } from '@wener/common/secret';

type Koffi = typeof import('koffi').default;
type Ref = bigint | null;

export interface MacosKeychain {
	get(key: SecretKey): string | null;
	create(key: SecretKey, value: string): void;
	delete(key: SecretKey): boolean;
}

const notFound = -25300;
const duplicate = -25299;
export const maxSecretBytes = 16 * 1024;

function check(status: number): void {
	if (status === 0) return;
	if (status === duplicate) throw new Error('macOS Keychain item already exists');
	if ([-128, -25243, -25293, -25308].includes(status))
		throw new Error('macOS Keychain access denied. Check that the default keychain is unlocked and the item allows this Node executable.');
	if ([-25291, -25294, -25307].includes(status)) throw new Error('The default macOS Keychain is unavailable');
	throw new Error('macOS Keychain operation failed');
}

const invalidData = () => new Error('Invalid data in macOS Keychain');

/** Bind the same file-based default keychain and service/account used by the previous helper. */
export function bindMacosKeychain(koffi: Koffi): MacosKeychain {
	const cf = koffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation');
	const sec = koffi.load('/System/Library/Frameworks/Security.framework/Security');
	const symbol = (name: string): bigint => koffi.decode((name.startsWith('kCF') ? cf : sec).symbol(name), 'void *');
	const keys = Object.fromEntries([
		'kSecClass', 'kSecClassGenericPassword', 'kSecAttrService', 'kSecAttrAccount', 'kSecUseKeychain',
		'kSecValueData', 'kSecMatchSearchList', 'kSecReturnData', 'kSecMatchLimit', 'kSecMatchLimitOne', 'kCFBooleanTrue',
	].map((name) => [name, symbol(name)]));
	const arrayCallbacks = cf.symbol('kCFTypeArrayCallBacks');
	const keyCallbacks = cf.symbol('kCFTypeDictionaryKeyCallBacks');
	const valueCallbacks = cf.symbol('kCFTypeDictionaryValueCallBacks');
	const string = cf.func('void *CFStringCreateWithCString(void *alloc, const char *text, uint32_t encoding)');
	const data = cf.func('void *CFDataCreate(void *alloc, const uint8_t *bytes, long size)');
	const size = cf.func('long CFDataGetLength(void *data)');
	const bytes = cf.func('void *CFDataGetBytePtr(void *data)');
	const typeOf = cf.func('unsigned long CFGetTypeID(void *value)');
	const dataType = cf.func('unsigned long CFDataGetTypeID(void)')();
	const array = cf.func('void *CFArrayCreate(void *alloc, void **values, long count, void *callbacks)');
	const dict = cf.func('void *CFDictionaryCreate(void *alloc, void **keys, void **values, long count, void *keyCallbacks, void *valueCallbacks)');
	const release = cf.func('void CFRelease(void *value)');
	const defaultKeychain = sec.func('int32_t SecKeychainCopyDefault(_Out_ void **keychain)');
	const getInteraction = sec.func('int32_t SecKeychainGetUserInteractionAllowed(_Out_ uint8_t *allowed)');
	const setInteraction = sec.func('int32_t SecKeychainSetUserInteractionAllowed(uint8_t allowed)');
	const query = sec.func('int32_t SecItemCopyMatching(void *query, _Out_ void **result)');
	const add = sec.func('int32_t SecItemAdd(void *attributes, void **result)');
	const remove = sec.func('int32_t SecItemDelete(void *query)');
	const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

	function run(op: 'get', key: SecretKey): string | null;
	function run(op: 'create', key: SecretKey, value: string): void;
	function run(op: 'delete', key: SecretKey): boolean;
	function run(op: 'get' | 'create' | 'delete', key: SecretKey, value?: string): string | null | boolean | void {
		const refs: bigint[] = [];
		const own = (ref: Ref): bigint => {
			if (!ref) throw new Error('The default macOS Keychain is unavailable');
			refs.push(ref);
			return ref;
		};
		const allowed = [0];
		check(getInteraction(allowed));
		// Legacy file keychains can otherwise prompt even with per-query authentication flags. Only change
		// the setting around synchronous calls, restoring the caller's previous mode before yielding to JS.
		if (allowed[0]) check(setInteraction(0));
		const operation = () => {
			const keychain: Ref[] = [null];
			check(defaultKeychain(keychain));
			const handle = own(keychain[0]);
			const fields = new Map<bigint, bigint>([
				[keys.kSecClass, keys.kSecClassGenericPassword],
				[keys.kSecAttrService, own(string(null, key.service, 0x08000100))], // kCFStringEncodingUTF8
				[keys.kSecAttrAccount, own(string(null, key.name, 0x08000100))],
			]);
			if (op === 'create') {
				const secret = Buffer.from(value!, 'utf8');
				try {
					fields.set(keys.kSecUseKeychain, handle);
					fields.set(keys.kSecValueData, own(data(null, secret, secret.byteLength)));
				} finally {
					secret.fill(0);
				}
			} else {
				fields.set(keys.kSecMatchSearchList, own(array(null, [handle], 1, arrayCallbacks)));
				if (op === 'get') {
					fields.set(keys.kSecReturnData, keys.kCFBooleanTrue);
					fields.set(keys.kSecMatchLimit, keys.kSecMatchLimitOne);
				}
			}
			const input = own(dict(null, [...fields.keys()], [...fields.values()], fields.size, keyCallbacks, valueCallbacks));
			if (op === 'create') return check(add(input, null)); // SecItemAdd is atomic and never replaces an item.
			if (op === 'delete') {
				const status = remove(input);
				if (status === notFound) return false;
				check(status);
				return true;
			}
			const result: Ref[] = [null];
			const status = query(input, result);
			if (status === notFound) return null;
			check(status);
			if (!result[0] || typeOf(own(result[0])) !== dataType) throw invalidData();
			const length = Number(size(result[0]));
			if (!Number.isSafeInteger(length) || length < 0 || length > maxSecretBytes) throw invalidData();
			if (!length) return '';
			const pointer: Ref = bytes(result[0]);
			if (!pointer) throw invalidData();
			try {
				return decoder.decode(koffi.view(pointer, length));
			} catch {
				throw invalidData();
			}
		};
		let result: ReturnType<typeof operation>;
		let cleanupFailed = false;
		try {
			result = operation();
		} finally {
			for (const ref of refs.reverse()) {
				try { release(ref); }
				catch { cleanupFailed = true; }
			}
			try {
				if (allowed[0] && setInteraction(allowed[0]) !== 0) cleanupFailed = true;
			} catch { cleanupFailed = true; }
		}
		if (cleanupFailed) throw new Error('Unable to finish the macOS Keychain operation');
		return result;
	}
	return { get: (key) => run('get', key), create: (key, value) => run('create', key, value), delete: (key) => run('delete', key) };
}
