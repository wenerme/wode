import { FeishuOpenApiError } from './errors';
import type { FeishuCallRequest, FeishuUploadContent } from './types';

/** Bounded readers for response bodies, and checked request bytes. */

const MAX_JSON_BYTES = 8 * 1024 * 1024;

export async function readBounded(response: Response, maxBytes: number, signal?: AbortSignal): Promise<Uint8Array> {
	const declared = Number(response.headers.get('content-length'));
	if (Number.isFinite(declared) && declared > maxBytes) {
		await response.body?.cancel().catch(() => undefined);
		throw new FeishuOpenApiError('Feishu response exceeds size limit');
	}
	if (!response.body) {
		const bytes = new Uint8Array(await response.arrayBuffer());
		if (bytes.byteLength > maxBytes) throw new FeishuOpenApiError('Feishu response exceeds size limit');
		return bytes;
	}
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		for (;;) {
			signal?.throwIfAborted();
			const { done, value } = await reader.read();
			if (done) break;
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel().catch(() => undefined);
				throw new FeishuOpenApiError('Feishu response exceeds size limit');
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}
	const result = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		result.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return result;
}

/** Marks a non-empty body that is not valid JSON, so callers can tell it apart from an empty body. */
export const INVALID_JSON: unique symbol = Symbol('invalid-json');

export async function readFeishuResponseJson(response: Response, signal?: AbortSignal): Promise<unknown> {
	const text = new TextDecoder().decode(await readBounded(response, MAX_JSON_BYTES, signal));
	if (!text.trim()) return undefined;
	try {
		return JSON.parse(text);
	} catch {
		return INVALID_JSON;
	}
}

/** Only a base name is kept; path separators and control characters are removed. */
export function parseContentDispositionFilename(header: string | null | undefined): string | undefined {
	if (!header) return undefined;
	let name: string | undefined;
	const extended = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/u.exec(header);
	if (extended) {
		try {
			name = decodeURIComponent(extended[1].trim());
		} catch {
			name = undefined;
		}
	}
	if (!name) name = /filename\s*=\s*"([^"]*)"/u.exec(header)?.[1] ?? /filename\s*=\s*([^;\s]+)/u.exec(header)?.[1];
	if (!name) return undefined;
	const base = name.split(/[\\/]/u).pop() ?? '';
	const clean = base
		.replace(/[\u0000-\u001f\u007f]/gu, '')
		.trim()
		.slice(0, 255);
	return clean && clean !== '.' && clean !== '..' ? clean : undefined;
}

/**
 * A multipart body from ordered parts. With real bytes it is `FormData`; when any binary part is only a
 * size (a dry run), the parts are kept as a description that only a preview client accepts.
 */
export function feishuMultipart(
	parts: readonly (readonly [
		string,
		string | { content: FeishuUploadContent; label: string; maxBytes: number; filename?: string },
	])[],
): Pick<FeishuCallRequest, 'form' | 'formPreview'> {
	const sized = parts.some(([, part]) => typeof part !== 'string' && !(part.content instanceof Uint8Array));
	if (sized) {
		return {
			formPreview: parts.map(([name, part]) => {
				if (typeof part === 'string') return [name, part] as const;
				const size = part.content instanceof Uint8Array ? part.content.byteLength : part.content.size;
				if (!Number.isSafeInteger(size) || size < 1)
					throw new FeishuOpenApiError(`Feishu ${part.label} must not be empty`);
				if (size > part.maxBytes) throw new FeishuOpenApiError(`Feishu ${part.label} exceeds size limit`);
				return [name, { size }] as const;
			}),
		};
	}
	const form = new FormData();
	for (const [name, part] of parts) {
		if (typeof part === 'string') form.append(name, part);
		else form.append(name, new Blob([bytesOf(part.content as Uint8Array, part.label, part.maxBytes)]), part.filename);
	}
	return { form };
}

export function bytesOf(value: Uint8Array, label: string, maxBytes: number): Uint8Array<ArrayBuffer> {
	if (!(value instanceof Uint8Array) || value.byteLength === 0)
		throw new FeishuOpenApiError(`Feishu ${label} must not be empty`);
	if (value.byteLength > maxBytes) throw new FeishuOpenApiError(`Feishu ${label} exceeds size limit`);
	// Copy into a plain ArrayBuffer-backed view so Blob accepts it in every runtime.
	return new Uint8Array(value);
}
