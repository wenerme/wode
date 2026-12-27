import { z } from 'zod';

/** POST /api/paas/v4/reader request body. */
export const BigModelReaderRequestSchema = z.looseObject({
	url: z.string(),
	timeout: z.number().int().optional(),
	no_cache: z.boolean().optional(),
	return_format: z.string().optional(),
	retain_images: z.boolean().optional(),
	no_gfm: z.boolean().optional(),
	keep_img_data_url: z.boolean().optional(),
	with_images_summary: z.boolean().optional(),
	with_links_summary: z.boolean().optional(),
});

/** POST /api/paas/v4/reader success body. */
export const BigModelReaderResponseSchema = z.looseObject({
	id: z.string().optional(),
	created: z.number().int().optional(),
	request_id: z.string().optional(),
	model: z.string().optional(),
	reader_result: z
		.looseObject({
			content: z.string().optional(),
			description: z.string().optional(),
			title: z.string().optional(),
			url: z.string().optional(),
			external: z
				.looseObject({
					stylesheet: z.record(z.string(), z.looseObject({ type: z.string().optional() })).optional(),
				})
				.optional(),
			metadata: z
				.looseObject({
					keywords: z.string().optional(),
					viewport: z.string().optional(),
					description: z.string().optional(),
					'format-detection': z.string().optional(),
				})
				.optional(),
		})
		.optional(),
});

export type BigModelReaderRequest = z.infer<typeof BigModelReaderRequestSchema>;
export type BigModelReaderResponse = z.infer<typeof BigModelReaderResponseSchema>;
