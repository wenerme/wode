import { z } from 'zod';

/** The effective caller: the configured app for tenant, or the signed-in user's open_id. */
export const FeishuWhoamiInputSchema = z.strictObject({}).default({});
export const FeishuWhoamiOutputSchema = z.strictObject({
	identity: z.enum(['tenant', 'user']),
	appId: z.string().regex(/^[A-Za-z0-9_-]{1,256}$/u),
	principalId: z.string().regex(/^[A-Za-z0-9_-]{1,256}$/u),
	/** `appId:principalId`; pass it as the call context `principal` to bind later calls to this caller. */
	principal: z.string().regex(/^[A-Za-z0-9_-]{1,256}:[A-Za-z0-9_-]{1,256}$/u),
});
