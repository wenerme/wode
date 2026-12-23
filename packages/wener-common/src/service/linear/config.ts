import {
	LinearBaseUrlSchema,
	type LinearConnectionConfig,
	LinearConnectionConfigSchema,
	LinearCredentialSchema,
	LinearServiceError,
	LinearServiceErrorCodes,
	LinearTransportFields,
} from '@wener/client/linear';
import { z } from 'zod/v4';

export { LinearConnectionConfigSchema } from '@wener/client/linear';
export type { LinearConnectionConfig, LinearConnectionConfigInput } from '@wener/client/linear';

export const LinearServiceOptionsSchema = z
	.strictObject({
		apiKey: LinearCredentialSchema.optional().describe(
			'Personal API key, passed verbatim in Authorization. Accepts ${env.NAME} or a whole-value ${secrets.NAME}.',
		),
		accessToken: LinearCredentialSchema.optional().describe(
			'OAuth access token, passed with the Bearer scheme. Accepts ${env.NAME} or a whole-value ${secrets.NAME}.',
		),
		defaultTeam: z
			.string()
			.trim()
			.min(1)
			.max(128)
			.optional()
			.describe('Default team ID or key for commands that accept --team.'),
		...LinearTransportFields,
	})
	.superRefine((options, context) => {
		if (
			[options.apiKey, options.accessToken].filter(
				(value) => value !== undefined,
			).length !== 1
		) {
			context.addIssue({ code: 'custom', message: 'Linear requires exactly one authentication source' });
		}
	});
export const LinearOptionsSchema = LinearServiceOptionsSchema;
export const LinearServiceConfigSchema = z.object({
	baseUrl: LinearBaseUrlSchema.optional(),
	readOnly: z.boolean().default(true),
	options: LinearServiceOptionsSchema,
});
export type LinearServiceOptions = z.input<typeof LinearServiceOptionsSchema>;
export type LinearServiceConfigInput = z.input<typeof LinearServiceConfigSchema>;
export type LinearServiceConfig = z.output<typeof LinearServiceConfigSchema>;

/** Called by a provider factory only; credentials arrive already expanded by the config layer. */
export function resolveLinearConnectionOptions(config: unknown): LinearConnectionConfig {
	try {
		const { options, baseUrl, readOnly } = LinearServiceConfigSchema.parse(config);
		const { defaultTeam: _defaultTeam, ...connection } = options;
		return LinearConnectionConfigSchema.parse({ ...connection, baseUrl, readOnly });
	} catch {
		throw new LinearServiceError(LinearServiceErrorCodes.InvalidConfig, 'Linear service configuration is invalid');
	}
}
