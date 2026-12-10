/** Media fixtures for the message flow and CLI tests. */

/** A minimal mp4: `ftyp`, then `moov` holding a version 0 `mvhd` with `timescale` and `duration`. */
export function mp4(timescale: number, duration: number): Uint8Array {
	const box = (type: string, payload: Uint8Array) => {
		const out = new Uint8Array(8 + payload.byteLength);
		new DataView(out.buffer).setUint32(0, out.byteLength);
		out.set(new TextEncoder().encode(type), 4);
		out.set(payload, 8);
		return out;
	};
	const mvhd = new Uint8Array(100);
	new DataView(mvhd.buffer).setUint32(12, timescale);
	new DataView(mvhd.buffer).setUint32(16, duration);
	const ftyp = box('ftyp', new TextEncoder().encode('isom\0\0\0\0'));
	const moov = box('moov', box('mvhd', mvhd));
	const out = new Uint8Array(ftyp.byteLength + moov.byteLength);
	out.set(ftyp);
	out.set(moov, ftyp.byteLength);
	return out;
}

/**
 * A minimal Ogg Opus stream: an `OpusHead` header with `preSkip`, then a page header whose granule position is
 * `samples` (48 kHz).
 */
export function ogg(samples: number, preSkip = 0): Uint8Array {
	const head = new Uint8Array(19);
	head.set(new TextEncoder().encode('OpusHead'));
	head[8] = 1;
	new DataView(head.buffer).setUint16(10, preSkip, true);
	const page = new Uint8Array(27);
	page.set(new TextEncoder().encode('OggS'));
	new DataView(page.buffer).setBigUint64(6, BigInt(samples), true);
	const out = new Uint8Array(head.byteLength + page.byteLength);
	out.set(head);
	out.set(page, head.byteLength);
	return out;
}
