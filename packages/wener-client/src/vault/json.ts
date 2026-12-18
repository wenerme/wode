import { VaultError, type VaultJsonObject } from './types';

export const VAULT_MAX_JSON_BYTES = 2 * 1024 * 1024;
const encoder = new TextEncoder();

function checkSize(text: string) {
	if (text.length > VAULT_MAX_JSON_BYTES || encoder.encode(text).length > VAULT_MAX_JSON_BYTES) {
		throw new VaultError('too-large');
	}
}

// Compare decimal coefficients and scales, not binary approximations. 0.10 and 1e-1 are equivalent.
function decimal(text: string) {
	const [mantissa = '', exponent] = text.toLowerCase().split('e');
	const dot = mantissa.indexOf('.');
	const digits = mantissa.replace('.', '').replace(/^0+/, '');
	if (!digits) return '0';
	let end = digits.length;
	while (digits[end - 1] === '0') end--;
	const scale = Number(exponent ?? 0) + digits.length - end - (dot < 0 ? 0 : mantissa.length - dot - 1);
	return `${digits.slice(0, end)}e${scale}`;
}

function safeNumber(value: number) {
	return Number.isFinite(value) && !Object.is(value, -0) && (!Number.isInteger(value) || Number.isSafeInteger(value));
}

export function parseVaultJson(text: string): unknown {
	if (typeof text !== 'string') throw new VaultError('invalid-json');
	checkSize(text);
	const number = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
	let depth = 0;
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const c = text.charAt(i);
		if (quoted) {
			if (c === '\\') i++;
			else if (c === '"') quoted = false;
		} else if (c === '"') quoted = true;
		else if (c === '{' || c === '[') {
			if (++depth > 128) throw new VaultError('too-large');
		} else if (c === '}' || c === ']') depth--;
		else if (c === '-' || (c >= '0' && c <= '9')) {
			number.lastIndex = i;
			const token = number.exec(text)?.[0];
			if (!token) throw new VaultError('invalid-json');
			const n = Number(token);
			if (!safeNumber(n) || decimal(token.replace(/^-/, '')) !== decimal(String(Math.abs(n)))) {
				throw new VaultError('invalid-json');
			}
			i = number.lastIndex - 1;
		}
	}
	try {
		return JSON.parse(text);
	} catch {
		throw new VaultError('invalid-json');
	}
}

// Bound the traversal even for cyclic input, shared subtrees and sparse arrays.
export function encodeBody(body: VaultJsonObject): string {
	let remaining = VAULT_MAX_JSON_BYTES;
	function visit(value: unknown, depth: number) {
		if (--remaining < 0 || depth > 128) throw new VaultError('too-large');
		if (value === null || typeof value === 'boolean') return;
		if (typeof value === 'number' && safeNumber(value)) return;
		if (typeof value === 'string') {
			remaining -= value.length;
			if (remaining < 0) throw new VaultError('too-large');
			return;
		}
		if (typeof value !== 'object' || ('toJSON' in value && typeof value.toJSON === 'function')) {
			throw new VaultError('invalid-json');
		}
		if (Array.isArray(value)) {
			for (const item of value) visit(item, depth + 1);
			return;
		}
		const proto = Object.getPrototypeOf(value);
		if (proto !== null && proto !== Object.prototype) throw new VaultError('invalid-json');
		for (const key of Object.keys(value)) {
			remaining -= key.length;
			visit(Object.getOwnPropertyDescriptor(value, key)?.value, depth + 1);
		}
	}
	try {
		visit(body, 0);
		const text = JSON.stringify(body);
		checkSize(text);
		return text;
	} catch (error) {
		throw new VaultError(error instanceof VaultError && error.kind === 'too-large' ? 'too-large' : 'invalid-json');
	}
}
