import { z } from 'zod';

/** A link, applink, prefixed ID or token to classify; wiki nodes are looked up online. */
export const FeishuResolveRefInputSchema = z.strictObject({ ref: z.string().trim().min(1).max(2048) });

/** A sub-object hint from a link, already reduced to an identifier. */
const hint = z.string().max(128).optional();

const refFields = {
	kind: z.string(),
	source: z.enum(['url', 'applink', 'id', 'token']),
	token: z.string().optional(),
	brand: z.enum(['feishu', 'lark']).optional(),
	host: z.string().optional(),
	tenant: z.string().optional(),
	extra: z
		.strictObject({
			sheet: hint,
			table: hint,
			view: hint,
			record: hint,
			block: hint,
			chat: hint,
			position: hint,
			anchor: hint,
		})
		.optional(),
	inferred: z.boolean().optional(),
	supported: z.boolean(),
	hint: z.string().optional(),
};
/**
 * The offline classification, and for a wiki node `resolved: true`, the object behind it (`target`) and the raw
 * `node` as the API returned it.
 */
export const FeishuResolveRefOutputSchema = z.looseObject({
	...refFields,
	resolved: z.boolean(),
	target: z.strictObject({ kind: z.string(), token: z.string() }).optional(),
	title: z.string().optional(),
	node: z.looseObject({}).optional(),
});
