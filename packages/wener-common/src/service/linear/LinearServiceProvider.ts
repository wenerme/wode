import { LinearCredentialSchema } from '@wener/client/linear';
import {
	assertServiceSecretReferences,
	CliConfigError,
	configSecretName,
	resolveCliServiceConfigEnv,
	resolveConfigCredential,
	type ServiceSecretHostPort,
} from '../config';
import type { ServiceProviderDefinition } from '../registry';
import { LinearServiceOptionsSchema, resolveLinearConnectionOptions } from './config';
import { LinearStaticServiceContract } from './LinearServiceContract';
import { createLinearService } from './server';
import { LinearServiceError, LinearServiceErrorCodes } from './errors';
import { LinearOperations } from './operations';
import { LinearServiceCapability, type ILinearService } from './ILinearService';

const secretFields = [['options', 'apiKey'], ['options', 'accessToken']] as const;

export const LinearServiceProvider: ServiceProviderDefinition<ILinearService> = {
	name: 'linear',
	provides: [LinearServiceCapability],
	title: 'Linear',
	description: 'Read and manage Linear teams, issues, projects, users and comments through GraphQL.',
	documentationUrl: 'https://developers.linear.app/docs/graphql/working-with-the-graphql-api',
	examples: [
		{ command: 'woctl linear status', description: 'Show the authenticated user.' },
		{ command: 'woctl linear issue list', description: 'List issues.' },
	],
	optionsSchema: LinearServiceOptionsSchema,
	secretFields,
	contract: LinearStaticServiceContract,
	operations: LinearOperations,
	async create(context) {
		if (context.config.headers && Object.keys(context.config.headers).length) {
			throw new LinearServiceError(LinearServiceErrorCodes.InvalidConfig, 'Linear service configuration is invalid');
		}
		const local = assertServiceSecretReferences(context.config, secretFields);
		if (!local) return { linear: await createLinearService(resolveLinearConnectionOptions(context.config), { fetch: context.fetch }) };

		const port = context.hostPorts as (ServiceSecretHostPort & Readonly<Record<string, unknown>>) | undefined;
		if (typeof port?.authorizeSecrets !== 'function')
			throw new CliConfigError('Linear requires a trusted local secret host');
		const scope = await port.authorizeSecrets({ name: context.name, config: context.config });
		// Only the authorized host's environment can affect the destination of a local credential.
		const config = resolveCliServiceConfigEnv(context.config, scope.getEnv?.bind(scope), { provider: 'linear' });
		const connection = resolveLinearConnectionOptions(config);
		if (new URL(connection.baseUrl).protocol !== 'https:')
			throw new CliConfigError('Linear requires HTTPS for local secrets');
		const reference = connection.accessToken ?? connection.apiKey;
		if (!reference || !configSecretName(reference))
			throw new CliConfigError('Linear local credential reference is invalid');
		return { linear: await createLinearService(connection, {
			fetch: context.fetch,
			async getAuthorization({ signal }) {
				try {
					const secret = await resolveConfigCredential(reference, { getSecret: scope.getSecret?.bind(scope), signal });
					if (!LinearCredentialSchema.safeParse(secret).success || !/^[!-~]+$/u.test(secret)) throw new Error();
					return connection.accessToken ? `Bearer ${secret}` : secret;
				} catch {
					signal.throwIfAborted();
					throw new LinearServiceError(LinearServiceErrorCodes.InvalidConfig, 'Linear local credential is unavailable or invalid');
				}
			},
		}) };
	},
};
