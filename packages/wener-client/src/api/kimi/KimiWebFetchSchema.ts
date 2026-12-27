import { z } from 'zod';

/** POST /v1/tools/fetch */
export const KimiWebFetchRequestSchema = z.looseObject({
	url: z.string().refine(
		(value) => {
			// Require an explicit authority; WHATWG URL would otherwise repair some missing-host inputs.
			if (!/^https?:\/\/[^/?#\\\s][^\s\\]*$/i.test(value)) return false;
			try {
				return new URL(value).hostname !== '';
			} catch {
				return false;
			}
		},
		{ message: 'Expected an HTTP(S) URL with a host' },
	),
});

export const KimiWebFetchResponseSchema = z.looseObject({
	url: z.string(),
	markdown: z.string(),
	title: z.string(),
});

export type KimiWebFetchRequest = z.infer<typeof KimiWebFetchRequestSchema>;
export type KimiWebFetchResponse = z.infer<typeof KimiWebFetchResponseSchema>;
