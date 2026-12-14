import { describe, expect, it } from 'vitest';
import { decodeTelegramBotDownloadFile, decodeTelegramBotSendDocument, decodeTelegramBotSendPhoto, encodeTelegramBotDownloadFile, encodeTelegramBotSendDocument, encodeTelegramBotSendPhoto } from './transport';

describe('Telegram Bot binary transport projection', () => {
	it('round-trips native photo and document uploads', () => {
		const photo = { chatId: 1, photo: { bytes: new Uint8Array([0, 1, 254, 255]), filename: 'photo.jpg', contentType: 'image/jpeg' } };
		expect(decodeTelegramBotSendPhoto(encodeTelegramBotSendPhoto(photo))).toEqual(photo);
		const document = { chatId: 1, document: { bytes: new Uint8Array([3, 4, 5]), filename: 'doc.bin' } };
		expect(decodeTelegramBotSendDocument(encodeTelegramBotSendDocument(document))).toEqual(document);
	});

	it('round-trips bounded download output and rejects mismatched Base64 lengths', () => {
		const output = { bytes: new Uint8Array([1, 2, 3]), byteLength: 3, filePath: 'docs/a.bin', contentType: 'application/octet-stream' };
		expect(decodeTelegramBotDownloadFile(encodeTelegramBotDownloadFile(output))).toEqual(output);
		expect(() => encodeTelegramBotDownloadFile({ bytes: new Uint8Array([1]), byteLength: 2, filePath: 'docs/a.bin' })).toThrow('Invalid Telegram Bot file response');
		expect(() => decodeTelegramBotDownloadFile({ base64: 'AQI=', byteLength: 3, filePath: 'docs/a.bin' })).toThrow('Invalid Telegram Bot file response');
	});

	it('round-trips MiB payloads without overflowing the regular expression stack', () => {
		const bytes = new Uint8Array(1024 * 1024).fill(255);
		const wire = encodeTelegramBotSendDocument({ chatId: 1, document: { bytes, filename: 'large.bin' } });
		const native = decodeTelegramBotSendDocument(wire);
		expect(typeof native.document).toBe('object');
		if (typeof native.document !== 'string') expect(native.document.bytes).toEqual(bytes);
	});
});
