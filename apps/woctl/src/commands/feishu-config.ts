import {
	assertServiceSecretReferences,
	type CliServiceConfig,
	type ConfigEnvLookup,
	resolveCliServiceConfigEnv,
} from '@wener/common/service/config';
import { FeishuServiceOptionsSchema, FeishuServiceProvider } from '@wener/common/service/feishu';

/** Host-only operations bypass the typed registry but must preserve its lazy credential boundary. */
export function parseFeishuHostOptions(options: CliServiceConfig['options'], getEnv: ConfigEnvLookup) {
	const service: CliServiceConfig = { provider: 'feishu', readOnly: true, options };
	assertServiceSecretReferences(service);
	const config = resolveCliServiceConfigEnv(service, getEnv, { lazyOptions: FeishuServiceProvider.lazyConfigOptions });
	return FeishuServiceOptionsSchema.safeParse(config.options ?? {});
}
