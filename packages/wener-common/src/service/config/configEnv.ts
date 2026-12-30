import { CliConfigError, isConfigRecord } from './configObject';

export type ConfigEnvLookup = (name: string) => string | undefined;

export const ConfigEnvNamePattern = /^[A-Za-z_][A-Za-z0-9_]*$/u;
const wholeReference = /^(?:env:\/\/([A-Za-z_][A-Za-z0-9_]*)|\$\{env\.([A-Za-z_][A-Za-z0-9_]*)\})$/u;
const urlPrefix = /^[A-Za-z][A-Za-z0-9+.-]*:\/\//u;
const absoluteScheme = /^[A-Za-z][A-Za-z0-9+.-]*:/u;
const tokenPattern = /(\$\$?)\{env\.([^}]*)(\}|$)/gu;
const maxParts = 256;
const maxExpandedLength = 16 * 1024 * 1024;

export function isWholeConfigEnvReference(value: string): boolean {
	return value.trim() === value && wholeReference.test(value);
}

/** Detect a value that needs template processing, including escapes and invalid placeholders. */
export function hasConfigEnvTemplate(value: string): boolean {
	return isWholeConfigEnvReference(value) || value.includes('${env.');
}

type Token = { name: string; from: number; to: number; escaped: boolean };
function parseTokens(value: string): Token[] {
	const tokens: Token[] = [];
	for (const match of value.matchAll(tokenPattern)) {
		const name = match[2];
		if (match[3] !== '}' || !ConfigEnvNamePattern.test(name) || name.trim() !== name)
			throw new CliConfigError('Invalid environment reference; use ${env.NAME}');
		if (tokens.length >= maxParts) throw new CliConfigError('Configuration contains too many environment references');
		tokens.push({ name, from: match.index, to: match.index + match[0].length, escaped: match[1] === '$$' });
	}
	return tokens;
}

function urlAuthority(value: string, start: number) {
	const authority = /^[^/?#]*/u.exec(value.slice(start))![0];
	const at = authority.lastIndexOf('@');
	const siteStart = start + at + 1;
	const site = authority.slice(at + 1);
	if (!site) throw new CliConfigError('URL templates require a host');
	const bracketed = site.startsWith('[');
	// A colon is a port delimiter only outside a bracketed IP literal.
	const separator = bracketed ? site.indexOf(']') + 1 : site.indexOf(':');
	const portStart = site[separator] === ':' ? siteStart + separator + 1 : undefined;
	return { siteStart, authorityEnd: start + authority.length, bracketed, portStart };
}

function urlShape(value: string, tokens: readonly Token[]) {
	const prefix = urlPrefix.exec(value)?.[0];
	if (!prefix || value.includes('\\')) throw new CliConfigError('URL templates require a literal scheme');
	// Tokens do not contain URL delimiters. Determine the structure from literal characters only.
	const { siteStart, authorityEnd, bracketed, portStart } = urlAuthority(value, prefix.length);
	const kinds = tokens.map((token) => {
		if (token.from < siteStart || token.from >= authorityEnd) return 'component';
		if (token.escaped) throw new CliConfigError('Unsupported URL authority reference');
		if (portStart !== undefined && token.from >= portStart) return 'port';
		if (bracketed) throw new CliConfigError('Unsupported URL authority reference');
		return 'hostname';
	});
	return { prefix, kinds } as const;
}

function assertUrlPort(port: string) {
	if (!/^[1-9][0-9]{0,4}$/u.test(port) || Number(port) > 65535)
		throw new CliConfigError('Invalid URL port reference');
}

function assertExpandedUrlPort(value: string, shape: ReturnType<typeof urlShape>) {
	if (!shape.kinds.includes('port')) return;
	const { portStart, authorityEnd } = urlAuthority(value, shape.prefix.length);
	// Literal digits and multiple references can make the full port invalid even if each substitution fits.
	assertUrlPort(portStart === undefined ? '' : value.slice(portStart, authorityEnd));
}

/** Public URL validators can see literals and URL shape without reading any environment variables. */
export function previewConfigUrl(value: string): string | undefined {
	if (isWholeConfigEnvReference(value)) return undefined;
	if (!hasConfigEnvTemplate(value)) return value;
	const tokens = parseTokens(value);
	const shape = value.includes('://') ? urlShape(value, tokens) : undefined;
	const output = interpolate(value, tokens, (_token, index) => shape?.kinds[index] === 'hostname' ? 'env' : '1');
	if (shape) assertExpandedUrlPort(output, shape);
	return output;
}

function interpolate(value: string, tokens: readonly Token[], replace: (token: Token, index: number) => string) {
	let start = 0;
	let output = '';
	for (const [i, token] of tokens.entries()) {
		const part = replace(token, i);
		if (output.length + token.from - start + part.length + value.length - token.to > maxExpandedLength)
			throw new CliConfigError('Expanded configuration value is too large');
		output += value.slice(start, token.from) + part;
		start = token.to;
	}
	return output + value.slice(start);
}

function encodeUrlValue(value: string): string {
	try {
		return encodeURIComponent(value).replace(/[!'()*]/gu, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
	} catch {
		throw new CliConfigError('Environment value cannot be encoded in a URL');
	}
}

/** Single-pass interpolation of values, not keys. The lookup is an explicit host port. */
export function resolveConfigEnvString(value: string, getEnv?: ConfigEnvLookup, options: { url?: boolean } = {}): string {
	const read = (name: string) => {
		let resolved: string | undefined;
		try { resolved = getEnv?.(name); } catch { throw new CliConfigError(`Unable to read environment variable ${name}`); }
		if (resolved === undefined) throw new CliConfigError(`Environment variable ${name} is unavailable`);
		if (resolved.length > maxExpandedLength) throw new CliConfigError('Expanded configuration value is too large');
		return resolved;
	};
	function checkedUrl(result: string) {
		if (options.url && /[\u0000-\u001f\u007f]/u.test(result)) throw new CliConfigError('Invalid URL from environment reference');
		return result;
	}
	const whole = value.trim() === value ? wholeReference.exec(value) : null;
	if (whole) return checkedUrl(read(whole[1] ?? whole[2]));
	if (!hasConfigEnvTemplate(value)) return value;
	const tokens = parseTokens(value);
	const shape = options.url && value.includes('://') ? urlShape(value, tokens) : undefined;
	const output = interpolate(value, tokens, (token, index) => {
		if (token.escaped) return value.slice(token.from + 1, token.to);
		const resolved = read(token.name);
		if (!shape) return resolved;
		const kind = shape.kinds[index];
		if (kind === 'hostname') {
			if (!resolved || !/^[A-Za-z0-9.-]+$/u.test(resolved) || resolved.trim() !== resolved)
				throw new CliConfigError('Invalid URL hostname reference');
			return resolved;
		}
		if (kind === 'port') {
			assertUrlPort(resolved);
			return resolved;
		}
		return encodeUrlValue(resolved);
	});
	if (shape) {
		assertExpandedUrlPort(output, shape);
		const path = /^[^/?#]*(\/[^?#]*)?/u.exec(output.slice(shape.prefix.length))?.[1];
		if (path?.split('/').some((segment) => /^(?:\.|%2e){1,2}$/iu.test(segment)))
			throw new CliConfigError('URL templates cannot contain dot path segments');
	} else if (options.url && (absoluteScheme.test(output.trim()) || output.includes('://')))
		throw new CliConfigError('A path template cannot select a URL scheme; use a complete environment reference instead');
	return checkedUrl(output);
}

/** Resolve only the selected config's data. The source and its env references are never rewritten. */
export function resolveConfigEnv(value: unknown, getEnv?: ConfigEnvLookup, options: { urlValue?(path: readonly string[]): boolean } = {}): unknown {
	function visit(value: unknown, path: string[]): unknown {
		if (path.length > 64) throw new CliConfigError('Configuration is nested too deeply');
		if (typeof value === 'string') return resolveConfigEnvString(value, getEnv, { url: options.urlValue?.(path) });
		if (Array.isArray(value)) return value.map((entry, index) => visit(entry, [...path, String(index)]));
		if (isConfigRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, visit(entry, [...path, key])]));
		return value;
	}
	return visit(value, []);
}
