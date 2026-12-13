import { describe, expect, it } from 'vitest';
import {
	calculateImageCellSize,
	describeTerminalImage,
	detectImageDimensions,
	detectImageMimeType,
	formatTerminalImageFallback,
	renderTerminalImage,
	type TerminalImageMimeType,
} from './terminal-image';

function bytes(...parts: (string | number[])[]) {
	return Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? Array.from(p, (c) => c.charCodeAt(0)) : p)));
}

// Real 1x1 RGBA IHDR including its CRC. Other fixtures stop at the metadata boundary.
const png = bytes(
	'\x89PNG\r\n\x1a\n',
	[0, 0, 0, 13],
	'IHDR',
	[0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137],
);
function jpeg(marker: number) {
	return bytes([255, 216, 255, 224, 0, 5, 19, 255, 192, 255, 255, marker, 0, 11, 8, 1, 52, 1, 35, 1, 1, 17, 0]);
}
function webp(chunk: string, payload: number[]) {
	const pad = payload.length % 2 ? [0] : [];
	return bytes(
		'RIFF',
		[12 + payload.length + pad.length, 0, 0, 0],
		'WEBP',
		chunk,
		[payload.length, 0, 0, 0],
		payload,
		pad,
	);
}
const vp8 = webp('VP8 ', [16, 0, 0, 157, 1, 42, 35, 193, 52, 129]);
const vp8l = webp('VP8L', [47, 34, 193, 76, 16]);
const vp8x = webp('VP8X', [0, 0, 0, 0, 34, 1, 1, 51, 1, 0]);
const fixtures: [string, Uint8Array, TerminalImageMimeType, number, number][] = [
	['IHDR', png, 'image/png', 1, 1],
	...[0xc0, 0xc2, 0xc3].map((marker): [string, Uint8Array, 'image/jpeg', number, number] => [
		`SOF${marker - 0xc0}`,
		jpeg(marker),
		'image/jpeg',
		291,
		308,
	]),
	['GIF87a', bytes('GIF87a', [35, 1, 52, 1, 0, 0, 0]), 'image/gif', 291, 308],
	['GIF89a', bytes('GIF89a', [35, 1, 52, 1, 0, 0, 0]), 'image/gif', 291, 308],
	['VP8', vp8, 'image/webp', 291, 308],
	['VP8L', vp8l, 'image/webp', 291, 308],
	['VP8X', vp8x, 'image/webp', 65827, 308],
];

describe('image metadata', () => {
	it.each(fixtures)('%s reads exactly the supplied byte view', (_name, data, mime, widthPx, heightPx) => {
		const view = bytes([99], [...data], [99]).subarray(1, 1 + data.length);
		expect(detectImageMimeType(view)).toBe(mime);
		expect(describeTerminalImage(view, 'x')).toEqual({ mimeType: mime, widthPx, heightPx, filename: 'x' });
		for (let end = 0; end < data.length; end++) expect(detectImageDimensions(view.subarray(0, end))).toBeNull();
	});
	it('rejects corrupt length fields, magic, zero dimensions and contradictory hints', () => {
		function changed(data: Uint8Array, offset: number, value: number) {
			const copy = data.slice();
			copy[offset] = value;
			return copy;
		}
		for (const data of [
			changed(png, 7, 0),
			changed(png, 11, 12),
			changed(png, 15, 0),
			changed(png, 19, 0),
			changed(jpeg(192), 5, 1),
			changed(jpeg(192), 5, 255),
			changed(jpeg(192), 19, 2),
			jpeg(0xda),
			jpeg(0xd9),
			bytes('GIF89a', [0, 0, 1, 0, 0, 0, 0]),
			changed(vp8, 23, 0),
			changed(vp8, 20, 1),
			changed(vp8l, 20, 0),
			changed(vp8l, 24, 255),
			changed(vp8l, 4, 255),
			changed(vp8l, 4, 16),
			changed(vp8, 16, 9),
			changed(vp8x, 16, 9),
			changed(vp8l, 16, 4),
			webp('JUNK', []),
		])
			expect(describeTerminalImage(data)).toBeNull();
		expect(detectImageDimensions(png, 'image/gif')).toBeNull();
	});
});

it('fits with independent width and height limits, only upscaling on request', () => {
	const size = { widthPx: 90, heightPx: 90 };
	expect(calculateImageCellSize(size, 80)).toEqual({ columns: 10, rows: 5 });
	expect(calculateImageCellSize(size, 80, 2)).toEqual({ columns: 4, rows: 2 });
	expect(calculateImageCellSize(size, 5.9)).toEqual({ columns: 5, rows: 3 });
	expect(calculateImageCellSize(size, 20, undefined, { widthPx: 10, heightPx: 10 }, { upscale: true })).toEqual({
		columns: 20,
		rows: 20,
	});
	expect(calculateImageCellSize(size, NaN, -1)).toEqual({ columns: 1, rows: 1 });
	expect(calculateImageCellSize({ widthPx: 1, heightPx: Infinity }, 80)).toEqual({ columns: 1, rows: 1 });
});

it.each([33, 3072, 3073, 10000])('frames and round-trips a %i byte Kitty payload', (length) => {
	const data = new Uint8Array(length + 10).fill(151).subarray(3, length + 3);
	data.set(png);
	const result = renderTerminalImage(data, describeTerminalImage(data)!, { protocol: 'kitty' })!;
	expect(result).toMatchObject({ rows: 1, columns: 1, protocol: 'kitty' });
	const chunks = [...result.sequence.matchAll(/\x1b_G([^;]+);([\w+/=]+)\x1b\\/g)];
	expect(chunks.map(([chunk]) => chunk).join('')).toBe(result.sequence);
	expect(chunks.length).toBe(Math.ceil(length / 3072));
	for (const [i, chunk] of chunks.entries()) {
		expect(chunk[1]).toBe(`${i === 0 ? 'a=T,f=100,q=2,c=1,r=1,' : ''}m=${i === chunks.length - 1 ? 0 : 1}`);
		expect(chunk[2]!.length).toBeLessThanOrEqual(4096);
	}
	expect(bytes(atob(chunks.map((chunk) => chunk[2]).join('')))).toEqual(data);
});

it.each(fixtures)('%s round-trips over iTerm2 independent of color or filename', (_name, data, mimeType) => {
	const info = describeTerminalImage(data, 'file\x07name')!;
	const result = renderTerminalImage(data, info, {
		protocol: 'iterm2',
		maxWidthCells: 1,
		maxHeightCells: 1,
		maxPixels: Math.max(16_000_000, info.widthPx * info.heightPx),
	})!;
	expect(result.sequence).toBe(
		`\x1b]1337;File=inline=1;width=1;height=1;preserveAspectRatio=1:${btoa(String.fromCharCode(...data))}\x07`,
	);
	if (mimeType !== 'image/png') expect(renderTerminalImage(data, info, { protocol: 'kitty' })).toBeNull();
});

it('enforces default and custom byte and pixel limits in renderTerminalImage', () => {
	const vp8xInfo = describeTerminalImage(vp8x)!;
	expect(vp8xInfo.widthPx * vp8xInfo.heightPx).toBeGreaterThan(16_000_000);
	expect(renderTerminalImage(vp8x, vp8xInfo, { protocol: 'iterm2' })).toBeNull();
	expect(
		renderTerminalImage(vp8x, vp8xInfo, { protocol: 'iterm2', maxPixels: vp8xInfo.widthPx * vp8xInfo.heightPx }),
	).not.toBeNull();

	const pngInfo = describeTerminalImage(png)!;
	expect(renderTerminalImage(png, pngInfo, { protocol: 'kitty', maxBytes: png.byteLength - 1 })).toBeNull();
	expect(renderTerminalImage(png, pngInfo, { protocol: 'kitty', maxBytes: png.byteLength })).not.toBeNull();

	const oversized = new Uint8Array(16 * 1024 * 1024 + 1);
	oversized.set(png);
	expect(renderTerminalImage(oversized, pngInfo, { protocol: 'kitty' })).toBeNull();
});

it('keeps Markdown alt and title, enriching only when requested or anonymous', () => {
	const info = {
		alt: 'cat',
		href: 'cat.png',
		title: 'A "cat"',
		filename: 'cat.png',
		dimensions: { widthPx: 24, heightPx: 48 },
	};
	expect(formatTerminalImageFallback(info)).toBe('![cat](cat.png "A \\"cat\\"")');
	expect(formatTerminalImageFallback(info, 'describe')).toContain('![cat: cat.png 24x48]');
	expect(formatTerminalImageFallback({ ...info, alt: '' })).toContain('![Image: cat.png 24x48]');
	expect(formatTerminalImageFallback({ ...info, alt: '' }, 'markdown')).toContain('![](cat.png');
	expect(formatTerminalImageFallback(info, 'none')).toBe('');
	expect(formatTerminalImageFallback({ alt: ']\x07', href: 'javascript:bad' })).toBe('![\\] ]()');
	expect(formatTerminalImageFallback({ href: 'a (b).png' })).toBe('![](a%20%28b%29.png)');
});
