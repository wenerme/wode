import { z } from 'zod';

/** POST /v1/tools/fetch on DeepSeek. This body is not a model tool declaration. */
export const DeepSeekWebFetchRequestSchema = z.looseObject({
	// z.url() trims the value. Check the original wire string without repairing missing authority or normalizing it.
	url: z.string().refine((value) => {
		if (!/^https?:\/\/[^/?#\\\s][^\s\\]*$/i.test(value) || Array.from(value).length > 8192) return false;
		try {
			const parsed = new URL(value);
			return parsed.hostname !== '' && parsed.username === '' && parsed.password === '';
		} catch {
			return false;
		}
	}, 'Expected an HTTP(S) URL with a host and no credentials, up to 8192 characters'),
});

export const DeepSeekWebFetchResponseSchema = z.looseObject({
	title: z.string(),
	content: z.string().describe('Extracted Markdown'),
});

export type DeepSeekWebFetchRequest = z.infer<typeof DeepSeekWebFetchRequestSchema>;
export type DeepSeekWebFetchResponse = z.infer<typeof DeepSeekWebFetchResponseSchema>;
