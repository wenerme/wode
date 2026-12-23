import { assert, beforeEach, expect, test, vi } from 'vitest';
import { ArrayBuffers } from './ArrayBuffers';

beforeEach(() => {
	expect(ArrayBuffers.isNativeBufferAvailable()).toBeTruthy();
	const allowed = ArrayBuffers.isNativeBufferAllowed();
	ArrayBuffers.setNativeBufferAllowed(false);
	return () => ArrayBuffers.setNativeBufferAllowed(allowed);
});

const bytes = Uint8Array.of(0, 255, 1, 128, 2, 127, 3, 126);
const partialViews = [
	bytes.subarray(0, 3),
	bytes.subarray(2, 7),
	new DataView(bytes.buffer, 1, 4),
	new Uint16Array(bytes.buffer, 2, 2),
	Buffer.from(bytes.buffer, 3, 3),
	bytes.subarray(0, 0),
	bytes.subarray(4, 4),
];

test('toArrayBuffer reuses full buffers and copies only visible bytes of partial views', () => {
	for (const source of [bytes.buffer, bytes, new DataView(bytes.buffer)]) {
		expect(ArrayBuffers.toArrayBuffer(source)).toBe(bytes.buffer);
	}
	for (const view of partialViews) {
		const result = ArrayBuffers.toArrayBuffer(view);
		expect(result).not.toBe(view.buffer);
		expect(new Uint8Array(result)).toEqual(bytes.slice(view.byteOffset, view.byteOffset + view.byteLength));
	}
	expect(() => ArrayBuffers.toArrayBuffer({} as ArrayBuffer)).toThrow('unsupported type');
});

test.each(['native', 'buffer', 'fallback'])('toBase64: %s encodes only visible bytes', (mode) => {
	const descriptor = Object.getOwnPropertyDescriptor(Uint8Array.prototype, 'toBase64');
	const native = vi.fn(function (this: Uint8Array) {
		return descriptor ? descriptor.value.call(this) : btoa(String.fromCharCode(...this));
	});
	try {
		if (mode === 'native') {
			Object.defineProperty(Uint8Array.prototype, 'toBase64', { configurable: true, value: native });
		} else {
			Reflect.deleteProperty(Uint8Array.prototype, 'toBase64');
			expect('toBase64' in Uint8Array.prototype).toBe(false);
		}
		ArrayBuffers.setNativeBufferAllowed(mode === 'buffer');
		expect(ArrayBuffers.isNativeBufferAllowed()).toBe(mode === 'buffer');
		const views = [bytes, ...partialViews];
		for (const view of views) {
			const expected = Buffer.from(view.buffer, view.byteOffset, view.byteLength).toString('base64');
			expect(ArrayBuffers.toBase64(view)).toBe(expected);
		}
		expect(ArrayBuffers.toBase64(bytes.buffer)).toBe(Buffer.from(bytes).toString('base64'));
		expect(ArrayBuffers.toBase64('你好')).toBe('5L2g5aW9');
		if (mode === 'native') expect(native).toHaveBeenCalledTimes(views.length + 2);
	} finally {
		if (descriptor) Object.defineProperty(Uint8Array.prototype, 'toBase64', descriptor);
		else Reflect.deleteProperty(Uint8Array.prototype, 'toBase64');
	}
});

test('missing Buffer is detected and cached as unavailable', async () => {
	vi.resetModules();
	const { ArrayBuffers: fresh } = await import('./ArrayBuffers');
	vi.stubGlobal('Buffer', undefined);
	try {
		expect(fresh.isNativeBufferAvailable()).toBe(false);
	} finally {
		vi.unstubAllGlobals();
		vi.resetModules();
	}
	expect(fresh.isNativeBufferAvailable()).toBe(false);
	expect(fresh.isNativeBufferAllowed()).toBe(false);
});

test('base64: ignore whitespace', () => {
	const text = '\n   YW9ldQ==  ';
	const buf = ArrayBuffers.from(text, 'base64');
	expect(ArrayBuffers.toString(buf)).toBe('aoeu');
});

test('base64: strings without padding', () => {
	expect(ArrayBuffers.toString(ArrayBuffers.from('YW9ldQ', 'base64'))).toBe('aoeu');
});

test('base64: newline in utf8 -- should not be an issue', () => {
	assert.equal(
		ArrayBuffers.toString(
			ArrayBuffers.from('LS0tCnRpdGxlOiBUaHJlZSBkYXNoZXMgbWFya3MgdGhlIHNwb3QKdGFnczoK', 'base64'),
			'utf8',
		),
		'---\ntitle: Three dashes marks the spot\ntags:\n',
	);
});

test('base64: newline in base64 -- should get stripped', () => {
	assert.equal(
		ArrayBuffers.toString(
			ArrayBuffers.from(
				'LS0tCnRpdGxlOiBUaHJlZSBkYXNoZXMgbWFya3MgdGhlIHNwb3QKdGFnczoK\nICAtIHlhbWwKICAtIGZyb250LW1hdHRlcgogIC0gZGFzaGVzCmV4cGFuZWQt',
				'base64',
			),
			'utf8',
		),
		'---\ntitle: Three dashes marks the spot\ntags:\n  - yaml\n  - front-matter\n  - dashes\nexpaned-',
	);
});

test('base64: tab characters in base64 - should get stripped', () => {
	assert.equal(
		ArrayBuffers.toString(
			ArrayBuffers.from(
				'LS0tCnRpdGxlOiBUaHJlZSBkYXNoZXMgbWFya3MgdGhlIHNwb3QKdGFnczoK\t\t\t\tICAtIHlhbWwKICAtIGZyb250LW1hdHRlcgogIC0gZGFzaGVzCmV4cGFuZWQt',
				'base64',
			),
			'utf8',
		),
		'---\ntitle: Three dashes marks the spot\ntags:\n  - yaml\n  - front-matter\n  - dashes\nexpaned-',
	);
});

test('base64: JS fallback strips invalid non-alphanumeric characters', () => {
	const descriptor = Object.getOwnPropertyDescriptor(Uint8Array, 'fromBase64');
	try {
		Reflect.deleteProperty(Uint8Array, 'fromBase64');
		expect(ArrayBuffers.toString(ArrayBuffers.from('!"#$%&\'()*,.:;<=>?@[\\]^`{|}~', 'base64'), 'utf8')).toBe('');
	} finally {
		if (descriptor) Object.defineProperty(Uint8Array, 'fromBase64', descriptor);
	}
});

test('base64: high byte', () => {
	const highByte = ArrayBuffers.from([128]);
	assert.deepEqual(ArrayBuffers.alloc(1, ArrayBuffers.toString(highByte, 'base64'), 'base64'), highByte);
});

test('fromBase64', () => {
	const text = 'aoeu';
	const buf = ArrayBuffers.from(text, 'utf8', Uint8Array);
	expect(ArrayBuffers.fromBase64(ArrayBuffers.toBase64(buf))).toEqual(buf);
});

test('fromHex', () => {
	const text = 'aoeu';
	const buf = ArrayBuffers.from(text, 'utf8', Uint8Array);
	expect(ArrayBuffers.fromHex(ArrayBuffers.toHex(buf))).toEqual(buf);
});

test('toHex', () => {
	const text = 'aoeu';
	const buf = ArrayBuffers.from(text, 'utf8', Uint8Array);
	expect(ArrayBuffers.toHex(buf)).toEqual('616f6575');
});

test('toBase64', () => {
	const text = 'aoeu';
	const buf = ArrayBuffers.from(text, 'utf8', Uint8Array);
	expect(ArrayBuffers.toBase64(buf)).toEqual('YW9ldQ==');
});

test('base64: utf8 string', () => {
	const text = '你好';
	// latin1 only
	expect(() => btoa(text)).toThrow('Invalid character');
	expect(ArrayBuffers.toBase64(text)).toEqual('5L2g5aW9');
});
