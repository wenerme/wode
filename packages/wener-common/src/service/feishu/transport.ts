import { z } from 'zod';
import { FeishuServiceError, FeishuServiceErrorCodes } from './errors';
import {
	FeishuDownloadMessageResourceOutputSchema,
	type FeishuDownloadMessageResourceWireOutput,
	FeishuDownloadMessageResourceWireOutputSchema,
	FeishuDownloadDriveFileOutputSchema,
	FeishuDownloadDriveFileWireOutputSchema,
	FeishuUploadFileInputSchema,
	type FeishuUploadFileWireInput,
	FeishuUploadFileWireInputSchema,
	FeishuUploadImageInputSchema,
	type FeishuUploadImageWireInput,
	FeishuUploadImageWireInputSchema,
	FeishuUploadDriveFileInputSchema,
	FeishuUploadDriveFilePartInputSchema,
	FeishuUploadDriveFilePartWireInputSchema,
	FeishuUploadDriveFileWireInputSchema,
	FeishuUploadDocxImageInputSchema,
	FeishuUploadDocxImageWireInputSchema,
	FeishuUploadDriveMediaInputSchema,
	FeishuUploadDriveMediaWireInputSchema,
	FeishuReplaceDriveFileInputSchema,
	FeishuReplaceDriveFileWireInputSchema,
} from './schema';

/** Browser-safe Base64; no Node Buffer and no spread over the whole payload. */
export function encodeFeishuBase64(bytes: Uint8Array): string {
	const parts: string[] = [];
	for (let i = 0; i < bytes.byteLength; i += 8192) parts.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
	return btoa(parts.join(''));
}

/** Strict decode: the round trip must reproduce the input, so lenient decoders cannot smuggle bytes. */
export function decodeFeishuBase64(value: string, byteLength: number): Uint8Array {
	const binary = atob(value);
	if (binary.length !== byteLength || btoa(binary) !== value) throw new TypeError('Invalid Base64 content');
	return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function invalid(label: string): FeishuServiceError {
	return new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, `Invalid Feishu ${label}`);
}

type Resource = z.output<typeof FeishuDownloadMessageResourceOutputSchema>;

// A dry run carries only `byteLength` and is the same on both sides of the transport; the preview variants
// of the schemas have no content field, so bytes cannot cross it.
export function encodeFeishuUploadImage(input: unknown): FeishuUploadImageWireInput {
	const parsed = FeishuUploadImageInputSchema.safeParse(input);
	if (!parsed.success) throw invalid('image upload');
	const value = parsed.data;
	const wire = FeishuUploadImageWireInputSchema.safeParse(
		'image' in value
			? (({ image, ...rest }) => ({ ...rest, imageBase64: encodeFeishuBase64(image), byteLength: image.byteLength }))(
					value,
				)
			: value,
	);
	if (!wire.success) throw invalid('image upload');
	return wire.data;
}

export function decodeFeishuUploadImage(input: unknown): z.output<typeof FeishuUploadImageInputSchema> {
	const parsed = FeishuUploadImageWireInputSchema.safeParse(input);
	if (!parsed.success) throw invalid('image upload');
	const value = parsed.data;
	if (!('imageBase64' in value)) return value;
	const { imageBase64, byteLength, ...rest } = value;
	try {
		return { ...rest, image: decodeFeishuBase64(imageBase64, byteLength) };
	} catch {
		throw invalid('image upload');
	}
}

export function encodeFeishuUploadFile(input: unknown): FeishuUploadFileWireInput {
	const parsed = FeishuUploadFileInputSchema.safeParse(input);
	if (!parsed.success) throw invalid('file upload');
	const value = parsed.data;
	const wire = FeishuUploadFileWireInputSchema.safeParse(
		'file' in value
			? (({ file, ...rest }) => ({ ...rest, fileBase64: encodeFeishuBase64(file), byteLength: file.byteLength }))(value)
			: value,
	);
	if (!wire.success) throw invalid('file upload');
	return wire.data;
}

export function decodeFeishuUploadFile(input: unknown): z.output<typeof FeishuUploadFileInputSchema> {
	const parsed = FeishuUploadFileWireInputSchema.safeParse(input);
	if (!parsed.success) throw invalid('file upload');
	const value = parsed.data;
	if (!('fileBase64' in value)) return value;
	const { fileBase64, byteLength, ...rest } = value;
	try {
		return { ...rest, file: decodeFeishuBase64(fileBase64, byteLength) };
	} catch {
		throw invalid('file upload');
	}
}

export function encodeFeishuUploadDriveFile(input: unknown): z.output<typeof FeishuUploadDriveFileWireInputSchema> {
	const parsed = FeishuUploadDriveFileInputSchema.safeParse(input);
	if (!parsed.success) throw invalid('Drive upload');
	const value = parsed.data;
	const wire = FeishuUploadDriveFileWireInputSchema.safeParse(
		'file' in value
			? (({ file, ...rest }) => ({ ...rest, fileBase64: encodeFeishuBase64(file), byteLength: file.byteLength }))(value)
			: value,
	);
	if (!wire.success) throw invalid('Drive upload');
	return wire.data;
}

export function decodeFeishuUploadDriveFile(input: unknown): z.output<typeof FeishuUploadDriveFileInputSchema> {
	const parsed = FeishuUploadDriveFileWireInputSchema.safeParse(input);
	if (!parsed.success) throw invalid('Drive upload');
	const value = parsed.data;
	if (!('fileBase64' in value)) return value;
	const { fileBase64, byteLength, ...rest } = value;
	try {
		return { ...rest, file: decodeFeishuBase64(fileBase64, byteLength) };
	} catch {
		throw invalid('Drive upload');
	}
}

export function encodeFeishuReplaceDriveFile(input: unknown): z.output<typeof FeishuReplaceDriveFileWireInputSchema> {
	const parsed = FeishuReplaceDriveFileInputSchema.safeParse(input);
	if (!parsed.success) throw invalid('Drive replacing upload');
	const value = parsed.data;
	const wire = FeishuReplaceDriveFileWireInputSchema.safeParse(
		'file' in value
			? (({ file, ...rest }) => ({ ...rest, fileBase64: encodeFeishuBase64(file), byteLength: file.byteLength }))(value)
			: value,
	);
	if (!wire.success) throw invalid('Drive replacing upload');
	return wire.data;
}

export function decodeFeishuReplaceDriveFile(input: unknown): z.output<typeof FeishuReplaceDriveFileInputSchema> {
	const parsed = FeishuReplaceDriveFileWireInputSchema.safeParse(input);
	if (!parsed.success) throw invalid('Drive replacing upload');
	const value = parsed.data;
	if (!('fileBase64' in value)) return value;
	const { fileBase64, byteLength, ...rest } = value;
	try {
		return { ...rest, file: decodeFeishuBase64(fileBase64, byteLength) };
	} catch {
		throw invalid('Drive replacing upload');
	}
}

export function encodeFeishuUploadDriveFilePart(
	input: unknown,
): z.output<typeof FeishuUploadDriveFilePartWireInputSchema> {
	const parsed = FeishuUploadDriveFilePartInputSchema.safeParse(input);
	if (!parsed.success) throw invalid('Drive upload part');
	const value = parsed.data;
	const wire = FeishuUploadDriveFilePartWireInputSchema.safeParse(
		'file' in value
			? (({ file, ...rest }) => ({ ...rest, fileBase64: encodeFeishuBase64(file), byteLength: file.byteLength }))(value)
			: value,
	);
	if (!wire.success) throw invalid('Drive upload part');
	return wire.data;
}

export function decodeFeishuUploadDriveFilePart(input: unknown): z.output<typeof FeishuUploadDriveFilePartInputSchema> {
	const parsed = FeishuUploadDriveFilePartWireInputSchema.safeParse(input);
	if (!parsed.success) throw invalid('Drive upload part');
	const value = parsed.data;
	if (!('fileBase64' in value)) return value;
	const { fileBase64, byteLength, ...rest } = value;
	try {
		return { ...rest, file: decodeFeishuBase64(fileBase64, byteLength) };
	} catch {
		throw invalid('Drive upload part');
	}
}

export function encodeFeishuUploadDocxImage(input: unknown): z.output<typeof FeishuUploadDocxImageWireInputSchema> {
	const parsed = FeishuUploadDocxImageInputSchema.safeParse(input);
	if (!parsed.success) throw invalid('Docx image upload');
	const value = parsed.data;
	const wire = FeishuUploadDocxImageWireInputSchema.safeParse(
		'file' in value
			? (({ file, ...rest }) => ({ ...rest, fileBase64: encodeFeishuBase64(file), byteLength: file.byteLength }))(value)
			: value,
	);
	if (!wire.success) throw invalid('Docx image upload');
	return wire.data;
}

export function decodeFeishuUploadDocxImage(input: unknown): z.output<typeof FeishuUploadDocxImageInputSchema> {
	const parsed = FeishuUploadDocxImageWireInputSchema.safeParse(input);
	if (!parsed.success) throw invalid('Docx image upload');
	const value = parsed.data;
	if (!('fileBase64' in value)) return value;
	const { fileBase64, byteLength, ...rest } = value;
	try {
		return { ...rest, file: decodeFeishuBase64(fileBase64, byteLength) };
	} catch {
		throw invalid('Docx image upload');
	}
}

export function encodeFeishuUploadDriveMedia(input: unknown): z.output<typeof FeishuUploadDriveMediaWireInputSchema> {
	const parsed = FeishuUploadDriveMediaInputSchema.safeParse(input);
	if (!parsed.success) throw invalid('Drive media upload');
	const value = parsed.data;
	const wire = FeishuUploadDriveMediaWireInputSchema.safeParse(
		'file' in value
			? (({ file, ...rest }) => ({ ...rest, fileBase64: encodeFeishuBase64(file), byteLength: file.byteLength }))(value)
			: value,
	);
	if (!wire.success) throw invalid('Drive media upload');
	return wire.data;
}

export function decodeFeishuUploadDriveMedia(input: unknown): z.output<typeof FeishuUploadDriveMediaInputSchema> {
	const parsed = FeishuUploadDriveMediaWireInputSchema.safeParse(input);
	if (!parsed.success) throw invalid('Drive media upload');
	const value = parsed.data;
	if (!('fileBase64' in value)) return value;
	const { fileBase64, byteLength, ...rest } = value;
	try {
		return { ...rest, file: decodeFeishuBase64(fileBase64, byteLength) };
	} catch {
		throw invalid('Drive media upload');
	}
}

export function encodeFeishuResource(resource: Resource, allowEmpty = false): FeishuDownloadMessageResourceWireOutput {
	const parsed = (
		allowEmpty ? FeishuDownloadDriveFileOutputSchema : FeishuDownloadMessageResourceOutputSchema
	).safeParse(resource);
	if (!parsed.success) throw invalid('resource');
	const { data, ...rest } = parsed.data;
	const wire = (
		allowEmpty ? FeishuDownloadDriveFileWireOutputSchema : FeishuDownloadMessageResourceWireOutputSchema
	).safeParse({ ...rest, contentBase64: encodeFeishuBase64(data), byteLength: data.byteLength });
	if (!wire.success) throw invalid('resource');
	return wire.data;
}

export function decodeFeishuResource(input: unknown, allowEmpty = false): Resource {
	const parsed = (
		allowEmpty ? FeishuDownloadDriveFileWireOutputSchema : FeishuDownloadMessageResourceWireOutputSchema
	).safeParse(input);
	if (!parsed.success) throw invalid('resource');
	const { contentBase64, byteLength, ...rest } = parsed.data;
	try {
		return { ...rest, data: decodeFeishuBase64(contentBase64, byteLength) };
	} catch {
		throw invalid('resource');
	}
}
