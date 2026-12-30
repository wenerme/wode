import { SecretOperationCompletedError, type SecretKey } from '@wener/common/secret';

type Koffi = typeof import('koffi').default;
type Ref = bigint | null;

export interface MacosKeychain {
	get(key: SecretKey): string | null;
	list(service: string): string[];
	create(key: SecretKey, value: string): void;
	set(key: SecretKey, value: string): void;
	delete(key: SecretKey): boolean;
}

const notFound = -25300;
const duplicate = -25299;
const utf8 = 0x08000100; // kCFStringEncodingUTF8
export const maxSecretKeyBytes = 256;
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
		'kSecValueData', 'kSecMatchSearchList', 'kSecReturnData', 'kSecReturnAttributes', 'kSecMatchLimit',
		'kSecMatchLimitOne', 'kSecMatchLimitAll', 'kCFBooleanTrue',
	].map((name) => [name, symbol(name)]));
	const arrayCallbacks = cf.symbol('kCFTypeArrayCallBacks');
	const keyCallbacks = cf.symbol('kCFTypeDictionaryKeyCallBacks');
	const valueCallbacks = cf.symbol('kCFTypeDictionaryValueCallBacks');
	const string = cf.func('void *CFStringCreateWithCString(void *alloc, const char *text, uint32_t encoding)');
	const stringLength = cf.func('long CFStringGetLength(void *string)');
	const stringBytes = cf.func('uint8_t CFStringGetCString(void *string, uint8_t *buffer, long size, uint32_t encoding)');
	const data = cf.func('void *CFDataCreate(void *alloc, const uint8_t *bytes, long size)');
	const size = cf.func('long CFDataGetLength(void *data)');
	const bytes = cf.func('void *CFDataGetBytePtr(void *data)');
	const typeOf = cf.func('unsigned long CFGetTypeID(void *value)');
	const dataType = cf.func('unsigned long CFDataGetTypeID(void)')();
	const stringType = cf.func('unsigned long CFStringGetTypeID(void)')();
	const arrayType = cf.func('unsigned long CFArrayGetTypeID(void)')();
	const dictType = cf.func('unsigned long CFDictionaryGetTypeID(void)')();
	const array = cf.func('void *CFArrayCreate(void *alloc, void **values, long count, void *callbacks)');
	const count = cf.func('long CFArrayGetCount(void *array)');
	const at = cf.func('void *CFArrayGetValueAtIndex(void *array, long index)');
	const dict = cf.func('void *CFDictionaryCreate(void *alloc, void **keys, void **values, long count, void *keyCallbacks, void *valueCallbacks)');
	const attr = cf.func('void *CFDictionaryGetValue(void *dict, void *key)');
	const release = cf.func('void CFRelease(void *value)');
	const defaultKeychain = sec.func('int32_t SecKeychainCopyDefault(_Out_ void **keychain)');
	const getInteraction = sec.func('int32_t SecKeychainGetUserInteractionAllowed(_Out_ uint8_t *allowed)');
	const setInteraction = sec.func('int32_t SecKeychainSetUserInteractionAllowed(uint8_t allowed)');
	const query = sec.func('int32_t SecItemCopyMatching(void *query, _Out_ void **result)');
	const add = sec.func('int32_t SecItemAdd(void *attributes, void **result)');
	const update = sec.func('int32_t SecItemUpdate(void *query, void *attributes)');
	const remove = sec.func('int32_t SecItemDelete(void *query)');
	const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

	function accountNames(result: bigint): string[] {
		if (typeOf(result) !== arrayType) throw invalidData();
		const length = Number(count(result));
		if (!Number.isSafeInteger(length) || length < 0) throw invalidData();
		const names: string[] = [];
		const buffer = Buffer.alloc(maxSecretKeyBytes + 1);
		for (let i = 0; i < length; i++) {
			// Array entries and dictionary values are borrowed from the owned result.
			const entry: Ref = at(result, i);
			if (!entry || typeOf(entry) !== dictType) throw invalidData();
			const account: Ref = attr(entry, keys.kSecAttrAccount);
			if (!account || typeOf(account) !== stringType) continue;
			const units = Number(stringLength(account));
			if (units <= 0 || units > maxSecretKeyBytes || !stringBytes(account, buffer, buffer.length, utf8)) continue;
			const end = buffer.indexOf(0);
			if (end <= 0) continue;
			const name = decoder.decode(buffer.subarray(0, end));
			// A C string with an embedded NUL must not be mistaken for a valid prefix.
			if (name.length === units) names.push(name);
		}
		return names;
	}

	function run(op: 'get', key: SecretKey): string | null;
	function run(op: 'list', key: Pick<SecretKey, 'service'>): string[];
	function run(op: 'create' | 'set', key: SecretKey, value: string): void;
	function run(op: 'delete', key: SecretKey): boolean;
	function run(op: 'get' | 'list' | 'create' | 'set' | 'delete', key: { service: string; name?: string }, value?: string): string | string[] | null | boolean | void {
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
				[keys.kSecAttrService, own(string(null, key.service, utf8))],
			]);
			if (op !== 'list') fields.set(keys.kSecAttrAccount, own(string(null, key.name!, utf8)));
			const dictionary = (entries: Map<bigint, bigint>) =>
				own(dict(null, [...entries.keys()], [...entries.values()], entries.size, keyCallbacks, valueCallbacks));
			if (op === 'create' || op === 'set') {
				const secret = Buffer.from(value!, 'utf8');
				let dataRef: bigint;
				try {
					dataRef = own(data(null, secret, secret.byteLength));
				} finally {
					secret.fill(0);
				}
				const attributes = new Map(fields).set(keys.kSecUseKeychain, handle).set(keys.kSecValueData, dataRef);
				const status = add(dictionary(attributes), null);
				// A create never replaces. For an explicit set, replace only the value in the same default keychain.
				if (op !== 'set' || status !== duplicate) return check(status);
				fields.set(keys.kSecMatchSearchList, own(array(null, [handle], 1, arrayCallbacks)));
				return check(update(dictionary(fields), dictionary(new Map([[keys.kSecValueData, dataRef]]))));
			}
			fields.set(keys.kSecMatchSearchList, own(array(null, [handle], 1, arrayCallbacks)));
			if (op === 'get') {
				fields.set(keys.kSecReturnData, keys.kCFBooleanTrue);
				fields.set(keys.kSecMatchLimit, keys.kSecMatchLimitOne);
			} else if (op === 'list') {
				fields.set(keys.kSecReturnAttributes, keys.kCFBooleanTrue);
				fields.set(keys.kSecMatchLimit, keys.kSecMatchLimitAll);
			}
			const input = dictionary(fields);
			if (op === 'delete') {
				const status = remove(input);
				if (status === notFound) return false;
				check(status);
				return true;
			}
			const result: Ref[] = [null];
			const status = query(input, result);
			if (status === notFound) return op === 'list' ? [] : null;
			check(status);
			if (!result[0]) throw invalidData();
			const found = own(result[0]);
			if (op === 'list') return accountNames(found);
			if (typeOf(found) !== dataType) throw invalidData();
			const length = Number(size(found));
			if (!Number.isSafeInteger(length) || length < 0 || length > maxSecretBytes) throw invalidData();
			if (!length) return '';
			const pointer: Ref = bytes(found);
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
		if (cleanupFailed) {
			if (op === 'set' || op === 'create' || op === 'delete')
				throw new SecretOperationCompletedError('Local secret operation completed but macOS Keychain cleanup failed');
			throw new Error('Unable to finish the macOS Keychain operation');
		}
		return result;
	}
	return {
		get: (key) => run('get', key), list: (service) => run('list', { service }), create: (key, value) => run('create', key, value),
		set: (key, value) => run('set', key, value), delete: (key) => run('delete', key),
	};
}
