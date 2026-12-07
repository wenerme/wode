import { describe, expect, it } from 'vitest';
import { feishuBrandMismatch, feishuHost, isFeishuLink, parseFeishuRef } from './index';

const DOC = 'AbCdEfGhIjKlMnOpQrStUvWxYz1';
const OM = 'om_x100b4d1f2e3a4b5c6d7e8f9a0b1c2d3';
const OC = 'oc_0123456789abcdef0123456789abcdef';
const A = 'https://applink.feishu.cn/client';

describe('parseFeishuRef: links', () => {
	it.each([
		[`https://acme.feishu.cn/docx/${DOC}`, 'docx', 'feishu', 'acme'],
		[`https://acme.feishu.cn/wiki/${DOC}?from=from_copylink`, 'wiki', 'feishu', 'acme'],
		[`https://acme.feishu.cn/sheets/${DOC}`, 'sheet', 'feishu', 'acme'],
		[`https://acme.feishu.cn/base/${DOC}?table=tblX&view=vewY`, 'bitable', 'feishu', 'acme'],
		[`https://acme.feishu.cn/file/${DOC}`, 'file', 'feishu', 'acme'],
		[`https://acme.feishu.cn/drive/folder/${DOC}`, 'folder', 'feishu', 'acme'],
		['https://acme.feishu.cn/minutes/obcnabcdefghijklmnop?t=0', 'minutes', 'feishu', 'acme'],
		[`https://acme.feishu.cn/mindnotes/${DOC}`, 'mindnote', 'feishu', 'acme'],
		[`https://acme.feishu.cn/slides/${DOC}`, 'slides', 'feishu', 'acme'],
		[`https://acme.feishu.cn/board/${DOC}`, 'whiteboard', 'feishu', 'acme'],
		['https://acme.feishu.cn/docs/doccnAbCdEfGhIjKlMnOp', 'doc', 'feishu', 'acme'],
		[`https://acme.larksuite.com/docx/${DOC}`, 'docx', 'lark', 'acme'],
		[`https://acme.larkoffice.com/wiki/${DOC}`, 'wiki', undefined, 'acme'],
		[`https://my.feishu.cn/docx/${DOC}`, 'docx', 'feishu', undefined],
		['https://acme.feishu.cn/wiki/settings/7123456789012345678', 'wiki_space', 'feishu', 'acme'],
		[`HTTPS://ACME.FEISHU.CN/docx/${DOC}`, 'docx', 'feishu', 'acme'],
	])('%s → %s', (input, kind, brand, tenant) => {
		const ref = parseFeishuRef(input);
		expect(ref).toMatchObject({ kind, source: 'url', supported: true });
		expect(ref.brand).toBe(brand);
		expect(ref.tenant).toBe(tenant);
		if (kind !== 'minutes' && kind !== 'doc' && kind !== 'wiki_space') expect(ref.token).toBe(DOC);
	});

	it('keeps safe sub-object hints from the query and hash', () => {
		expect(parseFeishuRef(`https://acme.feishu.cn/sheets/${DOC}?sheet=a1B2c3#gid`).extra).toEqual({
			sheet: 'a1B2c3',
			anchor: 'gid',
		});
		expect(parseFeishuRef(`https://acme.feishu.cn/base/${DOC}?table=tblX&view=vewY`).extra).toEqual({
			table: 'tblX',
			view: 'vewY',
		});
		// A hint is a whole identifier or nothing: never cut down to a prefix, never a flag or markup.
		expect(parseFeishuRef(`https://acme.feishu.cn/docx/${DOC}?block_id=--help&sheet=%3Cx%3E`).extra).toBeUndefined();
		expect(parseFeishuRef(`https://acme.feishu.cn/docx/${DOC}?block_id=blkA%20B`).extra).toBeUndefined();
		expect(parseFeishuRef(`https://acme.feishu.cn/sheets/${DOC}?sheet=abc12)`).extra).toBeUndefined();
	});

	it.each([
		[`https://acme.feishu.cn/docx/${DOC}/`, 'one trailing slash'],
		[`https://acme.feishu.cn/docx/%41${DOC.slice(1)}`, 'an encoded letter'],
		[`https://acme.feishu.cn/docx/${'A'.repeat(64)}`, 'the longest token'],
	])('accepts %s (%s)', (input) => {
		expect(parseFeishuRef(input)).toMatchObject({ kind: 'docx', supported: true });
	});

	it.each([
		// The token segment must be whole: no prefix of it is taken.
		[`https://acme.feishu.cn/docx/${DOC}%2Fother`, 'an encoded slash'],
		[`https://acme.feishu.cn/docx/${DOC}%5Cother`, 'an encoded backslash'],
		[`https://acme.feishu.cn/docx/${DOC}%00`, 'an encoded control character'],
		[`https://acme.feishu.cn/docx/${'A'.repeat(65)}`, 'a token over 64 characters'],
		[`https://acme.feishu.cn/docx/${DOC})`, 'trailing punctuation'],
		[`https://acme.feishu.cn/docx/${DOC}](`, 'trailing Markdown'],
		[`https://acme.feishu.cn/docx/${DOC}，ok`, 'trailing text'],
		[`https://acme.feishu.cn/docx/${DOC}%22%3E`, 'trailing encoded markup'],
		[`https://acme.feishu.cn/docx/${DOC}%zz`, 'a bad escape'],
		// Nothing may follow the token, and the path must be as written.
		[`https://acme.feishu.cn/docx/${DOC}/other`, 'a trailing segment'],
		[`https://acme.feishu.cn/drive/folder/${DOC}/x`, 'a segment after a folder'],
		['https://acme.feishu.cn/wiki/settings/7123456789012345678/x', 'a segment after a space'],
		[`https://acme.feishu.cn/docx/${DOC}//`, 'two trailing slashes'],
		[`https://acme.feishu.cn/docx//${DOC}`, 'a double slash'],
		[`https://acme.feishu.cn//docx/${DOC}`, 'a leading double slash'],
		[`https://acme.feishu.cn/docx/./${DOC}`, 'a dot segment'],
		[`https://acme.feishu.cn/sheets/../docx/${DOC}`, 'a dot-dot segment'],
		[`https://acme.feishu.cn/sheets/%2e%2e/docx/${DOC}`, 'an encoded dot-dot segment'],
		[`https://acme.feishu.cn/docx/%2E/${DOC}`, 'an encoded dot segment'],
		[`https://acme.feishu.cn/docx\\${DOC}`, 'a backslash'],
		[`https://acme.feishu.cn/docx/AbCd\tEfGhIjKl`, 'a tab the parser would drop'],
		[`https:///acme.feishu.cn/docx/${DOC}`, 'an extra slash before the host'],
		[`${A}/chat%2Fopen?openChatId=${OC}`, 'an encoded slash in an applink path'],
	])('refuses %s (%s)', (input) => {
		const ref = parseFeishuRef(input);
		expect(ref.supported).toBe(false);
		expect(ref.token).toBeUndefined();
	});

	it.each([
		['https://example.com/docx/abc', 'Only HTTPS links on official'],
		[`https://feishu.cn.evil.test/docx/${DOC}`, 'Only HTTPS links on official'],
		[`https://evilfeishu.cn/docx/${DOC}`, 'Only HTTPS links on official'],
		[`http://acme.feishu.cn/docx/${DOC}`, 'Only HTTPS links on official'],
		[`https://user:pass@acme.feishu.cn/docx/${DOC}`, 'Only HTTPS links on official'],
		[`https://acme.feishu.cn:8443/docx/${DOC}`, 'Only HTTPS links on official'],
		[`https://ac_me.feishu.cn/docx/${DOC}`, 'Only HTTPS links on official'],
		['https://acme.feishu.cn/docx/short', 'has no valid token'],
		['https://acme.feishu.cn/okr/user/x', 'Unsupported Feishu link path'],
		['https://acme.feishu.cn/wiki/settings/abc', 'no valid space ID'],
		['https://%zz', 'Invalid URL'],
	])('refuses %s', (input, hint) => {
		const ref = parseFeishuRef(input);
		expect(ref).toMatchObject({ kind: 'unknown', supported: false });
		expect(ref.hint).toContain(hint);
		expect(ref.token).toBeUndefined();
	});

	it.each([
		[`https://acme.feishu.cn/record/${DOC}`, 'base_share'],
		[`https://acme.feishu.cn/share/base/form/${DOC}`, 'base_share'],
		['https://open.feishu.cn/open-apis/bot/v2/hook/abc', 'bot_webhook'],
	])('recognizes %s as unsupported %s', (input, kind) => {
		const ref = parseFeishuRef(input);
		expect(ref).toMatchObject({ kind, supported: false });
		expect(ref.hint).toBeTruthy();
		expect(ref.token).toBeUndefined();
	});
});

describe('parseFeishuRef: applinks', () => {
	it('reports a copied message link as unsupported, with a hint and no token', () => {
		const ref = parseFeishuRef(`${A}/message/link/open?token=Amn%2B3r9IgIvOatiEUO2CS%2FE%3D`);
		expect(ref).toMatchObject({ kind: 'message_link', source: 'applink', supported: false });
		expect(ref.hint).toContain('om_ message ID');
		expect(ref.token).toBeUndefined();
	});

	it('maps chat, message and thread applinks to IDs', () => {
		expect(parseFeishuRef(`${A}/chat/open?chatId=${OC}&messageId=${OM}`)).toMatchObject({
			kind: 'message',
			token: OM,
			extra: { chat: OC },
		});
		expect(parseFeishuRef(`${A}/chat/open?openChatId=${OC}&position=12`)).toMatchObject({
			kind: 'chat',
			token: OC,
			extra: { position: '12' },
			brand: 'feishu',
		});
		expect(parseFeishuRef(`${A}/message/open?message_id=${OM}`)).toMatchObject({ kind: 'message', token: OM });
		expect(parseFeishuRef(`${A}/thread/open?open_chat_id=${OC}&open_thread_id=omt_1a2b3c4d5e6f7`)).toMatchObject({
			kind: 'thread',
			token: 'omt_1a2b3c4d5e6f7',
			extra: { chat: OC },
		});
		expect(parseFeishuRef(`https://applink.larksuite.com/client/chat/open?openChatId=${OC}`).brand).toBe('lark');
	});

	it('unwraps one level of document applink and refuses malformed ones', () => {
		const inner = encodeURIComponent(`https://acme.feishu.cn/docx/${DOC}`);
		expect(parseFeishuRef(`${A}/docs/open?url=${inner}`)).toMatchObject({
			kind: 'docx',
			token: DOC,
			source: 'applink',
		});
		const nested = encodeURIComponent(`${A}/docs/open?url=${inner}`);
		expect(parseFeishuRef(`${A}/docs/open?url=${nested}`).kind).toBe('unknown');
		expect(parseFeishuRef(`${A}/docs/open?url=${encodeURIComponent('https://example.com/docx/x')}`).kind).toBe(
			'unknown',
		);
		for (const link of [`${A}/chat/open?chatId=nope`, `${A}/foo/open`, `${A}/message/open`])
			expect(parseFeishuRef(link)).toMatchObject({ kind: 'unknown', supported: false });
		expect(parseFeishuRef(`${A}/chat/chatter/add_by_link?link_token=x`).kind).toBe('chat_share_link');
	});
});

describe('parseFeishuRef: bare values', () => {
	it.each([
		[OM, 'message', false],
		[OC, 'chat', false],
		['omt_1a2b3c4d5e6f7', 'thread', false],
		['ou_0123456789abcdef', 'user', false],
		['on_0123456789abcdef', 'user', false],
		['od-0123456789abcdef', 'department', false],
		['cli_a1b2c3d4e5f6', 'app', false],
		['doxcnAbCdEfGhIjKlMnOp', 'docx', false],
		['shtcnAbCdEfGhIjKlMnOp', 'sheet', false],
		['7123456789012345678', 'wiki_space', true],
		[DOC, 'token', true],
		[`  ${OC}  `, 'chat', false],
	])('%s → %s', (input, kind, inferred) => {
		const ref = parseFeishuRef(input);
		expect(ref).toMatchObject({ kind, supported: true, token: input.trim() });
		expect(Boolean(ref.inferred)).toBe(inferred);
		expect(ref.brand).toBeUndefined();
	});

	it('marks anything else unknown and tells links from bare values', () => {
		expect(parseFeishuRef('not a token!')).toMatchObject({ kind: 'unknown', supported: false });
		expect(parseFeishuRef('oc_')).toMatchObject({ kind: 'unknown' });
		expect(isFeishuLink(`https://acme.feishu.cn/docx/${DOC}`)).toBe(true);
		expect(isFeishuLink(OC)).toBe(false);
		expect(feishuHost('ACME.feishu.cn')).toEqual({ brand: 'feishu', tenant: 'acme' });
		expect(feishuHost('a.b.feishu.cn')).toEqual({ brand: 'feishu' });
		expect(feishuHost('feishu.cn.evil')).toBeUndefined();
	});

	it('names a brand mismatch with a fixed message', () => {
		expect(feishuBrandMismatch('lark', 'feishu')).toBe(
			'The link is a Lark link, but the selected service uses Feishu; select a Lark service',
		);
		expect(feishuBrandMismatch('feishu', 'feishu')).toBeUndefined();
		expect(feishuBrandMismatch(undefined, 'lark')).toBeUndefined();
	});
});
