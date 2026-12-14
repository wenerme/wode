import type { TerminalImageProtocol } from '@wener/common/cli/terminalCapabilities';
import { ArrayBuffers } from '@wener/utils';

export type { TerminalImageProtocol } from '@wener/common/cli/terminalCapabilities';
export type TerminalImageMimeType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
export type TerminalImageFallback = 'auto' | 'markdown' | 'describe' | 'none';
export interface ImageDimensions {
	widthPx: number;
	heightPx: number;
}
export type CellDimensions = ImageDimensions;
export interface TerminalImageInfo extends ImageDimensions {
	mimeType: TerminalImageMimeType;
	filename?: string;
}
export interface TerminalImage {
	data: Uint8Array;
	filename?: string;
}

function matches(data: Uint8Array, offset: number, signature: string) {
	for (let i = 0; i < signature.length; i++) {
		if (data[offset + i] !== signature.charCodeAt(i)) return false;
	}
	return true;
}

export function detectImageMimeType(data: Uint8Array): TerminalImageMimeType | null {
	if (matches(data, 0, '\x89PNG\r\n\x1a\n')) return 'image/png';
	if (matches(data, 0, '\xff\xd8\xff')) return 'image/jpeg';
	if (matches(data, 0, 'GIF87a') || matches(data, 0, 'GIF89a')) return 'image/gif';
	if (matches(data, 0, 'RIFF') && matches(data, 8, 'WEBP')) return 'image/webp';
	return null;
}

function dimensions(widthPx: number, heightPx: number): ImageDimensions | null {
	return widthPx > 0 && heightPx > 0 ? { widthPx, heightPx } : null;
}

function jpegDimensions(view: DataView) {
	let pos = 2;
	while (pos < view.byteLength) {
		if (view.getUint8(pos++) !== 0xff) return null;
		while (pos < view.byteLength && view.getUint8(pos) === 0xff) pos++;
		if (pos >= view.byteLength) return null;
		const marker = view.getUint8(pos++);
		if (marker === 0x01) continue; // TEM has no length field.
		if (marker === 0 || (marker >= 0xd0 && marker <= 0xda) || pos + 2 > view.byteLength) return null;
		const length = view.getUint16(pos);
		if (length < 2 || pos + length > view.byteLength) return null;
		if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
			if (length < 11 || length !== 8 + 3 * view.getUint8(pos + 7)) return null;
			return dimensions(view.getUint16(pos + 5), view.getUint16(pos + 3));
		}
		pos += length;
	}
	return null;
}

function webpDimensions(data: Uint8Array, view: DataView) {
	if (data.length < 20) return null;
	const end = 8 + view.getUint32(4, true);
	const length = view.getUint32(16, true);
	if (end > data.length || 20 + length + (length % 2) > end) return null;
	if (matches(data, 12, 'VP8 ')) {
		if (length < 10 || view.getUint8(20) & 1 || !matches(data, 23, '\x9d\x01\x2a')) return null;
		return dimensions(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
	}
	if (matches(data, 12, 'VP8L')) {
		if (length < 5 || data[20] !== 0x2f) return null;
		const bits = view.getUint32(21, true);
		if (bits >>> 29) return null;
		return dimensions(1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff));
	}
	if (matches(data, 12, 'VP8X') && length === 10) {
		const uint24 = (pos: number) => view.getUint16(pos, true) + (view.getUint8(pos + 2) << 16);
		const width = 1 + uint24(24);
		const height = 1 + uint24(27);
		return width * height <= 0xffffffff ? dimensions(width, height) : null;
	}
	return null;
}

/** Read container metadata without decoding pixels or checking payload integrity. */
export function detectImageDimensions(
	data: Uint8Array,
	mimeType?: TerminalImageMimeType | null,
): ImageDimensions | null {
	const mime = detectImageMimeType(data);
	if (mimeType && mimeType !== mime) return null;
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	switch (mime) {
		case 'image/png':
			if (data.length < 33 || view.getUint32(8) !== 13 || !matches(data, 12, 'IHDR')) return null;
			return dimensions(view.getInt32(16), view.getInt32(20));
		case 'image/jpeg':
			return jpegDimensions(view);
		case 'image/gif':
			return data.length >= 13 ? dimensions(view.getUint16(6, true), view.getUint16(8, true)) : null;
		case 'image/webp':
			return webpDimensions(data, view);
		default:
			return null;
	}
}

export function describeTerminalImage(data: Uint8Array, filename?: string): TerminalImageInfo | null {
	const mimeType = detectImageMimeType(data);
	const size = mimeType && detectImageDimensions(data, mimeType);
	return mimeType && size ? { ...size, mimeType, ...(filename === undefined ? {} : { filename }) } : null;
}

const defaultCell = { widthPx: 9, heightPx: 18 };
// Keep numeric protocol parameters representable even for pathological aspect ratios.
const maxCells = 65535;
function cellLimit(value: number) {
	return Number.isFinite(value) ? Math.max(1, Math.min(maxCells, Math.floor(value))) : 1;
}
function validSize({ widthPx, heightPx }: ImageDimensions) {
	return Number.isFinite(widthPx) && widthPx > 0 && Number.isFinite(heightPx) && heightPx > 0;
}

export function calculateImageCellSize(
	image: ImageDimensions,
	maxWidthCells: number,
	maxHeightCells?: number,
	cell: CellDimensions = defaultCell,
	options: { upscale?: boolean } = {},
) {
	const width = cellLimit(maxWidthCells);
	const height = cellLimit(maxHeightCells ?? maxCells);
	const naturalWidth = image.widthPx / cell.widthPx;
	const naturalHeight = image.heightPx / cell.heightPx;
	if (!validSize({ widthPx: naturalWidth, heightPx: naturalHeight }) || !validSize(cell))
		return { columns: 1, rows: 1 };
	const scale = Math.min(width / naturalWidth, height / naturalHeight, options.upscale ? Infinity : 1);
	return {
		columns: Math.min(width, cellLimit(Math.ceil(naturalWidth * scale))),
		rows: Math.min(height, cellLimit(Math.ceil(naturalHeight * scale))),
	};
}

export function renderTerminalImage(
	data: Uint8Array,
	info: ImageDimensions & { mimeType: TerminalImageMimeType },
	options: {
		protocol: TerminalImageProtocol;
		maxWidthCells?: number;
		maxHeightCells?: number;
		upscale?: boolean;
		cellDimensions?: CellDimensions;
		maxBytes?: number;
		maxPixels?: number;
	},
) {
	const {
		protocol,
		maxWidthCells = 80,
		maxHeightCells,
		cellDimensions,
		maxBytes = 16 * 1024 * 1024,
		maxPixels = 16_000_000,
	} = options;
	if (!(maxBytes >= 0) || data.byteLength > maxBytes || !(maxPixels >= 0)) return null;
	const actual = detectImageDimensions(data, info.mimeType);
	if (
		!actual ||
		actual.widthPx * actual.heightPx > maxPixels ||
		info.mimeType !== detectImageMimeType(data) ||
		info.widthPx !== actual.widthPx ||
		info.heightPx !== actual.heightPx
	)
		return null;
	if (protocol !== 'iterm2' && !(protocol === 'kitty' && info.mimeType === 'image/png')) return null;
	const { columns, rows } = calculateImageCellSize(info, maxWidthCells, maxHeightCells, cellDimensions, options);
	const buffer =
		data.buffer instanceof ArrayBuffer && data.byteLength === data.buffer.byteLength
			? data.buffer
			: new Uint8Array(data).buffer;
	const payload = ArrayBuffers.toBase64(buffer);
	let sequence: string;
	if (protocol === 'kitty') {
		const chunks: string[] = [];
		// Default cursor movement leaves the cursor after the block. The host supplies the line break.
		for (let pos = 0; pos < payload.length; pos += 4096) {
			const params = pos === 0 ? `a=T,f=100,q=2,c=${columns},r=${rows},` : '';
			chunks.push(`\x1b_G${params}m=${pos + 4096 < payload.length ? 1 : 0};${payload.slice(pos, pos + 4096)}\x1b\\`);
		}
		sequence = chunks.join('');
	} else {
		sequence = `\x1b]1337;File=inline=1;width=${columns};height=${rows};preserveAspectRatio=1:${payload}\x07`;
	}
	return { sequence, rows, columns, protocol };
}

function clean(text: string) {
	return text.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
}

export function formatTerminalImageFallback(
	info: {
		href: string;
		alt?: string;
		title?: string;
		filename?: string;
		mimeType?: string;
		dimensions?: ImageDimensions;
	},
	style: TerminalImageFallback = 'auto',
) {
	if (style === 'none') return '';
	let alt = clean(info.alt ?? '');
	if (style === 'describe' || (style === 'auto' && !alt.trim())) {
		const size = info.dimensions;
		const details = [
			info.filename,
			info.mimeType,
			size && validSize(size) && `${size.widthPx}x${size.heightPx}`,
		].filter(Boolean);
		if (details.length) alt = `${alt || 'Image'}: ${clean(details.join(' '))}`;
		else if (style === 'describe') alt ||= 'Image';
	}
	alt = alt.replace(/[\\\[\]]/g, '\\$&');
	let href = clean(info.href).trim();
	if (!/^[a-z]:[\\/]/i.test(href) && /^[a-z][a-z\d+.\-]*:/i.test(href) && !/^(?:https?|file):/i.test(href)) href = '';
	href = href.replace(/[\s<>"()\\]/g, (char) =>
		char === '(' ? '%28' : char === ')' ? '%29' : encodeURIComponent(char),
	);
	const title = info.title ? ` "${clean(info.title).replace(/["\\]/g, '\\$&')}"` : '';
	return `![${alt}](${href}${title})`;
}
