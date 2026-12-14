import { FeishuFileKeySchema } from '../schema';
import { FeishuFlowInputError } from './report';

/**
 * Pure helpers for rich message content, as lark-cli `shortcuts/im/helpers.go` does them: the duration of an mp4 video
 * or an Opus audio read from its bytes (sent with the upload, so the message shows its length), and the attachment
 * zone of a `post` message (`files: [{ key }]`, file or folder keys uploaded before). Browser-safe, no I/O.
 */

/** The longest duration an upload carries, in milliseconds (the upload contracts' bound). */
const MAX_DURATION_MS = 24 * 3600 * 1000;

/** At most this many attachments on one post (a local bound; Feishu documents none). */
export const FEISHU_POST_ATTACHMENTS_MAX = 100;

/**
 * The duration in milliseconds of an mp4 (`moov`/`mvhd` box, as lark-cli `parseMp4Duration`) or an Ogg Opus stream
 * (granule position of the last page at 48 kHz, less the `OpusHead` pre-skip); `undefined` when it cannot be read.
 */
export function feishuMediaDuration(bytes: Uint8Array, type: 'mp4' | 'opus'): number | undefined {
	const ms = type === 'mp4' ? mp4Duration(bytes) : oggOpusDuration(bytes);
	return ms !== undefined && ms > 0 && ms <= MAX_DURATION_MS ? ms : undefined;
}

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const fourcc = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));

/** The payload `[start, end)` of the first `type` box within `[from, to)`, or `undefined`. */
function mp4Box(bytes: Uint8Array, from: number, to: number, type: string): [number, number] | undefined {
	const data = view(bytes);
	let offset = from;
	while (offset + 8 <= to) {
		const size = data.getUint32(offset);
		let end: number;
		let start: number;
		if (size === 0) {
			end = to;
			start = offset + 8;
		} else if (size === 1) {
			if (offset + 16 > to) return undefined;
			const large = data.getBigUint64(offset + 8);
			if (large < 16n || large > BigInt(to - offset)) return undefined;
			end = offset + Number(large);
			start = offset + 16;
		} else {
			if (size < 8) return undefined;
			end = offset + size;
			start = offset + 8;
		}
		if (fourcc(bytes, offset + 4) === type) return [start, Math.min(end, to)];
		offset = end;
	}
	return undefined;
}

function mp4Duration(bytes: Uint8Array): number | undefined {
	const moov = mp4Box(bytes, 0, bytes.byteLength, 'moov');
	const mvhd = moov && mp4Box(bytes, moov[0], moov[1], 'mvhd');
	if (!mvhd) return undefined;
	const [start, end] = mvhd;
	const data = view(bytes);
	const version = bytes[start];
	let timescale: number;
	let duration: number;
	if (version === 0) {
		if (end - start < 20) return undefined;
		timescale = data.getUint32(start + 12);
		duration = data.getUint32(start + 16);
	} else {
		if (end - start < 32) return undefined;
		timescale = data.getUint32(start + 20);
		duration = Number(data.getBigUint64(start + 24));
	}
	if (!timescale || !duration) return undefined;
	return Math.round((duration / timescale) * 1000);
}

/**
 * The pre-skip of an Opus stream (samples to drop at the start), from its `OpusHead` header near the start, or
 * `undefined` when there is none: the stream is not Opus (an `.ogg` may hold Vorbis).
 */
function opusPreSkip(bytes: Uint8Array): number | undefined {
	const head = new TextEncoder().encode('OpusHead');
	const limit = Math.min(bytes.byteLength - 12, 512);
	for (let at = 0; at <= limit; at++)
		if (head.every((byte, index) => bytes[at + index] === byte)) return view(bytes).getUint16(at + 10, true);
	return undefined;
}

/** Whether the bytes are an Ogg Opus stream (an `OpusHead` header near the start). */
export function feishuIsOggOpus(bytes: Uint8Array): boolean {
	return opusPreSkip(bytes) !== undefined;
}

function oggOpusDuration(bytes: Uint8Array): number | undefined {
	// The last page header (`OggS`) holds the granule position: samples at 48 kHz, as a 64-bit little-endian number,
	// counting the pre-skip (lark-cli rounds the whole count up to seconds, so a 3 s voice showed as 4 s; live
	// 2026-11-28). The duration drops the pre-skip and keeps milliseconds.
	for (let at = bytes.byteLength - 4; at >= 0; at--) {
		if (bytes[at] !== 0x4f || fourcc(bytes, at) !== 'OggS') continue;
		if (at + 14 > bytes.byteLength) return undefined;
		const granule = view(bytes).getBigUint64(at + 6, true);
		if (granule === 0n || granule === 0xffffffffffffffffn) return undefined;
		const preSkip = opusPreSkip(bytes);
		if (preSkip === undefined) return undefined;
		return Math.round((Number(granule) - preSkip) / 48);
	}
	return undefined;
}

/** The empty post body an attachment-only message carries. */
const EMPTY_POST = { zh_cn: { content: [] } };

/** File or folder keys, checked and in order, once each. */
export function feishuAttachmentKeys(keys: readonly string[]): string[] {
	if (keys.length > FEISHU_POST_ATTACHMENTS_MAX)
		throw new FeishuFlowInputError(`A post takes at most ${FEISHU_POST_ATTACHMENTS_MAX} attachments`);
	for (const key of keys)
		if (!FeishuFileKeySchema.safeParse(key).success)
			throw new FeishuFlowInputError('An attachment must be an uploaded file or folder key (file_xxx)');
	return [...new Set(keys)];
}

/**
 * A post content (JSON text, or none for an empty body) with its attachment zone set to `keys`: `[]` clears it. A
 * content that already lists files is refused, so attachments are given in one place (as lark-cli does). An edit
 * without a `files` field keeps the message's attachments; `files: []` removes them (live 2026-11-28).
 */
export function feishuPostAttachments(content: string | undefined, keys: readonly string[]): string {
	const files = feishuAttachmentKeys(keys);
	let post: Record<string, unknown> = { ...EMPTY_POST };
	if (content !== undefined) {
		let parsed: unknown;
		try {
			parsed = JSON.parse(content);
		} catch {
			throw new FeishuFlowInputError('A post content must be a JSON object');
		}
		if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
			throw new FeishuFlowInputError('A post content must be a JSON object');
		post = parsed as Record<string, unknown>;
		if (Array.isArray(post.files) && post.files.length > 0)
			throw new FeishuFlowInputError('The post content already lists files; give the attachments in one place');
	}
	return JSON.stringify({ ...post, files: files.map((key) => ({ key })) });
}
