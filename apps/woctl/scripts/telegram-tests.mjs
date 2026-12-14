import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../../../', import.meta.url));
const selected = /^(?:packages\/wener-client\/src\/telegram\/.+|packages\/wener-common\/src\/service\/(?:telegram-bot\/.+|cli\/options)|apps\/woctl\/src\/(?:builtin\/telegram-bot[^/]*|commands\/telegram-mtproto|native\/(?:telegram-mtproto-terminal|secrets)|node-cjs))\.test\.ts$/u;
const files = [...new Set(execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd, encoding: 'utf8' })
	.split('\0').filter((file) => selected.test(file) && !file.includes('ignored') && existsSync(resolve(cwd, file))))].sort();

if (process.argv[2] === '--list' && process.argv.length === 3) console.log(files.join('\n'));
else if (process.argv.length !== 2 || !files.length) {
	console.error('Expected no arguments or --list, with a nonempty Telegram fixture list.');
	process.exitCode = 2;
} else {
	process.exitCode = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--maxWorkers=2', ...files], {
		cwd, stdio: 'inherit',
	}).status ?? 1;
}
