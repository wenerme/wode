/**
 * Browser-safe protobuf codec for Feishu/Lark WebSocket `pbbp2.Frame` and `pbbp2.Header`.
 *
 * Schema (from larksuite/node-sdk `ws-client/proto-buf/pbbp2`):
 *
 * message Header {
 *   required string key = 1;
 *   required string value = 2;
 * }
 *
 * message Frame {
 *   required uint64 SeqID = 1;
 *   required uint64 LogID = 2;
 *   required int32 service = 3;
 *   required int32 method = 4;
 *   repeated Header headers = 5;
 *   optional string payload_encoding = 6;
 *   optional string payload_type = 7;
 *   optional bytes payload = 8;
 *   optional string LogIDNew = 9;
 * }
 */

export const FEISHU_WS_MAX_FRAME_BYTES = 4 * 1024 * 1024;
export const FEISHU_WS_MAX_PAYLOAD_BYTES = 4 * 1024 * 1024;
export const FEISHU_WS_MAX_HEADERS = 256;
export const FEISHU_WS_MAX_HEADER_BYTES = 8 * 1024;
export const FEISHU_WS_MAX_STRING_BYTES = 8 * 1024;
export const FEISHU_WS_MAX_FIELDS = 1024;

const UINT64_MAX = 0xffff_ffff_ffff_ffffn;
const INT32_MIN = -2_147_483_648;
const INT32_MAX = 2_147_483_647;

const WIRE_VARINT = 0;
const WIRE_64BIT = 1;
const WIRE_LENGTH_DELIMITED = 2;
const WIRE_32BIT = 5;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

export interface FeishuWsHeader {
	key: string;
	value: string;
}

export interface FeishuWsFrame {
	seqId: bigint;
	logId: bigint;
	service: number;
	method: number;
	headers: FeishuWsHeader[];
	payloadEncoding?: string;
	payloadType?: string;
	payload?: Uint8Array;
	logIdNew?: string;
}

export interface FeishuWsFrameInput {
	seqId?: bigint | number;
	logId?: bigint | number;
	service: number;
	method: number;
	headers?: readonly FeishuWsHeader[];
	payloadEncoding?: string;
	payloadType?: string;
	payload?: Uint8Array;
	logIdNew?: string;
}

export interface FeishuWsProtoLimits {
	maxFrameBytes?: number;
	maxPayloadBytes?: number;
	maxHeaders?: number;
	maxHeaderBytes?: number;
	maxStringBytes?: number;
	maxFields?: number;
}

export class FeishuWsProtoError extends Error {
	override name = 'FeishuWsProtoError';
}

function toUint64(value: bigint | number | undefined, field: string): bigint {
	if (value === undefined) return 0n;
	if (typeof value === 'number') {
		if (!Number.isSafeInteger(value) || value < 0) {
			throw new FeishuWsProtoError(`Invalid uint64 for ${field}`);
		}
		return BigInt(value);
	}
	if (value < 0n || value > UINT64_MAX) {
		throw new FeishuWsProtoError(`Out-of-range uint64 for ${field}`);
	}
	return value;
}

function assertInt32(value: number, field: string): number {
	if (!Number.isInteger(value) || value < INT32_MIN || value > INT32_MAX) {
		throw new FeishuWsProtoError(`Invalid int32 for ${field}`);
	}
	return value;
}

function writeVarint(out: number[], value: bigint): void {
	let v = value;
	while (v >= 0x80n) {
		out.push(Number((v & 0x7fn) | 0x80n));
		v >>= 7n;
	}
	out.push(Number(v));
}

function writeTag(out: number[], fieldNumber: number, wireType: number): void {
	writeVarint(out, BigInt((fieldNumber << 3) | wireType));
}

function writeInt32(out: number[], value: number): void {
	if (value >= 0) {
		writeVarint(out, BigInt(value));
	} else {
		writeVarint(out, BigInt.asUintN(64, BigInt(value)));
	}
}

function writeBytes(out: number[], fieldNumber: number, data: Uint8Array): void {
	writeTag(out, fieldNumber, WIRE_LENGTH_DELIMITED);
	writeVarint(out, BigInt(data.byteLength));
	for (let i = 0; i < data.byteLength; i++) {
		out.push(data[i]!);
	}
}

function writeString(out: number[], fieldNumber: number, value: string, maxBytes: number, field: string): void {
	const encoded = textEncoder.encode(value);
	if (encoded.byteLength > maxBytes) {
		throw new FeishuWsProtoError(`Field ${field} exceeds byte limit`);
	}
	writeBytes(out, fieldNumber, encoded);
}

function encodeHeaderBytes(header: FeishuWsHeader, maxHeaderBytes: number): Uint8Array {
	if (typeof header.key !== 'string' || typeof header.value !== 'string') {
		throw new FeishuWsProtoError('Header key and value must be strings');
	}
	const out: number[] = [];
	writeString(out, 1, header.key, maxHeaderBytes, 'Header.key');
	writeString(out, 2, header.value, maxHeaderBytes, 'Header.value');
	if (out.length > maxHeaderBytes) {
		throw new FeishuWsProtoError('Encoded header exceeds byte limit');
	}
	return Uint8Array.from(out);
}

/** Encode a `pbbp2.Frame` into protobuf wire bytes. */
export function encodeFeishuWsFrame(frame: FeishuWsFrameInput, limits: FeishuWsProtoLimits = {}): Uint8Array {
	const maxFrameBytes = limits.maxFrameBytes ?? FEISHU_WS_MAX_FRAME_BYTES;
	const maxPayloadBytes = limits.maxPayloadBytes ?? FEISHU_WS_MAX_PAYLOAD_BYTES;
	const maxHeaders = limits.maxHeaders ?? FEISHU_WS_MAX_HEADERS;
	const maxHeaderBytes = limits.maxHeaderBytes ?? FEISHU_WS_MAX_HEADER_BYTES;
	const maxStringBytes = limits.maxStringBytes ?? FEISHU_WS_MAX_STRING_BYTES;

	const seqId = toUint64(frame.seqId, 'SeqID');
	const logId = toUint64(frame.logId, 'LogID');
	const service = assertInt32(frame.service, 'service');
	const method = assertInt32(frame.method, 'method');
	const headers = frame.headers ?? [];
	if (headers.length > maxHeaders) {
		throw new FeishuWsProtoError('Frame exceeds header count limit');
	}
	if (frame.payload && frame.payload.byteLength > maxPayloadBytes) {
		throw new FeishuWsProtoError('Frame payload exceeds byte limit');
	}

	const out: number[] = [];
	// Field 1: required uint64 SeqID
	writeTag(out, 1, WIRE_VARINT);
	writeVarint(out, seqId);
	// Field 2: required uint64 LogID
	writeTag(out, 2, WIRE_VARINT);
	writeVarint(out, logId);
	// Field 3: required int32 service
	writeTag(out, 3, WIRE_VARINT);
	writeInt32(out, service);
	// Field 4: required int32 method
	writeTag(out, 4, WIRE_VARINT);
	writeInt32(out, method);
	// Field 5: repeated Header headers
	for (const header of headers) {
		const encodedHeader = encodeHeaderBytes(header, maxHeaderBytes);
		writeBytes(out, 5, encodedHeader);
	}
	// Field 6: optional string payload_encoding
	if (frame.payloadEncoding !== undefined) {
		writeString(out, 6, frame.payloadEncoding, maxStringBytes, 'payload_encoding');
	}
	// Field 7: optional string payload_type
	if (frame.payloadType !== undefined) {
		writeString(out, 7, frame.payloadType, maxStringBytes, 'payload_type');
	}
	// Field 8: optional bytes payload
	if (frame.payload !== undefined) {
		writeBytes(out, 8, frame.payload);
	}
	// Field 9: optional string LogIDNew
	if (frame.logIdNew !== undefined) {
		writeString(out, 9, frame.logIdNew, maxStringBytes, 'LogIDNew');
	}

	if (out.length > maxFrameBytes) {
		throw new FeishuWsProtoError('Encoded frame exceeds byte limit');
	}
	return Uint8Array.from(out);
}

interface Reader {
	readonly bytes: Uint8Array;
	pos: number;
	fields: number;
	readonly maxFields: number;
}

function readVarint(reader: Reader, end: number): bigint {
	let result = 0n;
	let shift = 0n;
	for (let i = 0; i < 10; i++) {
		if (reader.pos >= end) {
			throw new FeishuWsProtoError('Truncated varint');
		}
		const byte = reader.bytes[reader.pos++]!;
		if (i === 9 && byte > 0x01) {
			throw new FeishuWsProtoError('Varint exceeds 64 bits');
		}
		result |= BigInt(byte & 0x7f) << shift;
		if ((byte & 0x80) === 0) {
			return result;
		}
		shift += 7n;
	}
	throw new FeishuWsProtoError('Varint too long');
}

function readUint32(reader: Reader, end: number, label: string): number {
	const value = readVarint(reader, end);
	if (value > 0xffff_ffffn) {
		throw new FeishuWsProtoError(`Invalid uint32 for ${label}`);
	}
	return Number(value);
}

function readLengthDelimited(reader: Reader, end: number, maxBytes: number, label: string): Uint8Array {
	const length = readUint32(reader, end, `${label} length`);
	if (length > maxBytes) {
		throw new FeishuWsProtoError(`${label} exceeds byte limit`);
	}
	if (reader.pos + length > end) {
		throw new FeishuWsProtoError(`Truncated ${label}`);
	}
	const slice = reader.bytes.subarray(reader.pos, reader.pos + length);
	reader.pos += length;
	return slice;
}

function decodeUtf8(slice: Uint8Array, label: string): string {
	try {
		return textDecoder.decode(slice);
	} catch {
		throw new FeishuWsProtoError(`Invalid UTF-8 in ${label}`);
	}
}

function skipField(reader: Reader, end: number, wireType: number): void {
	switch (wireType) {
		case WIRE_VARINT:
			readVarint(reader, end);
			return;
		case WIRE_64BIT:
			if (reader.pos + 8 > end) throw new FeishuWsProtoError('Truncated 64-bit field');
			reader.pos += 8;
			return;
		case WIRE_LENGTH_DELIMITED: {
			const length = readUint32(reader, end, 'skipped field length');
			if (reader.pos + length > end) throw new FeishuWsProtoError('Truncated length-delimited field');
			reader.pos += length;
			return;
		}
		case WIRE_32BIT:
			if (reader.pos + 4 > end) throw new FeishuWsProtoError('Truncated 32-bit field');
			reader.pos += 4;
			return;
		default:
			throw new FeishuWsProtoError(`Unsupported protobuf wire type ${wireType}`);
	}
}

function readTag(reader: Reader, end: number): { fieldNumber: number; wireType: number } {
	if (++reader.fields > reader.maxFields) {
		throw new FeishuWsProtoError('Frame exceeds field count limit');
	}
	const tag = readUint32(reader, end, 'tag');
	const fieldNumber = tag >>> 3;
	const wireType = tag & 0x07;
	if (fieldNumber === 0) {
		throw new FeishuWsProtoError('Invalid protobuf field number 0');
	}
	return { fieldNumber, wireType };
}

function decodeHeader(reader: Reader, end: number, maxHeaderBytes: number): FeishuWsHeader {
	let key: string | undefined;
	let value: string | undefined;
	while (reader.pos < end) {
		const { fieldNumber, wireType } = readTag(reader, end);
		switch (fieldNumber) {
			case 1:
				if (wireType !== WIRE_LENGTH_DELIMITED) throw new FeishuWsProtoError('Invalid wire type for Header.key');
				key = decodeUtf8(readLengthDelimited(reader, end, maxHeaderBytes, 'Header.key'), 'Header.key');
				break;
			case 2:
				if (wireType !== WIRE_LENGTH_DELIMITED) throw new FeishuWsProtoError('Invalid wire type for Header.value');
				value = decodeUtf8(readLengthDelimited(reader, end, maxHeaderBytes, 'Header.value'), 'Header.value');
				break;
			default:
				skipField(reader, end, wireType);
				break;
		}
	}
	if (key === undefined || value === undefined) {
		throw new FeishuWsProtoError('Header is missing required key or value');
	}
	return { key, value };
}

/** Decode a `pbbp2.Frame` from protobuf wire bytes with DoS limits. */
export function decodeFeishuWsFrame(bytes: Uint8Array, limits: FeishuWsProtoLimits = {}): FeishuWsFrame {
	const maxFrameBytes = limits.maxFrameBytes ?? FEISHU_WS_MAX_FRAME_BYTES;
	const maxPayloadBytes = limits.maxPayloadBytes ?? FEISHU_WS_MAX_PAYLOAD_BYTES;
	const maxHeaders = limits.maxHeaders ?? FEISHU_WS_MAX_HEADERS;
	const maxHeaderBytes = limits.maxHeaderBytes ?? FEISHU_WS_MAX_HEADER_BYTES;
	const maxStringBytes = limits.maxStringBytes ?? FEISHU_WS_MAX_STRING_BYTES;
	const maxFields = limits.maxFields ?? FEISHU_WS_MAX_FIELDS;

	if (bytes.byteLength > maxFrameBytes) {
		throw new FeishuWsProtoError('Frame exceeds byte limit');
	}

	const reader: Reader = { bytes, pos: 0, fields: 0, maxFields };
	const end = bytes.byteLength;

	let seqId: bigint | undefined;
	let logId: bigint | undefined;
	let service: number | undefined;
	let method: number | undefined;
	const headers: FeishuWsHeader[] = [];
	let payloadEncoding: string | undefined;
	let payloadType: string | undefined;
	let payload: Uint8Array | undefined;
	let logIdNew: string | undefined;

	while (reader.pos < end) {
		const { fieldNumber, wireType } = readTag(reader, end);
		switch (fieldNumber) {
			case 1:
				if (wireType !== WIRE_VARINT) throw new FeishuWsProtoError('Invalid wire type for SeqID');
				seqId = readVarint(reader, end);
				break;
			case 2:
				if (wireType !== WIRE_VARINT) throw new FeishuWsProtoError('Invalid wire type for LogID');
				logId = readVarint(reader, end);
				break;
			case 3:
				if (wireType !== WIRE_VARINT) throw new FeishuWsProtoError('Invalid wire type for service');
				service = Number(BigInt.asIntN(32, readVarint(reader, end)));
				break;
			case 4:
				if (wireType !== WIRE_VARINT) throw new FeishuWsProtoError('Invalid wire type for method');
				method = Number(BigInt.asIntN(32, readVarint(reader, end)));
				break;
			case 5: {
				if (wireType !== WIRE_LENGTH_DELIMITED) throw new FeishuWsProtoError('Invalid wire type for headers');
				if (headers.length >= maxHeaders) throw new FeishuWsProtoError('Frame exceeds header count limit');
				const length = readUint32(reader, end, 'Header length');
				if (length > maxHeaderBytes) throw new FeishuWsProtoError('Header exceeds byte limit');
				const headerEnd = reader.pos + length;
				if (headerEnd > end) throw new FeishuWsProtoError('Truncated Header');
				headers.push(decodeHeader(reader, headerEnd, maxHeaderBytes));
				break;
			}
			case 6:
				if (wireType !== WIRE_LENGTH_DELIMITED) throw new FeishuWsProtoError('Invalid wire type for payload_encoding');
				payloadEncoding = decodeUtf8(
					readLengthDelimited(reader, end, maxStringBytes, 'payload_encoding'),
					'payload_encoding',
				);
				break;
			case 7:
				if (wireType !== WIRE_LENGTH_DELIMITED) throw new FeishuWsProtoError('Invalid wire type for payload_type');
				payloadType = decodeUtf8(readLengthDelimited(reader, end, maxStringBytes, 'payload_type'), 'payload_type');
				break;
			case 8: {
				if (wireType !== WIRE_LENGTH_DELIMITED) throw new FeishuWsProtoError('Invalid wire type for payload');
				const slice = readLengthDelimited(reader, end, maxPayloadBytes, 'payload');
				payload = slice.slice();
				break;
			}
			case 9:
				if (wireType !== WIRE_LENGTH_DELIMITED) throw new FeishuWsProtoError('Invalid wire type for LogIDNew');
				logIdNew = decodeUtf8(readLengthDelimited(reader, end, maxStringBytes, 'LogIDNew'), 'LogIDNew');
				break;
			default:
				skipField(reader, end, wireType);
				break;
		}
	}

	if (seqId === undefined || logId === undefined || service === undefined || method === undefined) {
		throw new FeishuWsProtoError('Frame is missing required SeqID, LogID, service, or method');
	}

	return {
		seqId,
		logId,
		service,
		method,
		headers,
		...(payloadEncoding !== undefined ? { payloadEncoding } : {}),
		...(payloadType !== undefined ? { payloadType } : {}),
		...(payload !== undefined ? { payload } : {}),
		...(logIdNew !== undefined ? { logIdNew } : {}),
	};
}
