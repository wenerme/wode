import { Inflate } from 'pako';
import { check, MaxWordDocumentBytes } from './types';

const MiB = 1024 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
function validSegment(s: string) {
	const decoded = decodeURIComponent(s);
	return decoded && decoded !== '.' && decoded !== '..' && !/[\\/:%?#\u0000-\u001f\u007f]/.test(decoded);
}

export function partKey(path: string) {
	return decodeURIComponent(path).toLowerCase();
}

export function resolvePart(source: string, target: string) {
	const parts = target.startsWith('/') ? [] : source.split('/').slice(0, -1);
	for (const segment of target.replace(/^\//, '').split('/')) {
		if (segment === '.') continue;
		if (segment === '..') check(parts.pop());
		else {
			check(validSegment(segment));
			parts.push(decodeURIComponent(segment));
		}
	}
	check(parts.length);
	return parts.join('/').toLowerCase();
}

function entryLimit(key: string, image: boolean) {
	if (image) return 16 * MiB;
	if (key === '[content_types].xml' || key.endsWith('.rels')) return MiB;
	return 8 * MiB;
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
	for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
	return n >>> 0;
});

// Index only the ZIP32 member ranges; no file is extracted to disk. Bound both the declared
// size and the actual decompressor output before exposing any bytes to the XML parser.
export function openArchive(data: Uint8Array, signal?: AbortSignal) {
	check(data.length >= 22 && data.length <= MaxWordDocumentBytes);
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const u16 = (i: number) => view.getUint16(i, true);
	const u32 = (i: number) => view.getUint32(i, true);
	const minEnd = Math.max(0, data.length - 65557);
	let end = data.length - 22;
	while (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== data.length) check(--end >= minEnd);
	const count = u16(end + 10);
	check(count > 0 && count <= 4096 && u16(end + 8) === count && u32(end + 4) === 0);
	check(end < 20 || u32(end - 20) !== 0x07064b50);
	let pos = u32(end + 16);
	const central = pos;
	check(pos + u32(end + 12) === end);
	const entries = new Map<string, { size: number; crc: number; start: number; end: number; method: number }>();
	const names = new Set<string>();
	const ranges: Array<[number, number]> = [];
	for (let i = 0; i < count; i++) {
		check(pos + 46 <= end && u32(pos) === 0x02014b50 && u16(pos + 34) === 0);
		const packed = u32(pos + 20),
			size = u32(pos + 24),
			local = u32(pos + 42);
		const method = u16(pos + 10),
			flags = u16(pos + 8),
			nameLen = u16(pos + 28);
		check(
			size !== 0xffffffff &&
				packed !== 0xffffffff &&
				!(flags & 1) &&
				(method === 8 || (method === 0 && packed === size)),
		);
		check(pos + 46 + nameLen + u16(pos + 30) + u16(pos + 32) <= end);
		const name = decoder.decode(data.subarray(pos + 46, pos + 46 + nameLen));
		const path = name.replace(/\/$/, '');
		check(nameLen <= 2048 && path.split('/').every(validSegment));
		const key = partKey(path);
		check(!names.has(key));
		names.add(key);
		check(local + 30 <= central && u32(local) === 0x04034b50 && u16(local + 8) === method && u16(local + 6) === flags);
		check(nameLen === u16(local + 26) && decoder.decode(data.subarray(local + 30, local + 30 + nameLen)) === name);
		const start = local + 30 + nameLen + u16(local + 28);
		const localEnd = start + packed;
		check(localEnd <= central);
		ranges.push([local, localEnd]);
		if (!(flags & 8)) check(u32(local + 18) === packed && u32(local + 22) === size);
		if (!name.endsWith('/')) entries.set(key, { size, crc: u32(pos + 16), start, end: localEnd, method });
		pos += 46 + nameLen + u16(pos + 30) + u16(pos + 32);
	}
	check(pos === end);
	ranges.sort((a, b) => a[0] - b[0]);
	for (let i = 1; i < ranges.length; i++) check(ranges[i - 1][1] <= ranges[i][0]);
	let total = 0,
		images = 0;
	return {
		has: (name: string) => entries.has(name.toLowerCase()),
		read(names: Iterable<string>, image = false) {
			const requested = [...names];
			const selected = new Set(requested.map((name) => name.toLowerCase()));
			let projectedTotal = total;
			let projectedImages = images;
			for (const key of selected) {
				const entry = entries.get(key);
				const limit = entryLimit(key, image);
				check(entry && entry.size <= limit);
				projectedTotal += entry.size;
				if (image) projectedImages += entry.size;
				check(projectedTotal <= 64 * MiB && projectedImages <= 16 * MiB);
			}
			signal?.throwIfAborted();
			const byKey = new Map<string, Uint8Array>();
			for (const key of selected) {
				signal?.throwIfAborted();
				const entry = entries.get(key)!;
				const limit = entryLimit(key, image);
				const packed = data.subarray(entry.start, entry.end);
				let bytes: Uint8Array;
				if (entry.method === 0) {
					total += packed.byteLength;
					if (image) images += packed.byteLength;
					check(total <= 64 * MiB && images <= 16 * MiB);
					bytes = new Uint8Array(packed);
				} else {
					const chunks: Uint8Array[] = [];
					const inflate = new Inflate({ raw: true, chunkSize: 64 * 1024 });
					let offset = 0;
					inflate.onData = (chunk) => {
						signal?.throwIfAborted();
						offset += chunk.byteLength;
						total += chunk.byteLength;
						if (image) images += chunk.byteLength;
						check(offset <= entry.size && offset <= limit && total <= 64 * MiB && images <= 16 * MiB);
						chunks.push(chunk.slice());
					};
					check(inflate.push(packed, true) && !inflate.err && inflate.ended && offset === entry.size);
					if (chunks.length === 1) bytes = chunks[0];
					else {
						bytes = new Uint8Array(offset);
						let writePos = 0;
						for (const chunk of chunks) {
							bytes.set(chunk, writePos);
							writePos += chunk.byteLength;
						}
					}
				}
				let crc = -1;
				for (const b of bytes) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8);
				check(~crc >>> 0 === entry.crc);
				byKey.set(key, bytes);
			}
			const result: Record<string, Uint8Array> = Object.create(null);
			for (const name of requested) result[name] = byKey.get(name.toLowerCase())!;
			return result;
		},
	};
}
