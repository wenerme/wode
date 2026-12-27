import { z } from 'zod';

export const MediaHttpUrlSchema = z.string().refine((value) => {
	if (!/^https?:\/\/[^/?#\\\s]+/i.test(value) || /[\\\s]/.test(value)) return false;
	try {
		const url = new URL(value);
		return !url.username && !url.password;
	} catch {
		return false;
	}
}).meta({ type: 'string', format: 'uri' });

// Nonempty RFC 4648 base64; use constant stack even for multi-megabyte native image responses.
function isBase64(value: string): boolean {
	const length = value.length;
	if (length < 4 || length % 4 !== 0) return false;
	const end = length - (value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0);
	for (let i = 0; i < end; i++) {
		const code = value.charCodeAt(i);
		if (!(code === 43 || code === 47 || (code >= 48 && code <= 57) ||
			(code >= 65 && code <= 90) || (code >= 97 && code <= 122))) return false;
	}
	return true;
}

export const MediaBase64Schema = z.string().refine(isBase64, 'Expected nonempty, padded base64');
const meaningful = z.string().regex(/\S/u);
const source = z.xor([
	z.strictObject({ url: MediaHttpUrlSchema, mimeType: z.string().optional() }),
	z.strictObject({ base64: MediaBase64Schema, mimeType: z.string().optional() }),
]);
const role = z.enum(['first-frame', 'middle-frame', 'last-frame', 'reference', 'mask']);

export const MediaInputSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('text'), text: meaningful }),
	z.strictObject({ kind: z.enum(['image', 'video', 'audio']), source, role, id: z.string().min(1).optional() }),
]);

export const mediaRequestFields = {
	model: meaningful.optional(),
	prompt: meaningful.optional(),
	negativePrompt: meaningful.optional(),
	inputs: z.array(MediaInputSchema).min(1).max(32).optional(),
	aspectRatio: z.string().min(1).optional(),
	resolution: z.string().min(1).optional(),
	seed: z.number().int().min(-1).optional(),
	watermark: z.boolean().optional(),
	outputFormat: z.string().min(1).optional(),
};

export function unambiguousMediaPrompt(input: { prompt?: string; inputs?: MediaInput[] }): boolean {
	return Boolean(input.prompt || input.inputs?.length) && !(input.prompt && input.inputs?.some((item) => item.kind === 'text'));
}

export const MediaArtifactSchema = z.strictObject({
	kind: z.enum(['image', 'video', 'preview', 'last-frame']),
	variant: z.enum(['original', 'watermarked']).optional(),
	source,
	index: z.number().int().nonnegative().optional(),
	width: z.number().int().positive().optional(),
	height: z.number().int().positive().optional(),
	durationSeconds: z.number().nonnegative().optional(),
	expiresAt: z.iso.datetime({ offset: true }).optional(),
	revisedPrompt: z.string().optional(),
});

export const MediaItemErrorSchema = z.strictObject({
	index: z.number().int().nonnegative().optional(),
	code: z.string().optional(),
	message: z.string().optional(),
});

export type MediaInput = z.infer<typeof MediaInputSchema>;
export type MediaArtifact = z.infer<typeof MediaArtifactSchema>;
export type MediaItemError = z.infer<typeof MediaItemErrorSchema>;
