/**
 * Offline classification of Feishu/Lark links and IDs: document, wiki, sheet, Base, Drive folder and file, minutes
 * and other web URLs, client applinks, prefixed IDs (`oc_`, `om_`, `ou_` …) and bare tokens. Pure and browser-safe:
 * no network, no credentials. Only official hosts are accepted (`feishu.cn`, `larksuite.com`, `larkoffice.com` and
 * their tenant subdomains, over HTTPS on the default port); a wiki node still needs an online lookup to find the
 * object behind it, and some link kinds (copied message links, group invites) cannot be resolved at all.
 *
 * Parsing is strict rather than forgiving: a token path segment must be a whole token, a link the URL parser would
 * rewrite (dot segments, backslashes, whitespace) or with extra path segments is unsupported, and query or hash hints
 * that are not whole identifiers are dropped. Nothing is cut down to a prefix that looks valid.
 */

import type { FeishuDomain } from '../server/endpoints';

export type FeishuRefKind =
	| 'docx'
	| 'doc'
	| 'wiki'
	| 'wiki_space'
	| 'sheet'
	| 'bitable'
	| 'mindnote'
	| 'slides'
	| 'file'
	| 'folder'
	| 'whiteboard'
	| 'minutes'
	| 'message'
	| 'chat'
	| 'thread'
	| 'user'
	| 'department'
	| 'app'
	/** A bare token whose kind only an online lookup can tell. */
	| 'token'
	/** Recognized, but no public API maps it to an object. */
	| 'message_link'
	| 'chat_share_link'
	| 'base_share'
	| 'bot_webhook'
	| 'unknown';

/** Sub-object hints a link carries in its query or hash, reduced to safe identifiers. */
export interface FeishuRefExtra {
	sheet?: string;
	table?: string;
	view?: string;
	record?: string;
	block?: string;
	chat?: string;
	position?: string;
	anchor?: string;
}

export interface FeishuRef {
	kind: FeishuRefKind;
	source: 'url' | 'applink' | 'id' | 'token';
	/** The ID or token to pass to other commands. */
	token?: string;
	/** From the host; absent for a bare ID or token, and for `larkoffice.com`, which does not tell. */
	brand?: FeishuDomain;
	host?: string;
	tenant?: string;
	extra?: FeishuRefExtra;
	/** The kind was guessed from the token's shape. */
	inferred?: boolean;
	/** False when the kind is recognized but cannot be resolved, or not recognized. */
	supported: boolean;
	/** A fixed explanation for an unsupported or unrecognized input. */
	hint?: string;
}

/** Registrable domains and the brand each one names. */
const DOMAINS: ReadonlyArray<[string, FeishuDomain | undefined]> = [
	['feishu.cn', 'feishu'],
	['larksuite.com', 'lark'],
	['larkoffice.com', undefined],
];
const GENERIC_LABELS = new Set(['www', 'open', 'applink', 'my']);
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;
/** A document, sheet, folder, file or node token: a whole path segment, never a prefix of one. */
const TOKEN = /^[A-Za-z0-9]{8,64}$/u;
/** A sub-object hint (sheet, table, block …): a whole identifier, or nothing. */
const SAFE_VALUE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/u;
/** Characters a URL parser drops or rewrites without a trace. */
const REWRITTEN = /[\u0000-\u0020\u007f\\]/u;

const ID_PREFIXES: ReadonlyArray<[RegExp, FeishuRefKind]> = [
	[/^om_[A-Za-z0-9]{6,128}$/u, 'message'],
	[/^oc_[A-Za-z0-9]{6,128}$/u, 'chat'],
	[/^omt_[A-Za-z0-9]{6,128}$/u, 'thread'],
	[/^o[un]_[A-Za-z0-9]{6,128}$/u, 'user'],
	[/^od-[A-Za-z0-9]{6,128}$/u, 'department'],
	[/^cli_[A-Za-z0-9]{6,128}$/u, 'app'],
];
/** Legacy tokens carry their type in a prefix. */
const LEGACY_PREFIXES: ReadonlyArray<[RegExp, FeishuRefKind]> = [
	[/^doxcn[A-Za-z0-9]{10,64}$/u, 'docx'],
	[/^doccn[A-Za-z0-9]{10,64}$/u, 'doc'],
	[/^shtcn[A-Za-z0-9]{10,64}$/u, 'sheet'],
	[/^bascn[A-Za-z0-9]{10,64}$/u, 'bitable'],
	[/^wikcn[A-Za-z0-9]{10,64}$/u, 'wiki'],
	[/^fldcn[A-Za-z0-9]{10,64}$/u, 'folder'],
	[/^boxcn[A-Za-z0-9]{10,64}$/u, 'file'],
	[/^bmncn[A-Za-z0-9]{10,64}$/u, 'mindnote'],
	[/^obcn[A-Za-z0-9]{10,64}$/u, 'minutes'],
];
const PATH_KINDS: Readonly<Record<string, FeishuRefKind>> = {
	docx: 'docx',
	docs: 'doc',
	doc: 'doc',
	wiki: 'wiki',
	sheets: 'sheet',
	sheet: 'sheet',
	base: 'bitable',
	bitable: 'bitable',
	mindnote: 'mindnote',
	mindnotes: 'mindnote',
	slides: 'slides',
	file: 'file',
	board: 'whiteboard',
	whiteboard: 'whiteboard',
	minutes: 'minutes',
};

const HINTS: Partial<Record<FeishuRefKind, string>> = {
	message_link:
		'Copied message links carry an encrypted token that no public API maps to a message; use the om_ message ID instead',
	chat_share_link:
		'Group invite links carry an encrypted token that no public API resolves; use the oc_ chat ID instead',
	base_share: 'Base share links carry a share token that no public API resolves; open the Base link itself instead',
	bot_webhook: 'This is a custom bot webhook URL, which works as a credential, not a resource link',
	unknown: 'Expected a Feishu or Lark link, an oc_/om_/ou_ ID, or a document token',
};

function ref(kind: FeishuRefKind, source: FeishuRef['source'], extra: Partial<FeishuRef> = {}): FeishuRef {
	const hint = HINTS[kind];
	return { kind, source, supported: !hint, ...extra, ...(hint && !extra.hint ? { hint } : {}) };
}

function safe(value: string | null | undefined): string | undefined {
	return value && SAFE_VALUE.test(value) ? value : undefined;
}

/**
 * The decoded path segments, exactly as written. `undefined` when the URL parser changed the path (dot segments,
 * encoded dots, characters it escapes), when a segment is empty (`//`, other than one trailing slash), or when a
 * segment does not decode or decodes to a separator, a dot segment or a control character.
 */
function pathSegments(input: string, url: URL): string[] | undefined {
	const raw = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*([^?#]*)/iu.exec(input)?.[1] ?? '';
	if ((raw || '/') !== url.pathname) return undefined;
	const parts = url.pathname.split('/').slice(1);
	if (parts.at(-1) === '') parts.pop();
	const decoded: string[] = [];
	for (const part of parts) {
		let value: string;
		try {
			value = decodeURIComponent(part);
		} catch {
			return undefined;
		}
		if (!value || value === '.' || value === '..' || value.includes('/') || REWRITTEN.test(value)) return undefined;
		decoded.push(value);
	}
	return decoded;
}

function compact(extra: FeishuRefExtra): FeishuRefExtra | undefined {
	const entries = Object.entries(extra).filter(([key, value]) => value && (key !== 'chat' || /^oc_/u.test(value)));
	return entries.length ? Object.fromEntries(entries) : undefined;
}

function param(url: URL, ...names: string[]): string | undefined {
	for (const name of names) {
		const value = url.searchParams.get(name);
		if (value) return value;
	}
	return undefined;
}

/** The registrable domain, brand and tenant of an official host; `undefined` for any other host. */
export function feishuHost(hostname: string): { brand?: FeishuDomain; tenant?: string } | undefined {
	const host = hostname.toLowerCase();
	for (const [domain, brand] of DOMAINS) {
		if (host !== domain && !host.endsWith(`.${domain}`)) continue;
		const labels = host === domain ? [] : host.slice(0, -domain.length - 1).split('.');
		if (labels.some((label) => !LABEL.test(label))) return undefined;
		const tenant = labels.length === 1 && !GENERIC_LABELS.has(labels[0]!) ? labels[0] : undefined;
		return { ...(brand ? { brand } : {}), ...(tenant ? { tenant } : {}) };
	}
	return undefined;
}

function parseBare(value: string): FeishuRef {
	for (const [pattern, kind] of ID_PREFIXES) if (pattern.test(value)) return ref(kind, 'id', { token: value });
	for (const [pattern, kind] of LEGACY_PREFIXES) if (pattern.test(value)) return ref(kind, 'token', { token: value });
	if (/^\d{15,20}$/u.test(value)) return ref('wiki_space', 'id', { token: value, inferred: true });
	if (/^[A-Za-z0-9]{20,40}$/u.test(value)) return ref('token', 'token', { token: value, inferred: true });
	return ref('unknown', 'token');
}

function parseApplink(url: URL, segments: readonly string[], common: Partial<FeishuRef>, depth: number): FeishuRef {
	const path = `/${segments.join('/')}`;
	const unknown = (hint = 'Unsupported applink') => ref('unknown', 'applink', { ...common, hint });
	const id = (kind: FeishuRefKind, value: string | undefined, extra: FeishuRefExtra = {}) => {
		const bare = value ? parseBare(value) : undefined;
		if (!bare?.token || bare.kind !== kind) return unknown(`The applink has no valid ${kind} ID`);
		const anchor = compact(extra);
		return ref(kind, 'applink', { ...common, token: bare.token, ...(anchor ? { extra: anchor } : {}) });
	};
	switch (path) {
		case '/client/message/link/open':
			return ref('message_link', 'applink', common);
		case '/client/message/open':
			return id('message', param(url, 'message_id', 'messageId', 'openMessageId'));
		case '/client/chat/open': {
			const chat = param(url, 'openChatId', 'chatId', 'open_chat_id');
			const message = param(url, 'openMessageId', 'messageId', 'message_id');
			const position = safe(param(url, 'position'));
			if (message) return id('message', message, { chat: safe(chat), position });
			return id('chat', chat, { position });
		}
		case '/client/thread/open':
			return id('thread', param(url, 'open_thread_id', 'openthreadid', 'threadId'), {
				chat: safe(param(url, 'open_chat_id', 'openchatid')),
				position: safe(param(url, 'thread_position')),
			});
		case '/client/chat/chatter/add_by_link':
			return ref('chat_share_link', 'applink', common);
		case '/client/docs/open':
		case '/client/web_url/open': {
			const inner = param(url, 'url');
			// One level of wrapping only: an applink inside an applink is refused.
			if (!inner || depth > 0) return unknown();
			const parsed = parse(inner, depth + 1);
			return parsed.source === 'url' ? { ...parsed, source: 'applink' } : unknown();
		}
		default:
			return unknown();
	}
}

function parseWebUrl(url: URL, segments: readonly string[], common: Partial<FeishuRef>): FeishuRef {
	const [first, second, third] = segments;
	const extra = compact({
		sheet: safe(param(url, 'sheet', 'sheet_id', 'sheetId')),
		table: safe(param(url, 'table')),
		view: safe(param(url, 'view')),
		record: safe(param(url, 'record')),
		block: safe(param(url, 'block_id')),
		anchor: safe(url.hash.replace(/^#/u, '')),
	});
	const unsupported = () => ref('unknown', 'url', { ...common, hint: 'Unsupported Feishu link path' });
	/** The token must be the last segment, whole; nothing may follow it. */
	const withToken = (kind: FeishuRefKind, at: number) => {
		if (segments.length > at + 1) return unsupported();
		const token = segments[at];
		return token && TOKEN.test(token)
			? ref(kind, 'url', { ...common, token, ...(extra ? { extra } : {}) })
			: ref('unknown', 'url', { ...common, hint: `The ${kind} link has no valid token` });
	};
	if (first === 'open-apis' && second === 'bot') return ref('bot_webhook', 'url', common);
	if (first === 'record' || first === 'share') return ref('base_share', 'url', common);
	if (first === 'wiki' && (second === 'settings' || second === 'space')) {
		if (segments.length > 3) return unsupported();
		return /^\d{15,20}$/u.test(third ?? '')
			? ref('wiki_space', 'url', { ...common, token: third })
			: ref('unknown', 'url', { ...common, hint: 'The wiki space link has no valid space ID' });
	}
	if (first === 'drive' && second === 'folder') return withToken('folder', 2);
	const kind = first && Object.hasOwn(PATH_KINDS, first) ? PATH_KINDS[first] : undefined;
	if (kind) return withToken(kind, 1);
	return unsupported();
}

/** Classify a link, applink, prefixed ID or token without network access. */
export function parseFeishuRef(input: string): FeishuRef {
	return parse(input, 0);
}

function parse(input: string, depth: number): FeishuRef {
	const value = input.trim();
	if (!/^[a-z][a-z0-9+.-]*:/iu.test(value)) return parseBare(value);
	if (REWRITTEN.test(value)) return ref('unknown', 'url', { hint: 'Invalid URL' });
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return ref('unknown', 'url', { hint: 'Invalid URL' });
	}
	const host = url.protocol === 'https:' && !url.username && !url.password && !url.port && feishuHost(url.hostname);
	if (!host) return ref('unknown', 'url', { hint: 'Only HTTPS links on official Feishu or Lark hosts are accepted' });
	const common: Partial<FeishuRef> = { host: url.hostname.toLowerCase(), ...host };
	const segments = pathSegments(value, url);
	if (!segments) return ref('unknown', 'url', { ...common, hint: 'The link path is ambiguous' });
	return segments[0] === 'client' ? parseApplink(url, segments, common, depth) : parseWebUrl(url, segments, common);
}

const BRAND_NAMES: Readonly<Record<FeishuDomain, string>> = { feishu: 'Feishu', lark: 'Lark' };

/**
 * The fixed refusal for a link of one brand used with a service of the other; `undefined` when they agree or the
 * link does not name a brand (`larkoffice.com`, a bare ID).
 */
export function feishuBrandMismatch(brand: FeishuDomain | undefined, domain: FeishuDomain): string | undefined {
	if (!brand || brand === domain) return undefined;
	return `The link is a ${BRAND_NAMES[brand]} link, but the selected service uses ${BRAND_NAMES[domain]}; select a ${BRAND_NAMES[brand]} service`;
}

/** Whether a value is a link rather than a bare ID or token. */
export function isFeishuLink(value: string): boolean {
	return /^[a-z][a-z0-9+.-]*:/iu.test(value.trim());
}
