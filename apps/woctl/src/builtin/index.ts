import { ApolloServiceProvider } from '@wener/common/service/apollo';
import { TencentClsServiceProvider } from '@wener/common/service/cls';
import { FsServiceProvider } from '@wener/common/service/fs';
import { GoogleAnalyticsServiceProvider } from '@wener/common/service/google-analytics';
import { GrafanaServiceProvider } from '@wener/common/service/grafana';
import { FeishuServiceProvider } from '@wener/common/service/feishu';
import { McpServiceProvider } from '@wener/common/service/mcp';
import { NatsServiceProvider } from '@wener/common/service/nats';
import { VaultServiceProvider } from '@wener/common/service/vault';
import { OpenObserveServiceProvider } from '@wener/common/service/openobserve';
import { PrometheusServiceProvider } from '@wener/common/service/prometheus';
import { BaseFetchServiceProvider } from '@wener/common/service/provider/base';
import { DuckDuckGoSearchServiceProvider } from '@wener/common/service/provider/duckduckgo';
import { ExaServiceProvider } from '@wener/common/service/provider/exa';
import { JinaFetchServiceProvider } from '@wener/common/service/provider/jina';
import { BigModelWebServiceProvider, DeepSeekWebServiceProvider } from '@wener/common/service/provider/web';
import { ArkMediaServiceProvider, KlingVideoServiceProvider, OpenAIImageServiceProvider } from '@wener/common/service/provider/media';
import { ClickHouseServiceProvider, SqlServiceProvider } from '@wener/common/service/sql';
import { RedisServiceProvider } from '@wener/common/service/redis';
import { LinearServiceProvider } from '@wener/common/service/linear';
import { S3ServiceProvider } from '@wener/common/service/s3';
import { TelegramBotServiceProvider } from '@wener/common/service/telegram-bot';
import { EdgeTtsServiceProvider } from '@wener/common/service/provider/edge-tts';
import { OpenAiTtsServiceProvider } from '@wener/common/service/provider/openai-tts';
import { PowerDnsServiceProvider } from '@wener/common/service/provider/powerdns';
import { CloudflareDnsServiceProvider } from '@wener/common/service/provider/cloudflare';
import { AlidnsServiceProvider } from '@wener/common/service/provider/alidns';
import type { ServiceRegistry } from '@wener/common/service/registry';
import { createServiceProviderAdapter } from '@wener/common/service/runtime';

export const BuiltinServiceProviders = Object.freeze([
	DuckDuckGoSearchServiceProvider,
	ExaServiceProvider,
	DeepSeekWebServiceProvider,
	BigModelWebServiceProvider,
	OpenAIImageServiceProvider,
	ArkMediaServiceProvider,
	KlingVideoServiceProvider,
	JinaFetchServiceProvider,
	BaseFetchServiceProvider,
	SqlServiceProvider,
	ClickHouseServiceProvider,
	RedisServiceProvider,
	OpenObserveServiceProvider,
	ApolloServiceProvider,
	PrometheusServiceProvider,
	LinearServiceProvider,
	EdgeTtsServiceProvider,
	OpenAiTtsServiceProvider,
	GrafanaServiceProvider,
	TelegramBotServiceProvider,
	FeishuServiceProvider,
	TencentClsServiceProvider,
	S3ServiceProvider,
	GoogleAnalyticsServiceProvider,
	PowerDnsServiceProvider,
	CloudflareDnsServiceProvider,
	AlidnsServiceProvider,
	FsServiceProvider,
	McpServiceProvider,
	NatsServiceProvider,
	VaultServiceProvider,
]);

/** Explicitly install built-in providers; configuration, instance creation and network requests stay with registry.load. */
export function registerBuiltinServices(registry: ServiceRegistry): ServiceRegistry {
	for (const provider of BuiltinServiceProviders) registry.register(provider);
	return registry;
}

/** The CLI/RPC transport and typed registry use the same provider set. */
export function createBuiltinServiceProviders() {
	return BuiltinServiceProviders.map((provider) => createServiceProviderAdapter(provider));
}
