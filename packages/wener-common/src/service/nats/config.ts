import { z } from 'zod';
import type { ServiceProviderContext } from '../runtime/types';
import type { NatsConnectionOptions } from './INatsService';

const credential = z.string().min(1).meta({ 'x-sensitive': true });
export const NatsTimeoutSchema = z.int().min(1).max(120_000);
export const NatsServiceOptionsSchema = z.strictObject({
	clientName: z.string().min(1).max(128).optional(),
	connectTimeoutMs: NatsTimeoutSchema.optional(),
	timeoutMs: NatsTimeoutSchema.optional(),
	token: credential.optional(),
	username: z.string().min(1).optional(),
	password: credential.optional(),
	tls: z.strictObject({ mode: z.enum(['required', 'disabled']), handshakeFirst: z.boolean().optional() }).optional(),
}).refine((value) => Boolean(value.username) === Boolean(value.password) && !(value.username && value.token),
	'Use either token or username and password')
	.refine((value) => !(value.tls?.mode === 'disabled' && value.tls.handshakeFirst), 'Conflicting TLS settings');
export type NatsServiceOptions = z.infer<typeof NatsServiceOptionsSchema>;

export function resolveNatsConfig({ config }: Pick<ServiceProviderContext, 'config'>) {
	const parsed = NatsServiceOptionsSchema.safeParse(config.options ?? {});
	if (!parsed.success) throw new Error('Invalid NATS service options');
	const opts = parsed.data;
	const address = config.baseUrl ?? '';
	if (!/^(?:nats|tls):\/\/(?:[a-zA-Z0-9._-]+|\[[a-fA-F0-9:]+\])(?::\d{1,5})?\/?$/u.test(address) || !URL.canParse(address))
		throw new Error('Expected a credential-free nats:// or tls:// server address');
	const url = new URL(address);
	if (url.port === '0' || (url.protocol === 'tls:' && opts.tls?.mode === 'disabled')) throw new Error('Invalid NATS endpoint settings');
	const connection: NatsConnectionOptions = {
		server: `nats://${url.host}`,
		clientName: opts.clientName,
		connectTimeoutMs: opts.connectTimeoutMs ?? 3000,
		tls: opts.tls?.mode === 'disabled' ? null : opts.tls || url.protocol === 'tls:' ? { handshakeFirst: opts.tls?.handshakeFirst } : undefined,
		...(opts.token ? { token: opts.token } : {}),
		...(opts.password ? { username: opts.username, password: opts.password } : {}),
	};
	return { connection, timeoutMs: opts.timeoutMs ?? 5000 };
}
