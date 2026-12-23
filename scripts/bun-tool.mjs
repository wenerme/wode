import { spawnSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { dirname, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const minimum = readFileSync(new URL('../.bun-version', import.meta.url), 'utf8').trim();
const [command, ...args] = process.argv.slice(2);

function fail(message) {
	console.error(message);
	process.exit(2);
}

function versionAtLeast(actual, minimum) {
	const semver =
		/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u;
	const actualMatch = semver.exec(actual);
	const minimumMatch = semver.exec(minimum);
	// .bun-version pins a stable release. Build metadata does not affect precedence.
	if (!actualMatch || !minimumMatch || minimumMatch[4] !== undefined) return false;
	if (actualMatch[4]?.split('.').some((part) => /^0\d+$/u.test(part))) return false;
	for (let index = 1; index <= 3; index++) {
		const part = BigInt(actualMatch[index]);
		const required = BigInt(minimumMatch[index]);
		if (part !== required) return part > required;
	}
	// The same numeric version with a prerelease suffix is older than the stable pin.
	return actualMatch[4] === undefined;
}

if (!['lint', 'check', 'workspace-check', 'compile'].includes(command)) {
	fail('Usage: node scripts/bun-tool.mjs <lint|check|workspace-check|compile> [...args]');
}

// Before 1.5, `bun lint` can resolve back to the package.json lint script.
// Check the executable version before dispatching any same-named command.
const version = spawnSync('bun', ['--version'], { encoding: 'utf8' });
const actual = version.stdout?.trim() ?? '';
if (version.status !== 0 || !versionAtLeast(actual, minimum)) {
	fail(`Bun >=${minimum} is required (found ${actual || 'none'}). Install the version in .bun-version.`);
}

let cwd = process.cwd();
let nativeArgs = [command, '--no-script', ...args];
if (command === 'workspace-check') {
	const config = JSON.parse(readFileSync(new URL('../tsconfig.check.json', import.meta.url), 'utf8'));
	const references = new Set(config.references.map(({ path }) => normalize(path)));
	// Match the direct app/package workspaces that previously ran `typecheck`.
	// Fail closed if a new workspace is missing from the solution.
	const missing = globSync(['apps/*/package.json', 'packages/*/package.json'], { cwd: root })
		.filter((file) => JSON.parse(readFileSync(resolve(root, file), 'utf8')).scripts?.typecheck)
		.map(dirname)
		.filter((path) => !references.has(normalize(path)));
	if (missing.length) {
		fail(`Add missing typecheck projects to tsconfig.check.json: ${missing.join(', ')}`);
	}
	cwd = root;
	nativeArgs = ['check', '--no-script', '--build', '-p', 'tsconfig.check.json', '--noEmit', ...args];
}

const result = spawnSync('bun', nativeArgs, { cwd, stdio: 'inherit' });
if (result.error) fail(result.error.message);
if (result.signal) process.kill(process.pid, result.signal);
process.exitCode = result.status ?? 1;
