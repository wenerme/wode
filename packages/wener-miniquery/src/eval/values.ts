export type Scalar = boolean | string | number | null;
export type Truth = boolean | null;

export function truth(value: unknown): Truth {
	if (value === null || typeof value === 'boolean') return value;
	throw new TypeError('MiniQuery logical operands must be boolean or NULL');
}

export function negate(value: Truth): Truth {
	return value === null ? null : !value;
}

export function scalar(value: unknown): Scalar {
	if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	throw new TypeError('MiniQuery requires a scalar value (boolean, string, finite number or NULL)');
}

export function numeric(value: unknown): number {
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	throw new TypeError('MiniQuery arithmetic requires finite numbers');
}

export function equal(left: unknown, right: unknown): Truth {
	return left === null || right === null ? null : scalar(left) === scalar(right);
}

export function order(left: unknown, right: unknown): -1 | 0 | 1 | null {
	if (left === null || right === null) return null;
	if (
		(typeof left === 'string' && typeof right === 'string') ||
		(typeof left === 'number' && Number.isFinite(left) && typeof right === 'number' && Number.isFinite(right))
	) {
		return left < right ? -1 : left > right ? 1 : 0;
	}
	throw new TypeError('MiniQuery ordering requires two strings or two finite numbers');
}

export function contains(available: unknown, required: unknown): Truth {
	if (available === null || required === null) return null;
	if (!Array.isArray(available) || !Array.isArray(required)) {
		throw new TypeError('MiniQuery containment requires two arrays of scalars');
	}
	const set = available.length >= 16 && required.length > 1 ? new Set<Scalar>() : undefined;
	// Do not call methods from the input arrays or accept holes supplied by a prototype.
	for (let i = 0; i < available.length; i++) {
		const value = arrayElement(available, i);
		set?.add(value);
	}
	let result = true;
	for (let i = 0; i < required.length; i++) {
		const value = arrayElement(required, i);
		if (result) result = set ? set.has(value) : Array.prototype.includes.call(available, value);
	}
	return result;
}

function arrayElement(values: unknown[], index: number): Scalar {
	return scalar(Object.hasOwn(values, index) ? values[index] : undefined);
}
