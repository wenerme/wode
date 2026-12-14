import { PromqlAggregationOperator, type PromqlBinaryOperator } from './ast/const';
import type { PromqlBinary, PromqlVectorSelector } from './ast/types';

const groupingKeywords = ['by', 'without'];
const modifierKeywords = ['bool', 'on', 'ignoring', 'group_left', 'group_right'];
const setOperators = ['or', 'and', 'unless'];
const specialNumbers = ['inf', 'nan'];
const reservedMetricNames = new Set(['atan2', ...modifierKeywords, ...specialNumbers]);
const reservedCallNames = new Set([
	...reservedMetricNames,
	...groupingKeywords,
	...setOperators,
	'offset',
	'anchored',
	'smoothed',
	'limitk',
	'limit_ratio',
	...Object.values(PromqlAggregationOperator),
]);

export function isBareLabelName(name: string): boolean {
	return typeof name === 'string' && /^[A-Za-z_][A-Za-z_0-9]*$/u.test(name);
}

export function isBareGroupingLabel(name: string): boolean {
	return isBareLabelName(name) && !specialNumbers.includes(name.toLowerCase());
}

export function isBareMetricName(name: string): boolean {
	return (
		typeof name === 'string' && /^[A-Za-z_:][A-Za-z_:0-9]*$/u.test(name) && !reservedMetricNames.has(name.toLowerCase())
	);
}

export function isCallName(name: string): boolean {
	return isBareLabelName(name) && !reservedCallNames.has(name.toLowerCase());
}

// The lexer compares keywords case-insensitively, but does not lowercase names or label values.
export const aggregationOperators: ReadonlySet<string> = new Set(Object.values(PromqlAggregationOperator));

const comparisonOperators = new Set(['==', '!=', '<', '<=', '>', '>=']);

export function binaryModifierError({
	operator,
	bool,
	matching,
}: Pick<PromqlBinary, 'operator' | 'bool' | 'matching'>): string | undefined {
	if (bool && !comparisonOperators.has(operator)) return 'bool is only allowed on comparison operators';
	if (!matching?.group) return undefined;
	if (setOperators.includes(operator)) return 'group_left and group_right are not allowed on set operators';
	if (matching.kind === 'on' && matching.group.labels.some((label) => matching.labels.includes(label))) {
		return 'a label cannot occur in both on and a group modifier';
	}
	return undefined;
}

export function selectorError({
	metric,
	matchers,
}: Pick<PromqlVectorSelector, 'metric' | 'matchers'>): string | undefined {
	if (metric !== undefined) {
		if (!isBareMetricName(metric)) return 'invalid bare metric name';
		if (matchers.some(({ name }) => name === '__name__')) return 'a metric name cannot be set twice';
		return undefined;
	}
	// This detects the unambiguous cases without trying to emulate RE2 in JavaScript.
	if (matchers.every(({ operator, value }) => (operator === '=' ? value === '' : operator === '!=' && value !== ''))) {
		return 'a selector without a metric name must have a non-empty matcher';
	}
	return undefined;
}

export const binaryPrecedence: Record<PromqlBinaryOperator, number> = {
	or: 1,
	and: 2,
	unless: 2,
	'==': 3,
	'!=': 3,
	'<': 3,
	'<=': 3,
	'>': 3,
	'>=': 3,
	'</': 3,
	'>/': 3,
	'+': 4,
	'-': 4,
	'*': 5,
	'/': 5,
	'%': 5,
	atan2: 5,
	'^': 7,
};

const decimal = /^[0-9](?:_?[0-9])*(?:\.(?:[0-9](?:_?[0-9])*)?)?(?:e[+-]?[0-9](?:_?[0-9])*)?$/i;
const decimalFraction = /^\.[0-9](?:_?[0-9])*(?:e[+-]?[0-9](?:_?[0-9])*)?$/i;
const hexInteger = /^0x(?:_?[0-9a-f])+$/i;
const duration = /^(?:[0-9]+y)?(?:[0-9]+w)?(?:[0-9]+d)?(?:[0-9]+h)?(?:[0-9]+m)?(?:[0-9]+s)?(?:[0-9]+ms)?$/;
const unitNanos = {
	y: 31_536_000_000_000_000n,
	w: 604_800_000_000_000n,
	d: 86_400_000_000_000n,
	h: 3_600_000_000_000n,
	m: 60_000_000_000n,
	s: 1_000_000_000n,
	ms: 1_000_000n,
} as const;
const int64Max = 9_223_372_036_854_775_807n;
const int64Limit = 2 ** 63;

export function stabilizeHex(token: string): string {
	// The native lexer can interpret a second hex digit E as an exponent marker at EOF.
	return /^0x_?[\da-f]e$/i.test(token) ? token.replace(/^0x_?/i, '0x00') : token;
}

/** Interpret an unsigned PromQL number/duration token only to check syntax and bounds. */
export function readQuantity(token: string): number | undefined {
	const name = token.toLowerCase();
	if (name === 'inf') return Infinity;
	if (name === 'nan') return NaN;
	if (hexInteger.test(token)) {
		const raw = token.replace(/^0x_?/i, '');
		if (/_e|^[\da-f]e[e_]/i.test(raw)) return undefined;
		const digits = token.replaceAll('_', '');
		if (digits.slice(2).replace(/^0+/, '').length > 16) return undefined;
		const value = BigInt(digits);
		return value <= int64Max ? Number(value) : undefined;
	}
	if (decimal.test(token) || decimalFraction.test(token)) {
		const digits = token.replaceAll('_', '');
		// Prometheus tries Go's base-0 integer parser before its float parser.
		if (/^0[0-7]+$/.test(digits)) {
			const octal = digits.replace(/^0+/, '');
			const value = octal.length <= 21 ? BigInt(`0o${octal || '0'}`) : undefined;
			if (value !== undefined && value <= int64Max) return Number(value);
		}
		const value = Number(digits);
		return Number.isFinite(value) ? value : undefined;
	}
	if (!token || !duration.test(token)) return undefined;
	let nanos = 0n;
	for (const [, digits, unit] of token.matchAll(/([0-9]+)(ms|[smhdwy])/g)) {
		const magnitude = digits!.replace(/^0+/, '');
		if (magnitude.length > 13) return undefined;
		nanos += BigInt(magnitude) * unitNanos[unit as keyof typeof unitNanos];
	}
	return nanos <= int64Max ? Number(nanos) / 1e9 : undefined;
}

export function isTimeQuantity(token: string, kind: 'range' | 'offset' | 'timestamp'): boolean {
	const negative = token.startsWith('-');
	const value = readQuantity(token.replace(/^[+-]/, ''));
	if (value === undefined || !Number.isFinite(value)) return false;
	if (kind === 'range') return !negative && value > 0 && value * 1e9 <= int64Limit;
	if (kind === 'offset') return value * 1e9 <= int64Limit;
	return value < int64Limit;
}
