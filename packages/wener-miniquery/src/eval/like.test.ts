import { expect, test } from 'vitest';
import { compileLike } from './like';

test('searches long repeated literal runs without spending the wildcard retry budget', () => {
	const prefix = 'a'.repeat(16_384);
	const match = compileLike(`%${prefix}b%`);
	expect(match(`${prefix}${prefix}`)).toBe(false);
	expect(match(`x${prefix}${prefix}b!`)).toBe(true);
	expect(compileLike('abc%abc')('abc')).toBe(false);
	expect(compileLike('abc%abc%abc')('abcabc')).toBe(false);
	expect(compileLike('abc%abc%abc')('abcabcabc')).toBe(true);
});

test('bounds retry work for mixed wildcards without interpreting exhaustion as a mismatch', () => {
	const prefix = 'a'.repeat(1024);
	const match = compileLike(`%${prefix}_b%`);
	expect(match(`x${prefix}🌱b!`)).toBe(true);
	expect(() => match('a'.repeat(4096))).toThrow(/LIKE match exceeds the work limit/);
});

test('matches a generated corpus against an independent code-point matcher', () => {
	function reference(pattern: string, value: string): boolean {
		const chars = Array.from(value);
		let prev = [true, ...chars.map(() => false)];
		for (const token of pattern) {
			const next = [token === '%' && prev[0]];
			for (let i = 1; i <= chars.length; i++) {
				next[i] = token === '%' ? next[i - 1] || prev[i] : (token === '_' || token === chars[i - 1]) && prev[i - 1];
			}
			prev = next;
		}
		return prev[chars.length];
	}
	let seed = 0xa1959c0e;
	const pick = (count: number) => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return (seed >>> 16) % count;
	};
	const text = ['x', 'y', '🌱', '\n', '\\', '\ud801', '\udc01'];
	const literal = ['x', 'y', '🌱', '\n', '%'];
	const mixed = [...text, '_', '%'];
	const word = (alphabet: string[], max: number) =>
		Array.from({ length: pick(max) }, () => alphabet[pick(alphabet.length)]).join('');
	for (let i = 0; i < 1500; i++) {
		const value = word(text, 13);
		const pattern = i % 2 ? word(mixed, 13) : word(literal, 13);
		expect(compileLike(pattern)(value)).toBe(reference(pattern, value));
	}
	expect(compileLike('%\udf31%')('🌱')).toBe(false);
});
