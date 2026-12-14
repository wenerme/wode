import { describe, expect, it } from 'vitest';
import {
	buildEml,
	buildEmlBase64Url,
	decodeBase64,
	decodeBase64Url,
	decodeFeishuMailBody,
	decodeQuotedPrintable,
	decodeRfc2047,
	decodeTextBytes,
	encodeBase64,
	encodeBase64Url,
	encodeRfc2047,
	formatMailAddress,
	htmlToPlainText,
	isValidMailAddress,
	parseMailAddress,
	parseMailAddressList,
	parseMimeHeaderParams,
	parseMimeMessage,
	utf8Encode,
} from './index';

describe('Feishu mail MIME encoding', () => {
	it('round-trips standard base64 and base64url (padded and unpadded)', () => {
		const sample = utf8Encode('飞书邮件测试 🚀 +/?=&');
		const b64 = encodeBase64(sample);
		const b64url = encodeBase64Url(sample, true);
		const b64urlRaw = encodeBase64Url(sample, false);

		expect(b64url).not.toMatch(/[+/]/u);
		expect(b64urlRaw).not.toContain('=');
		expect(decodeBase64(b64)).toEqual(sample);
		expect(decodeBase64Url(b64url)).toEqual(sample);
		expect(decodeBase64Url(b64urlRaw)).toEqual(sample);
		expect(decodeFeishuMailBody(b64urlRaw)).toBe('飞书邮件测试 🚀 +/?=&');
	});

	it('decodes quoted-printable with soft line breaks and hex escapes', () => {
		const qp = 'Hello =E4=B8=96=E7=95=8C=\r\n! 100=25 done=0A';
		const decoded = decodeTextBytes(decodeQuotedPrintable(qp), 'utf-8');
		expect(decoded).toBe('Hello 世界! 100% done\n');
	});

	it('decodes RFC 2047 B and Q encoded-words including split UTF-8 sequences', () => {
		// Adjacent B-encoded words with linear whitespace between them
		expect(decodeRfc2047('=?UTF-8?B?5ZCI5ZCM?= =?UTF-8?B?5a6h5om5?=')).toBe('合同审批');
		// Split multi-byte UTF-8 character across two B-encoded words
		const bytes = utf8Encode('中文标题');
		const part1 = encodeBase64(bytes.slice(0, 4));
		const part2 = encodeBase64(bytes.slice(4));
		expect(decodeRfc2047(`=?UTF-8?B?${part1}?= =?UTF-8?B?${part2}?=`)).toBe('中文标题');
		// Q-encoding with underscores as spaces
		expect(decodeRfc2047('Re: =?UTF-8?Q?Hello_=E4=B8=96=E7=95=8C?= (urgent)')).toBe('Re: Hello 世界 (urgent)');
		// Pure ASCII passes through encodeRfc2047 untouched
		expect(encodeRfc2047('Plain ASCII Subject')).toBe('Plain ASCII Subject');
		expect(decodeRfc2047(encodeRfc2047('飞书周报 2026'))).toBe('飞书周报 2026');
	});

	it('parses addresses, quoted display names and RFC 2231 MIME parameters', () => {
		expect(isValidMailAddress('alice@example.com')).toBe(true);
		expect(isValidMailAddress('bad address')).toBe(false);
		expect(isValidMailAddress('a@b')).toBe(false);

		const list = parseMailAddressList(
			'"Doe, Jane" <jane@example.com>, =?UTF-8?B?5byg5LiJ?= <zhang@example.com>, bob@example.com',
		);
		expect(list).toEqual([
			{ name: 'Doe, Jane', address: 'jane@example.com' },
			{ name: '张三', address: 'zhang@example.com' },
			{ address: 'bob@example.com' },
		]);
		expect(formatMailAddress({ name: '张三', address: 'zhang@example.com' })).toBe(
			'=?UTF-8?B?5byg5LiJ?= <zhang@example.com>',
		);

		const disp = parseMimeHeaderParams("attachment; filename*=UTF-8''%E5%90%88%E5%90%8C%20v1.pdf");
		expect(disp.value).toBe('attachment');
		expect(disp.params.filename).toBe('合同 v1.pdf');
	});
});

describe('Feishu mail MIME builder & parser', () => {
	it('builds a golden Lark-compatible EML and round-trips multipart/mixed + related + alternative', () => {
		let seq = 0;
		const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
		const pdf = utf8Encode('%PDF-1.4\nhello');

		const emlBytes = buildEml({
			from: { name: '张三', address: 'alice@example.com' },
			to: [{ name: 'Bob', address: 'bob@example.com' }, 'carol@example.com'],
			cc: ['dave@example.com'],
			bcc: ['secret@example.com'],
			subject: '周报：Q4 进展',
			date: new Date('2026-03-10T08:00:00Z'),
			messageId: 'msg-fixed-1@woctl.feishu',
			inReplyTo: '<orig-1@example.com>',
			references: '<root@example.com> <orig-1@example.com>',
			lmsReplyToMessageId: 'om_internal_123',
			text: '你好 Bob，详见正文。',
			html: '<p>你好 <b>Bob</b>，<img src="cid:logo1"></p>',
			inlines: [{ filename: 'logo.png', contentType: 'image/png', contentId: 'logo1', content: png }],
			attachments: [{ filename: '报告.pdf', contentType: 'application/pdf', content: pdf }],
			boundaryGenerator: () => `b-${++seq}`,
		});

		const raw = new TextDecoder().decode(emlBytes);
		// Lark API requirement: LF line endings only, no CRLF
		expect(raw).not.toContain('\r\n');
		expect(raw).toContain('Subject: =?UTF-8?B?');
		expect(raw).toContain('In-Reply-To: <orig-1@example.com>');
		expect(raw).toContain('X-LMS-Reply-To-Message-Id: om_internal_123');
		expect(raw).toContain('References: <root@example.com> <orig-1@example.com>');
		expect(raw).toContain('Content-Type: multipart/mixed; boundary=b-1');
		expect(raw).toContain('Content-Type: multipart/related; boundary=b-2');
		expect(raw).toContain('Content-Type: multipart/alternative; boundary=b-3');
		expect(raw).toContain('Content-Transfer-Encoding: base64');

		const b64url = buildEmlBase64Url({
			from: 'alice@example.com',
			to: ['bob@example.com'],
			subject: 'Hello',
			text: 'Plain ASCII body',
			date: new Date('2026-03-10T08:00:00Z'),
			messageId: 'm1@woctl.feishu',
		});
		expect(b64url).not.toMatch(/[+/]/u);
		const decodedAscii = new TextDecoder().decode(decodeBase64Url(b64url));
		expect(decodedAscii).toContain('Content-Transfer-Encoding: 7bit');

		// Round-trip parse
		const parsed = parseMimeMessage(emlBytes);
		expect(parsed.subject).toBe('周报：Q4 进展');
		expect(parsed.from).toEqual([{ name: '张三', address: 'alice@example.com' }]);
		expect(parsed.to).toEqual([{ name: 'Bob', address: 'bob@example.com' }, { address: 'carol@example.com' }]);
		expect(parsed.cc).toEqual([{ address: 'dave@example.com' }]);
		expect(parsed.bcc).toEqual([{ address: 'secret@example.com' }]);
		expect(parsed.messageId).toBe('msg-fixed-1@woctl.feishu');
		expect(parsed.inReplyTo).toBe('orig-1@example.com');
		expect(parsed.references).toBe('<root@example.com> <orig-1@example.com>');
		expect(parsed.text).toBe('你好 Bob，详见正文。');
		expect(parsed.html).toBe('<p>你好 <b>Bob</b>，<img src="cid:logo1"></p>');
		expect(parsed.attachments).toHaveLength(2);
		expect(parsed.attachments[0]).toMatchObject({
			filename: 'logo.png',
			contentType: 'image/png',
			contentId: 'logo1',
			inline: true,
			size: png.byteLength,
		});
		expect(parsed.attachments[0]!.content).toEqual(png);
		expect(parsed.attachments[1]).toMatchObject({
			filename: '报告.pdf',
			contentType: 'application/pdf',
			inline: false,
			size: pdf.byteLength,
		});
		expect(parsed.attachments[1]!.content).toEqual(pdf);
	});

	it('parses quoted-printable and unfolded RFC 2822 headers and converts HTML to plain text', () => {
		const raw = [
			'From: Alice <alice@example.com>',
			'To: Bob <bob@example.com>',
			'Subject: =?UTF-8?Q?Weekly_Update?=',
			' =?UTF-8?Q?_-_Part_2?=',
			'MIME-Version: 1.0',
			'Content-Type: text/html; charset=utf-8',
			'Content-Transfer-Encoding: quoted-printable',
			'',
			'<style>p{color:red}</style><p>Hello &amp; welcome<br/>Line 2</p><script>alert(1)</script>',
		].join('\r\n');

		const parsed = parseMimeMessage(raw);
		expect(parsed.subject).toBe('Weekly Update - Part 2');
		expect(parsed.html).toContain('Hello &amp; welcome');
		expect(htmlToPlainText(parsed.html!)).toBe('Hello & welcome\nLine 2');
	});

	it('rejects header injection, Bidi spoofing, invalid recipients and oversized payloads', () => {
		expect(() =>
			buildEml({
				from: 'alice@example.com',
				to: ['bob@example.com'],
				subject: 'Bad\r\nBcc: attacker@evil.com',
				text: 'hi',
			}),
		).toThrow(/control character/u);

		expect(() =>
			buildEml({
				from: 'alice@example.com',
				to: ['bob@example.com'],
				subject: 'Spoof\u202Efdp.exe',
				text: 'hi',
			}),
		).toThrow(/unsafe Unicode/u);

		expect(() =>
			buildEml({
				from: 'alice@example.com',
				to: ['not-an-email'],
				subject: 'Hi',
				text: 'hi',
			}),
		).toThrow(/Invalid email address/u);

		expect(() =>
			buildEml({
				from: 'alice@example.com',
				subject: 'No recipient',
				text: 'hi',
			}),
		).toThrow(/At least one recipient/u);

		expect(() =>
			buildEml({
				from: 'alice@example.com',
				allowNoRecipients: true,
				subject: 'Draft ok',
				text: 'hi',
			}),
		).not.toThrow();

		expect(() =>
			buildEml({
				from: 'alice@example.com',
				to: ['bob@example.com'],
				subject: 'Too big',
				text: 'hi',
				attachments: [{ filename: 'big.bin', content: new Uint8Array(1024) }],
				maxAttachmentBytes: 512,
			}),
		).toThrow(/Total attachment size/u);

		expect(() =>
			buildEml({
				from: 'alice@example.com',
				to: ['bob@example.com'],
				subject: 'Too big EML',
				text: 'x'.repeat(2000),
				maxEmlBytes: 1024,
			}),
		).toThrow(/Encoded EML size/u);

		expect(() => parseMimeMessage('From: a@b.com\n\nhello', { maxBytes: 5 })).toThrow(/exceeds maximum limit/u);
		expect(() => parseMailAddress('evil@example.com\nBcc: x@y.com')).toThrow();
	});

	it('protects against deeply nested MIME bombs', () => {
		let body = 'Content-Type: text/plain\n\nleaf';
		for (let i = 0; i < 6; i++) {
			body = `Content-Type: multipart/mixed; boundary=b${i}\n\n--b${i}\n${body}\n--b${i}--`;
		}
		expect(() => parseMimeMessage(body, { maxDepth: 3 })).toThrow(/nesting depth/u);
		expect(parseMimeMessage(body, { maxDepth: 10 }).text).toBe('leaf');
	});

	it('preserves 8bit UTF-8 Chinese text and raw 0x80..0x9F bytes without latin1/windows-1252 corruption', () => {
		// "一" = E4 B8 80 (contains 0x80), "丁" = E4 B8 81 (0x81), "万" = E4 B8 87 (0x87), "你" = E4 BD A0
		const chineseBody = '你好，世界！一丁万测试 UTF-8 8bit 正文';
		const rawBinary = new Uint8Array([0x80, 0x81, 0x85, 0x8f, 0x90, 0x9f, 0x00, 0xff]);
		const enc = new TextEncoder();
		const head = enc.encode(
			[
				'From: alice@example.com',
				'To: bob@example.com',
				'Subject: 8bit Test',
				'MIME-Version: 1.0',
				'Content-Type: multipart/mixed; boundary="b8bit"',
				'',
				'--b8bit',
				'Content-Type: text/plain; charset=utf-8',
				'Content-Transfer-Encoding: 8bit',
				'',
				chineseBody,
				'--b8bit',
				'Content-Type: application/octet-stream; name="raw.bin"',
				'Content-Disposition: attachment; filename="raw.bin"',
				'Content-Transfer-Encoding: binary',
				'',
				'',
			].join('\r\n'),
		);
		const tail = enc.encode('\r\n--b8bit--\r\n');
		const fullBytes = new Uint8Array(head.byteLength + rawBinary.byteLength + tail.byteLength);
		fullBytes.set(head, 0);
		fullBytes.set(rawBinary, head.byteLength);
		fullBytes.set(tail, head.byteLength + rawBinary.byteLength);

		const parsedFromBytes = parseMimeMessage(fullBytes);
		expect(parsedFromBytes.text).toBe(chineseBody);
		expect(parsedFromBytes.attachments).toHaveLength(1);
		expect(parsedFromBytes.attachments[0]?.content).toEqual(rawBinary);

		// Also works for single-part 8bit UTF-8 Uint8Array and string
		const single = enc.encode(
			`From: alice@example.com\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n${chineseBody}`,
		);
		expect(parseMimeMessage(single).text).toBe(chineseBody);
		expect(parseMimeMessage(new TextDecoder().decode(single)).text).toBe(chineseBody);
	});

	it('rejects C1 controls in headers and Bidi/C1 controls in Content-ID, and enforces decoder maxBytes', () => {
		for (const bad of [
			'Bad\u0080ctrl',
			'Bad\u0085NEL',
			'Bad\u009Fctrl',
			'Bad\u200ELRM',
			'Bad\u200FRLM',
			'Bad\u061CALM',
		]) {
			expect(() =>
				buildEml({
					from: 'alice@example.com',
					to: ['bob@example.com'],
					subject: bad,
					text: 'hi',
				}),
			).toThrow(/unsafe Unicode or control character/u);
		}

		for (const badCid of ['img\u202E1', 'img\u20661', 'img\u200E1', 'img\u200F1', 'img\u00851']) {
			expect(() =>
				buildEml({
					from: 'alice@example.com',
					to: ['bob@example.com'],
					subject: 'Inline CID test',
					html: '<p>hi</p>',
					inlines: [{ filename: 'a.png', contentType: 'image/png', contentId: badCid, content: new Uint8Array([1]) }],
				}),
			).toThrow(/Invalid Content-ID/u);
		}

		expect(() => decodeBase64('QUJDREVGR0hJSktMTU5PUA==', { maxBytes: 4 })).toThrow(/exceeds maximum limit/u);
		expect(() => decodeQuotedPrintable('abcdefghij', false, 5)).toThrow(/exceeds maximum limit/u);
	});
});
