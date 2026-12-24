import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../../../', import.meta.url));
// Core CLI and offline host fixtures only. Do not pass a Vitest directory filter or any caller-supplied flags.
const pattern =
	/^(?:packages\/common\/src\/(?:(?:tui|word)\/.+|context\/(?:AiCatalog|AiConfig|CliConfigLayer|serializeCliConfig))|packages\/wener-client\/src\/mcp\/connectMcpServer|packages\/wener-common\/src\/(?:cli|service\/(?:cli|sql|mcp|nats|config))\/.+|packages\/wener-common\/src\/service\/(?:fs\/fs|s3\/cli|runtime\/(?:operations|getServiceOptionsJsonSchema)|tts\/(?:preflight|tts))|apps\/woctl\/src\/(?:basic-diagnostics|built-cli|builtin\/index|catalog(?:\.integration)?|command-visibility|capability-defaults|web-bundle|terminal-render|word-render|service-(?:binary-io|table-output|dry-run|catalog-view|providers\.integration|typescript)|(?:native-config|search|fetch|tts|sql(?:-contract|-call)?|nats)\.integration|commands\/(?:ai|mcp(?:-provider)?|render|service-extra)|native\/(?:nats|sql(?:-[a-z]+)?|terminal-image|pdf\/pdf|xlsx\/xlsx(?:\.help)?)))\.test\.ts$/u;
// The same exact-file guard applies to offline protocol and credential/configuration fixtures.
const serviceConfigFixtures = /^(?:packages\/wener-common\/src\/service\/(?:provider\/(?:alidns|cloudflare|powerdns)\/index|(?:apollo|cls|google-analytics|grafana|honcho|openobserve|prometheus|redis|s3|telegram-bot)\/(?:provider|operations|server|client\/index))|apps\/woctl\/src\/(?:openobserve(?:-write)?|prometheus|redis)\.integration)\.test\.ts$/u;
const secretFixtures = new Set([
	'apps/woctl/src/commands/secret.test.ts',
	'apps/woctl/src/native/config-secrets.test.ts',
	'apps/woctl/src/native/secrets.test.ts',
]);
const vaultFixtures = new Set([
	'apps/woctl/src/native/vault.test.ts',
	'apps/woctl/src/services/vault.test.ts',
	'packages/wener-client/src/vault/client.test.ts',
	'packages/wener-common/src/service/vault/provider.test.ts',
]);
const catalogFixtures = new Set([
	'apps/woctl/src/builtin/telegram-bot-adhoc.test.ts',
	'packages/common/src/utils/formatJsonSchema.test.ts',
	'packages/wener-common/src/service/catalog/catalog.test.ts',
	'packages/wener-common/src/service/runtime/serviceCatalogView.test.ts',
]);
const agentFixture = 'packages/wener-common/src/runtime/agent/agent.test.ts';
const files = [
	...new Set(
		execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
			cwd,
			encoding: 'utf8',
			maxBuffer: 64 * 1024 * 1024,
		})
			.split('\0')
			.filter((file) => (pattern.test(file) || serviceConfigFixtures.test(file) || secretFixtures.has(file) || vaultFixtures.has(file) || catalogFixtures.has(file) || file === agentFixture) && !file.includes('ignored') && existsSync(resolve(cwd, file))),
	),
].sort();
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--list') console.log(files.join('\n'));
else {
	const only = [];
	for (let i = 0; i < args.length; i += 2) {
		if (args[i] !== '--only' || !files.includes(args[i + 1])) {
			console.error('Expected --only <file from --list> (repeatable), --list, or no arguments.');
			process.exit(2);
		}
		only.push(args[i + 1]);
	}
	const selected = only.length ? [...new Set(only)] : files;
	if (!selected.length) {
		console.error('Empty CLI fixture list; refusing to run tests without exact paths.');
		process.exit(2);
	}
	process.exitCode =
		spawnSync(
			process.execPath,
			[
				'node_modules/vitest/vitest.mjs',
				'run',
				'--config',
				'apps/woctl/scripts/cli-vitest.config.ts',
				'--maxWorkers=1',
				...selected,
			],
			{
				cwd,
				stdio: 'inherit',
			},
		).status ?? 1;
}
