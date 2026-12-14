import { FeishuOpenApiError } from './errors';

const FORBIDDEN = /[/\\\u0000-\u001f\u007f]/u;
const MAX_DECODE_ROUNDS = 4;

/**
 * Whether one path identifier is safe, including its percent-decoded forms. A value that decodes (once
 * or repeatedly) to a separator, a dot segment or a control character is refused, as is one that does
 * not decode: an upstream that decodes again must never see another route.
 */
export function isSafeFeishuPathSegment(value: string): boolean {
	let current = value;
	for (let round = 0; ; round++) {
		if (!current || current === '.' || current === '..' || FORBIDDEN.test(current)) return false;
		if (!current.includes('%')) return true;
		if (round >= MAX_DECODE_ROUNDS) return false;
		let decoded: string;
		try {
			decoded = decodeURIComponent(current);
		} catch {
			return false;
		}
		if (decoded === current) return true;
		current = decoded;
	}
}

/**
 * Encode one path segment. Dot segments and separators are refused, because URL normalization
 * would otherwise move the request to another route; matches `buildFeishuApiRequest`.
 */
export function segment(name: string, value: string): string {
	if (typeof value !== 'string' || !value.trim()) throw new FeishuOpenApiError(`Feishu ${name} is required`);
	if (!isSafeFeishuPathSegment(value)) throw new FeishuOpenApiError(`Feishu ${name} is invalid`);
	return encodeURIComponent(value);
}

declare const routed: unique symbol;
/** A request path produced by {@link feishuRoute}; domain requests accept no other path. */
export type FeishuRoutedPath = string & { readonly [routed]: true };

/** The concrete path and its template; previews only ever show the template. */
export interface FeishuRoute {
	path: FeishuRoutedPath;
	route: string;
}

/**
 * The single way a domain API builds a path: every `{name}` placeholder is filled from `params`
 * through {@link segment}, and the template is kept as the route. A missing or unused parameter
 * is a definition error.
 */
export function feishuRoute(template: string, params: Readonly<Record<string, string>> = {}): FeishuRoute {
	const used = new Set<string>();
	const path = template.replace(/\{([a-z_]+)\}/gu, (_, name: string) => {
		if (!Object.hasOwn(params, name)) throw new FeishuOpenApiError(`Feishu route parameter ${name} is missing`);
		used.add(name);
		return segment(name, params[name]!);
	});
	if (Object.keys(params).some((name) => !used.has(name)))
		throw new FeishuOpenApiError('Feishu route has an unused parameter');
	return { path: path as FeishuRoutedPath, route: template };
}
