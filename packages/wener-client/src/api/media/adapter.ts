import type { z } from 'zod';
import { type MediaArtifact, MediaArtifactSchema } from './schema';

export class MediaRequestError extends TypeError {
	constructor(readonly field: string, reason: string) {
		super(`${field}: ${reason}`);
		this.name = 'MediaRequestError';
	}
}

export function reject(field: string, reason: string): never {
	throw new MediaRequestError(field, reason);
}

export function admit<T>(schema: z.ZodType<T>, value: unknown): T {
	const parsed = schema.safeParse(value);
	if (parsed.success) return parsed.data;
	return reject(parsed.error.issues[0]?.path.join('.') || 'request', 'Invalid media request field');
}

export function defined<T extends object>(value: T): Partial<T> {
	return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Partial<T>;
}

export function rejectDefined<T extends object>(input: T, keys: readonly (keyof T)[], profile: string): void {
	for (const key of keys) {
		if (input[key] !== undefined) reject(String(key), `Not supported by the ${profile} profile`);
	}
}

export function dimensions(size?: string) {
	const match = /^(\d+)x(\d+)$/u.exec(size ?? '');
	if (!match) return {};
	const width = Number(match[1]);
	const height = Number(match[2]);
	return Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0 ? { width, height } : {};
}

export function imageMime(format?: string): string | undefined {
	if (format === 'svg') return 'image/svg+xml';
	return format && ['png', 'jpeg', 'webp', 'gif'].includes(format) ? `image/${format}` : undefined;
}

export function artifact(
	kind: MediaArtifact['kind'],
	data: { url?: string; b64_json?: string; size?: string; output_format?: string; revised_prompt?: string },
	options: { index?: number; durationSeconds?: number; variant?: MediaArtifact['variant'] } = {},
): MediaArtifact {
	const mimeType = imageMime(data.output_format);
	const source = data.b64_json === undefined ? { url: data.url } : { base64: data.b64_json };
	return MediaArtifactSchema.parse({
		kind,
		source: { ...source, ...defined({ mimeType }) },
		...dimensions(data.size),
		...defined(options),
		...defined({ revisedPrompt: data.revised_prompt }),
	});
}
