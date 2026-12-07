import { describe, expect, it } from 'vitest';
import { decodeFeishuWsFrame, encodeFeishuWsFrame, type FeishuWsFrame, FeishuWsProtoError } from './proto';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

describe('feishu ws pbbp2.Frame protobuf codec', () => {
	it('round-trips a full frame including 64-bit SeqID/LogID, negative int32, UTF-8 headers and payload', () => {
		const payload = encoder.encode('{"schema":"2.0","event":{"text":"你好世界"}}');
		const input = {
			seqId: 0xffff_ffff_ffff_fffen,
			logId: 9_876_543_210_123_456_789n,
			service: -42,
			method: 1,
			headers: [
				{ key: 'type', value: 'event' },
				{ key: 'message_id', value: 'msg_你好_123' },
				{ key: 'sum', value: '1' },
				{ key: 'seq', value: '0' },
			],
			payloadEncoding: 'utf8',
			payloadType: 'application/json',
			payload,
			logIdNew: 'log-new-abc',
		};

		const wire = encodeFeishuWsFrame(input);
		const decoded = decodeFeishuWsFrame(wire);

		expect(decoded).toEqual<FeishuWsFrame>({
			seqId: 0xffff_ffff_ffff_fffen,
			logId: 9_876_543_210_123_456_789n,
			service: -42,
			method: 1,
			headers: input.headers,
			payloadEncoding: 'utf8',
			payloadType: 'application/json',
			payload,
			logIdNew: 'log-new-abc',
		});
		expect(decoder.decode(decoded.payload)).toBe('{"schema":"2.0","event":{"text":"你好世界"}}');
	});

	it('matches exact protobuf wire tags for pbbp2.Frame and pbbp2.Header', () => {
		// Control ping frame: SeqID=0 (tag 8), LogID=0 (tag 16), service=7 (tag 24), method=0 (tag 32),
		// headers=[{ key: "type" (tag 10), value: "ping" (tag 18) }] (tag 42).
		const wire = encodeFeishuWsFrame({
			seqId: 0,
			logId: 0,
			service: 7,
			method: 0,
			headers: [{ key: 'type', value: 'ping' }],
		});
		const expected = Uint8Array.from([
			8,
			0, // field 1: SeqID = 0
			16,
			0, // field 2: LogID = 0
			24,
			7, // field 3: service = 7
			32,
			0, // field 4: method = 0
			42,
			12, // field 5: Header (len 12)
			10,
			4,
			0x74,
			0x79,
			0x70,
			0x65, // Header.key = "type"
			18,
			4,
			0x70,
			0x69,
			0x6e,
			0x67, // Header.value = "ping"
		]);
		expect(wire).toEqual(expected);
		expect(decodeFeishuWsFrame(expected)).toEqual({
			seqId: 0n,
			logId: 0n,
			service: 7,
			method: 0,
			headers: [{ key: 'type', value: 'ping' }],
		});
	});

	it('skips unknown forward-compatible fields across valid wire types', () => {
		const base = encodeFeishuWsFrame({ seqId: 1, logId: 2, service: 3, method: 0 });
		const unknownFields = Uint8Array.from([
			(10 << 3) | 0,
			127, // field 10 varint
			(11 << 3) | 1,
			1,
			2,
			3,
			4,
			5,
			6,
			7,
			8, // field 11 64-bit
			(12 << 3) | 2,
			2,
			0x61,
			0x62, // field 12 length-delimited
			(13 << 3) | 5,
			1,
			2,
			3,
			4, // field 13 32-bit
		]);
		const combined = new Uint8Array(base.length + unknownFields.length);
		combined.set(base, 0);
		combined.set(unknownFields, base.length);
		expect(decodeFeishuWsFrame(combined)).toEqual({
			seqId: 1n,
			logId: 2n,
			service: 3,
			method: 0,
			headers: [],
		});
	});

	it('rejects malformed frames, missing required fields, bad wire types and invalid UTF-8', () => {
		// Empty buffer -> missing required fields
		expect(() => decodeFeishuWsFrame(new Uint8Array())).toThrow(FeishuWsProtoError);
		// Missing method
		expect(() => decodeFeishuWsFrame(Uint8Array.from([8, 1, 16, 2, 24, 3]))).toThrow(FeishuWsProtoError);
		// Truncated varint
		expect(() => decodeFeishuWsFrame(Uint8Array.from([8, 0x80]))).toThrow(FeishuWsProtoError);
		// Varint > 64-bit (10th byte > 1)
		expect(() =>
			decodeFeishuWsFrame(Uint8Array.from([8, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x02])),
		).toThrow(FeishuWsProtoError);
		// Wrong wire type for SeqID (length-delimited instead of varint)
		expect(() => decodeFeishuWsFrame(Uint8Array.from([10, 1, 0]))).toThrow(FeishuWsProtoError);
		// Deprecated group wire type (3)
		expect(() => decodeFeishuWsFrame(Uint8Array.from([(10 << 3) | 3]))).toThrow(FeishuWsProtoError);
		// Field number 0
		expect(() => decodeFeishuWsFrame(Uint8Array.from([0, 1]))).toThrow(FeishuWsProtoError);
		// Truncated payload
		expect(() => decodeFeishuWsFrame(Uint8Array.from([8, 0, 16, 0, 24, 0, 32, 0, 66, 10, 1, 2]))).toThrow(
			FeishuWsProtoError,
		);
		// Header missing value
		expect(() => decodeFeishuWsFrame(Uint8Array.from([8, 0, 16, 0, 24, 0, 32, 0, 42, 3, 10, 1, 0x61]))).toThrow(
			FeishuWsProtoError,
		);
		// Invalid UTF-8 in LogIDNew
		expect(() => decodeFeishuWsFrame(Uint8Array.from([8, 0, 16, 0, 24, 0, 32, 0, 74, 2, 0xff, 0xfe]))).toThrow(
			FeishuWsProtoError,
		);
	});

	it('enforces DoS bounds on frame size, payload size, header count and field count', () => {
		const valid = encodeFeishuWsFrame({
			seqId: 1,
			logId: 2,
			service: 3,
			method: 1,
			headers: [
				{ key: 'a', value: '1' },
				{ key: 'b', value: '2' },
			],
			payload: new Uint8Array(64),
		});

		expect(() => decodeFeishuWsFrame(valid, { maxFrameBytes: 16 })).toThrow(FeishuWsProtoError);
		expect(() => decodeFeishuWsFrame(valid, { maxPayloadBytes: 32 })).toThrow(FeishuWsProtoError);
		expect(() => decodeFeishuWsFrame(valid, { maxHeaders: 1 })).toThrow(FeishuWsProtoError);
		expect(() => decodeFeishuWsFrame(valid, { maxFields: 5 })).toThrow(FeishuWsProtoError);
		expect(() =>
			encodeFeishuWsFrame(
				{ seqId: 0, logId: 0, service: 1, method: 1, payload: new Uint8Array(64) },
				{ maxPayloadBytes: 32 },
			),
		).toThrow(FeishuWsProtoError);
		expect(() => encodeFeishuWsFrame({ seqId: -1, logId: 0, service: 1, method: 1 })).toThrow(FeishuWsProtoError);
		expect(() => encodeFeishuWsFrame({ seqId: 0, logId: 0, service: 2_147_483_648, method: 1 })).toThrow(
			FeishuWsProtoError,
		);
	});
});
