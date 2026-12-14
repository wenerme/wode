import { z } from 'zod';

const envName = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/u);

/** The default OAuth callback of `auth login`: `http://127.0.0.1:<port>/callback`. */
export const FEISHU_LOGIN_PORT = 53682;
export const FEISHU_LOGIN_CALLBACK_PATH = '/callback';

/** A loopback OAuth callback a local login can listen on. */
export interface FeishuLoopbackRedirect {
	/** The URI as sent to Feishu (scheme and host in lower case). */
	uri: string;
	/** `127.0.0.1`, `localhost` or `[::1]`. */
	host: '127.0.0.1' | 'localhost' | '[::1]';
	port: number;
	path: string;
}

// ASCII only and no case-insensitive flag: Unicode case folding would let `localhoſt` (U+017F) through.
const LOOPBACK_REDIRECT = /^([A-Za-z]+):\/\/(127\.0\.0\.1|[A-Za-z]+|\[::1\]):([1-9]\d{0,4})(\/[A-Za-z0-9._~/-]*)$/;
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * A redirect URI a local login can listen on, or `undefined`: `http:`, the host `127.0.0.1`, `localhost` or `[::1]`, an
 * explicit port (1 to 65535, not 80) and a path of letters, digits and `._~/-` (no `.`/`..` segment); no user info, query or
 * fragment. Feishu compares it with the app's registered redirect URL, so it is sent as written (scheme and host in
 * lower case).
 */
export function parseFeishuLoopbackRedirect(value: string): FeishuLoopbackRedirect | undefined {
	const match = LOOPBACK_REDIRECT.exec(value);
	if (!match || match[1]!.toLowerCase() !== 'http') return undefined;
	const host = match[2]!.toLowerCase() as FeishuLoopbackRedirect['host'];
	const port = Number(match[3]);
	const path = match[4]!;
	// Port 80 is left out of the Host header browsers send, so the callback could never match it.
	if (!LOOPBACK_HOSTS.has(host) || port === 80 || port > 65_535) return undefined;
	if (path.split('/').some((segment) => segment === '.' || segment === '..')) return undefined;
	return { uri: `http://${host}:${port}${path}`, host, port, path };
}

export const FeishuServiceOptionsSchema = Object.assign(
	z
		.strictObject({
			domain: z.enum(['feishu', 'lark']).default('feishu'),
			appIdEnv: envName.optional(),
			appSecretEnv: envName.optional(),
			webhookUrlEnv: envName.optional(),
			webhookSecretEnv: envName.optional(),
			timeoutMs: z.number().int().min(1).max(3_600_000).optional(),
			/** The OAuth callback `auth login` listens on, as registered for the app (a loopback `http:` URL). */
			redirectUri: z
				.string()
				.max(2048)
				.refine((value) => parseFeishuLoopbackRedirect(value) !== undefined, {
					message: 'redirectUri must be an http URL on 127.0.0.1, localhost or [::1] with an explicit port',
				})
				.optional(),
		})
		.superRefine((value, ctx) => {
			if ((value.appIdEnv === undefined) !== (value.appSecretEnv === undefined)) {
				ctx.addIssue({ code: 'custom', message: 'appIdEnv and appSecretEnv must be configured together' });
			}
			if (value.appIdEnv === undefined && value.webhookUrlEnv === undefined) {
				ctx.addIssue({ code: 'custom', message: 'Feishu service requires appIdEnv+appSecretEnv or webhookUrlEnv' });
			}
		}),
	{
		jsonSchema: {
			type: 'object',
			properties: {
				domain: { type: 'string', enum: ['feishu', 'lark'], default: 'feishu' },
				appIdEnv: { type: 'string' },
				appSecretEnv: { type: 'string' },
				webhookUrlEnv: { type: 'string' },
				webhookSecretEnv: { type: 'string' },
				timeoutMs: { type: 'integer', minimum: 1 },
				redirectUri: {
					type: 'string',
					description:
						'OAuth callback of auth login, as registered for the app: http on 127.0.0.1, localhost or [::1] with an explicit port',
				},
			},
			additionalProperties: false,
		},
	},
);
export type FeishuServiceOptions = z.infer<typeof FeishuServiceOptionsSchema>;
