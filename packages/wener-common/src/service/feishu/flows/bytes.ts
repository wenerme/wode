/**
 * A byte source a flow reads in slices, the shape of the CLI host's `openBytes` handle: a Node host passes its ranged
 * file reader, a backend a Buffer, Blob or object-store reader. `size` and `version` are the state when it was opened;
 * a source whose size or version changes while a flow reads it stops the flow.
 */
export interface FeishuByteSource {
	readonly size: number;
	/** An opaque marker of the content state; equal markers mean no change was seen. Absent when it cannot tell. */
	readonly version?: string;
	/** `length` bytes from `offset`; fewer only where the content ends (it may have shrunk). */
	read(offset: number, length: number, options?: { signal?: AbortSignal }): Promise<Uint8Array>;
	/** The current state, reading no content; a source without it is taken as unchanging. */
	stat?(options?: { signal?: AbortSignal }): Promise<FeishuByteSourceState>;
	close?(): Promise<void>;
}

export interface FeishuByteSourceState {
	readonly size: number;
	readonly version?: string;
}

/** Whether two states are one version of the content. */
export const feishuSameBytes = (a: FeishuByteSourceState, b: FeishuByteSourceState) =>
	a.size === b.size && a.version === b.version;

/** Bytes held in memory as a source (a backend's Buffer or a decoded upload). */
export function feishuByteSource(data: Uint8Array): FeishuByteSource {
	return {
		size: data.byteLength,
		read: async (offset, length) => data.subarray(offset, Math.min(data.byteLength, offset + length)),
	};
}

/** The whole source, read at once; a short read (the content shrank) is answered as read. */
export const feishuReadBytes = (source: FeishuByteSource, signal?: AbortSignal) =>
	source.read(0, source.size, { signal });
