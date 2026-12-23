import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const tool = fileURLToPath(new URL('./bun-tool.mjs', import.meta.url));
const minimum = readFileSync(new URL('../.bun-version', import.meta.url), 'utf8').trim();

it.skipIf(process.platform === 'win32')('guards native commands using stable semver precedence', () => {
	const directory = mkdtempSync(join(tmpdir(), 'bun-version-fixture-'));
	try {
		writeFileSync(
			join(directory, 'bun'),
			'#!/bin/sh\nif [ "$1" = --version ]; then printf "%s\\n" "$FAKE_BUN_VERSION"; else printf "%s\\n" "$*"; fi\n',
			{ mode: 0o700 },
		);
		const [major, minor, patch] = minimum.split('.').map(Number);
		const next = `${major}.${minor}.${patch + 1}`;
		function run(version: string) {
			return spawnSync(process.execPath, [tool, 'lint', '--quiet'], {
				cwd: directory,
				env: { PATH: directory, FAKE_BUN_VERSION: version },
				encoding: 'utf8',
			});
		}
		for (const version of [minimum, `${minimum}+build.1`, next, `${next}-canary.1`]) {
			const result = run(version);
			expect(result.status, version).toBe(0);
			expect(result.stdout.trim()).toBe('lint --no-script --quiet');
		}
		for (const version of ['0.0.0', `${minimum}-canary.1`, `${minimum}-`, `${minimum}+`, `${next}-canary.01`]) {
			const result = run(version);
			expect(result.status, version).toBe(2);
			expect(result.stdout).toBe('');
			expect(result.stderr).toContain(`Bun >=${minimum} is required`);
		}
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});
