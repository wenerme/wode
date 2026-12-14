import { ArrayBuffers } from '@wener/utils';
import { z } from 'zod';
import {
	TelegramBotDownloadFileOutputSchema, TelegramBotDownloadFileWireOutputSchema, TelegramBotSendDocumentInputSchema,
	TelegramBotSendDocumentWireInputSchema, TelegramBotSendPhotoInputSchema, TelegramBotSendPhotoWireInputSchema,
	type TelegramBotDownloadFileOutput, type TelegramBotSendDocumentInput, type TelegramBotSendPhotoInput,
} from './TelegramBotServiceContract';

export function encodeTelegramBotBase64(bytes: Uint8Array): string {
	return ArrayBuffers.toString(bytes, 'base64');
}

export function decodeTelegramBotBase64(value: string, byteLength: number): Uint8Array {
	if (value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/u.test(value)) throw new TypeError('Invalid Telegram Bot Base64 content');
	const bytes = ArrayBuffers.fromBase64(value);
	if (bytes.byteLength !== byteLength || ArrayBuffers.toString(bytes, 'base64') !== value) throw new TypeError('Invalid Telegram Bot Base64 content');
	return bytes;
}

export function encodeTelegramBotSendPhoto(input: TelegramBotSendPhotoInput): z.output<typeof TelegramBotSendPhotoWireInputSchema> {
	const parsed = TelegramBotSendPhotoInputSchema.safeParse(input);
	if (!parsed.success) throw new TypeError('Invalid Telegram Bot photo input');
	const { photo, ...rest } = parsed.data;
	const wirePhoto = typeof photo === 'string' ? photo : { base64: encodeTelegramBotBase64(photo.bytes), byteLength: photo.bytes.byteLength, filename: photo.filename, ...(photo.contentType === undefined ? {} : { contentType: photo.contentType }) };
	const wire = TelegramBotSendPhotoWireInputSchema.safeParse({ ...rest, photo: wirePhoto });
	if (!wire.success) throw new TypeError('Invalid Telegram Bot photo input');
	return wire.data;
}

export function decodeTelegramBotSendPhoto(input: unknown): TelegramBotSendPhotoInput {
	const wire = TelegramBotSendPhotoWireInputSchema.safeParse(input);
	if (!wire.success) throw new TypeError('Invalid Telegram Bot photo input');
	const { photo, ...rest } = wire.data;
	if (typeof photo === 'string') return { ...rest, photo };
	try {
		return { ...rest, photo: { bytes: decodeTelegramBotBase64(photo.base64, photo.byteLength), filename: photo.filename, ...(photo.contentType === undefined ? {} : { contentType: photo.contentType }) } };
	} catch {
		throw new TypeError('Invalid Telegram Bot photo input');
	}
}

export function encodeTelegramBotSendDocument(input: TelegramBotSendDocumentInput): z.output<typeof TelegramBotSendDocumentWireInputSchema> {
	const parsed = TelegramBotSendDocumentInputSchema.safeParse(input);
	if (!parsed.success) throw new TypeError('Invalid Telegram Bot document input');
	const { document, ...rest } = parsed.data;
	const wireDocument = typeof document === 'string' ? document : { base64: encodeTelegramBotBase64(document.bytes), byteLength: document.bytes.byteLength, filename: document.filename, ...(document.contentType === undefined ? {} : { contentType: document.contentType }) };
	const wire = TelegramBotSendDocumentWireInputSchema.safeParse({ ...rest, document: wireDocument });
	if (!wire.success) throw new TypeError('Invalid Telegram Bot document input');
	return wire.data;
}

export function decodeTelegramBotSendDocument(input: unknown): TelegramBotSendDocumentInput {
	const wire = TelegramBotSendDocumentWireInputSchema.safeParse(input);
	if (!wire.success) throw new TypeError('Invalid Telegram Bot document input');
	const { document, ...rest } = wire.data;
	if (typeof document === 'string') return { ...rest, document };
	try {
		return { ...rest, document: { bytes: decodeTelegramBotBase64(document.base64, document.byteLength), filename: document.filename, ...(document.contentType === undefined ? {} : { contentType: document.contentType }) } };
	} catch {
		throw new TypeError('Invalid Telegram Bot document input');
	}
}

export function encodeTelegramBotDownloadFile(output: TelegramBotDownloadFileOutput): z.output<typeof TelegramBotDownloadFileWireOutputSchema> {
	const parsed = TelegramBotDownloadFileOutputSchema.safeParse(output);
	if (!parsed.success) throw new TypeError('Invalid Telegram Bot file response');
	const wire = TelegramBotDownloadFileWireOutputSchema.safeParse({
		base64: encodeTelegramBotBase64(parsed.data.bytes), byteLength: parsed.data.byteLength, filePath: parsed.data.filePath,
		...(parsed.data.contentType === undefined ? {} : { contentType: parsed.data.contentType }),
	});
	if (!wire.success) throw new TypeError('Invalid Telegram Bot file response');
	return wire.data;
}

export function decodeTelegramBotDownloadFile(input: unknown): TelegramBotDownloadFileOutput {
	const parsed = TelegramBotDownloadFileWireOutputSchema.safeParse(input);
	if (!parsed.success) throw new TypeError('Invalid Telegram Bot file response');
	try {
		return {
			bytes: decodeTelegramBotBase64(parsed.data.base64, parsed.data.byteLength), byteLength: parsed.data.byteLength,
			filePath: parsed.data.filePath, ...(parsed.data.contentType === undefined ? {} : { contentType: parsed.data.contentType }),
		};
	} catch {
		throw new TypeError('Invalid Telegram Bot file response');
	}
}
