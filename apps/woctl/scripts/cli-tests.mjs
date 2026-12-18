import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../../../', import.meta.url));
// Core CLI and offline host fixtures only. Do not pass a Vitest directory filter or any caller-supplied flags.
const pattern =
	/^(?:packages\/common\/src\/(?:tui|word)\/.+|packages\/wener-common\/src\/(?:cli|service\/cli)\/.+|apps\/woctl\/src\/(?:basic-diagnostics|built-cli|catalog(?:\.integration)?|command-visibility|capability-defaults|web-bundle|terminal-render|word-render|service-(?:binary-io|table-output|dry-run|catalog-view)|(?:search|fetch|tts)\.integration|commands\/(?:ai|mcp|render|service-extra)|native\/(?:terminal-image|pdf\/pdf|xlsx\/xlsx(?:\.help)?)))\.test\.ts$/u;
const catalogFixtures = new Set([
	'apps/woctl/src/builtin/telegram-bot-adhoc.test.ts',
	'packages/wener-common/src/service/catalog/catalog.test.ts',
	'packages/wener-common/src/service/runtime/serviceCatalogView.test.ts',
]);
const configFixtures = new Set([
	'packages/wener-common/src/service/config/configSecrets.test.ts',
	'packages/wener-common/src/service/config/ServiceConfig.test.ts',
]);
const vaultFixtures = new Set([
	'apps/woctl/src/builtin/index.test.ts',
	'apps/woctl/src/native/config-secrets.test.ts',
	'apps/woctl/src/native/vault.test.ts',
	'apps/woctl/src/services/vault.test.ts',
	'packages/wener-client/src/vault/client.test.ts',
	'packages/wener-common/src/service/vault/provider.test.ts',
]);
const files = [
	...new Set(
		execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
			cwd,
			encoding: 'utf8',
			maxBuffer: 64 * 1024 * 1024,
		})
			.split('\0')
			.filter((file) => (pattern.test(file) || catalogFixtures.has(file) || configFixtures.has(file) || vaultFixtures.has(file)) && !file.includes('ignored') && existsSync(resolve(cwd, file))),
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
