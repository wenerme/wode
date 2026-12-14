import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { beforeAll, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { createWordReportFixture, WordFixtureImage } from '../../../packages/common/src/word/document.fixture';
import { APP_VERSION } from './const';

const exec = promisify(execFile);
const cwd = fileURLToPath(new URL('..', import.meta.url));
beforeAll(async () => {
	await exec(process.execPath, ['--import', 'tsx', 'scripts/build.ts', 'cli'], { cwd });
});

it('detects agents in the real native host and keeps explicit output and document commands stable', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'woctl-agent-output-'));
	try {
		const config = join(directory, 'config.yaml');
		await writeFile(
			config,
			'services:\n  - name: system\n    type: system\nprompts:\n  greet:\n    template: Hello {{name}}\n',
		);
		// Start with no inherited agent indicators, even when Vitest itself is run by an agent.
		const env = { HOME: directory, PATH: `${dirname(process.execPath)}:/usr/bin:/bin` };
		const run = (agent: Record<string, string>, ...argv: string[]) =>
			exec(process.execPath, [join(cwd, 'dist/cli.js'), '--config', config, ...argv], {
				cwd: directory,
				env: { ...env, ...agent },
				timeout: 20_000,
			});
		const echo = ['system', 'echo', '0012'];
		const agent = { AI_AGENT: 'pi' };
		const compact = '{"text":"0012"}\n';
		const pretty = '{\n  "text": "0012"\n}\n';
		const human = (await run({}, ...echo)).stdout;
		expect(human).toContain('0012');
		expect(() => JSON.parse(human)).toThrow();
		expect((await run(agent, ...echo)).stdout).toBe(compact);
		expect((await run({ CLAUDECODE: '1' }, ...echo)).stdout).toBe(compact);
		expect((await run({ CODEX_THREAD_ID: 'fixture' }, ...echo)).stdout).toBe(compact);
		expect((await run(agent, ...echo, '--json')).stdout).toBe(pretty);
		expect((await run(agent, ...echo, '--no-compact')).stdout).toBe(pretty);
		expect((await run({}, ...echo, '--json', '--compact')).stdout).toBe(compact);
		expect((await run(agent, ...echo, '--output', 'table')).stdout).toBe(human);
		expect((await run(agent, ...echo, '--help')).stdout).toContain('Usage:');
		expect((await run(agent, '--version')).stdout.trim()).toBe(APP_VERSION);
		expect((await run(agent, 'prompt', 'show', 'greet')).stdout.trim()).toBe('Hello {{name}}');
		expect((await run(agent, 'prompt', 'render', 'greet', '--var', 'name=Agent')).stdout.trim()).toBe('Hello Agent');
		const info = (await run(agent, 'info')).stdout;
		expect(info.trim().split('\n')).toHaveLength(1);
		expect(JSON.parse(info).terminal.stdoutIsTTY).toBe(false);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
}, 120_000);

it('runs SQL through the actual single-file CLI build and persists a temporary SQLite database', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'woctl-sql-built-'));
	try {
		const file = join(directory, 'config.yaml');
		await writeFile(
			file,
			JSON.stringify({
				services: [
					{ name: 'db', type: 'sqlite', readOnly: false, options: { filename: join(directory, 'db.sqlite') } },
				],
			}),
		);
		const call = (...argv: string[]) =>
			exec(process.execPath, ['dist/cli.js', '--config', file, ...argv], {
				cwd,
				env: { ...process.env, WOCTL_CONTEXT: '' },
			});
		await call('sql', 'exec', 'CREATE TABLE sample (value TEXT)', '--yes', '--json');
		await call('sql', 'exec', 'INSERT INTO sample VALUES (?)', '--params', '["persisted"]', '--yes', '--json');
		const result = await call('sql', 'query', 'SELECT value FROM sample', '--json');
		expect(JSON.parse(result.stdout).rows).toEqual([{ value: 'persisted' }]);
		await expect(call('sql', 'exec', 'DELETE FROM sample')).rejects.toMatchObject({ code: 2 });
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});

it('renders a Markdown file with a diagram, math, distinct headings and a Unicode table in the built CLI', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'woctl-render-'));
	try {
		const file = join(directory, 'report.md');
		const markdown =
			'# Report\n\n## Flow\n\n```mermaid\nflowchart LR\n A[Start] --> B[Done]\n```\n\n| 状态 | Count |\n| --- | ---: |\n| 完成 | 1 |\n\n$$\\frac{x^2+1}{x-1}$$\n';
		await writeFile(file, markdown);
		const call = (...argv: string[]) =>
			exec(process.execPath, ['dist/cli.js', '--config', join(directory, 'empty.yaml'), ...argv], {
				cwd,
				env: { HOME: directory, PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, AI_AGENT: 'pi' },
				timeout: 20_000,
			});
		const { stdout } = await call('render', file, '--width', '48', '--no-color');
		expect(stdout).toContain('# Report\n\n## Flow\n');
		expect(stdout).toContain('│ Start ├───▶│ Done │');
		expect(stdout).toContain('│ 完成 │     1 │');
		expect(stdout).toContain('x²+1\n────\nx-1\n');
		expect(stdout).not.toContain('\x1b');
		expect((await call('render', file, '--format', 'md')).stdout).toBe(markdown);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
}, 60_000);

it('renders and exports a Word document through the actual single-file native CLI', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'woctl-built-word-'));
	try {
		const input = join(directory, 'report.docx');
		await writeFile(input, createWordReportFixture());
		const call = (...args: string[]) =>
			exec(process.execPath, ['dist/cli.js', '--config', join(directory, 'empty.yaml'), ...args], {
				cwd,
				env: { HOME: directory, PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, AI_AGENT: 'pi' },
				timeout: 20_000,
			});
		const preview = (await call('render', input, '--width', '60', '--no-color')).stdout;
		expect(preview).toContain('# Report\n\n## Overview');
		expect(preview).toContain('│ 中文 │ 1   │');
		expect(preview).toContain('![图](assets/image-1.png)');
		const dest = join(directory, 'out', 'report.md');
		const media = join(directory, 'images');
		await call('render', input, '-f', 'md', '-o', dest, '--media-dir', media);
		expect(await readFile(dest, 'utf8')).toContain('![图](../images/image-1.png)');
		expect(new Uint8Array(await readFile(join(media, 'image-1.png')))).toEqual(WordFixtureImage);
		expect((await call('render', input, '--image', 'kitty')).stdout).toContain('\x1b_Ga=T,f=100');
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
}, 60_000);

it('executes the actual Node build, preserves arguments and persists contexts', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'wocli-built-test-'));
	try {
		const base = ['dist/cli.js', '--config', join(directory, 'config.yaml')];
		const call = (...argv: string[]) =>
			exec(process.execPath, [...base, ...argv], { cwd, env: { ...process.env, WOCTL_CONTEXT: '' } });
		expect((await call('--help')).stdout).toContain('Usage: woctl');
		expect((await call('--version')).stdout.trim()).toBe(APP_VERSION);
		await writeFile(join(directory, 'config.yaml'), 'services:\n  - name: system\n    type: system\n');
		expect(JSON.parse((await call('system', 'echo', '00012', '--json')).stdout)).toEqual({ text: '00012' });
		await call('context', 'create', 'built');
		await call('context', 'use', 'built');
		expect(JSON.parse((await call('context', 'show', '--json')).stdout).name).toBe('built');
		await expect(call('unknown-command')).rejects.toMatchObject({ code: 2 });
		await expect(call('unknown-command')).rejects.toMatchObject({ stderr: expect.stringContaining('woctl:') });

		const arrayFile = join(directory, 'array-config.yaml');
		const fixture = 'services:\n  - name: system\n    type: system\n';
		await writeFile(arrayFile, fixture);
		const arrayCall = (...argv: string[]) =>
			exec(process.execPath, ['dist/cli.js', '--config', arrayFile, ...argv], {
				cwd,
				env: { ...process.env, WOCTL_CONTEXT: '' },
			});
		expect(JSON.parse((await arrayCall('system', 'echo', '00012', '--json')).stdout)).toEqual({ text: '00012' });
		await arrayCall('--help');
		expect(await readFile(arrayFile, 'utf8')).toBe(fixture);
		await arrayCall('service', 'add', 'extra', '--type', 'system');
		expect(await readFile(arrayFile, 'utf8')).toBe(fixture);
		const saved = parseYaml(await readFile(join(directory, 'array-config.local.yaml'), 'utf8'));
		expect(saved.services).toEqual([expect.objectContaining({ name: 'extra', type: 'system' })]);
		await writeFile(arrayFile, 'services:\n  - name: off\n    type: system\n    disabled: true\n');
		await expect(arrayCall('service', 'call', 'off', 'echo')).rejects.toMatchObject({
			code: 2,
			stderr: expect.stringContaining('disabled'),
		});
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});

it('renders local Markdown images and standalone images with the native protocol and text fallback', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'woctl-built-images-'));
	try {
		const doc = join(directory, 'report.md');
		const image = join(directory, 'logo.gif');
		const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
		await writeFile(image, gif);
		await writeFile(
			doc,
			'![logo](logo.gif)\n\n![remote](https://example.test/logo.png)\n\n[docs](https://example.test/docs)\n',
		);
		const call = (...args: string[]) =>
			exec(process.execPath, ['dist/cli.js', '--config', join(directory, 'config.yaml'), ...args], {
				cwd,
				env: {
					HOME: directory,
					PATH: `${dirname(process.execPath)}:/usr/bin:/bin`,
					TERM_PROGRAM: 'ghostty',
					FORCE_COLOR: '1',
				},
				timeout: 20_000,
			});
		const piped = (await call('render', doc)).stdout;
		expect(piped).toContain('![logo](logo.gif)');
		expect(piped).not.toContain('\x1b_G');
		expect(piped).not.toContain('\x1b]8;');
		const forced = (await call('render', doc, '--image', 'kitty', '--link', 'always')).stdout;
		expect(forced).toContain('\x1b_Ga=T,f=100');
		expect(forced.match(/\x1b_G/gu)).toHaveLength(1);
		expect(forced).toContain('![remote](https://example.test/logo.png)');
		expect(forced).toContain('\x1b]8;;https://example.test/docs');
		const inline = (await call('render', image, '--image', 'iterm2')).stdout;
		expect(inline).toContain(`:${gif.toString('base64')}\x07`);
		const metadata = (await call('render', image, '--format', 'text', '--image', 'always')).stdout;
		expect(metadata).toContain('image/gif 1x1');
		expect(metadata).not.toContain('\x1b');
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
}, 120_000);

it('refreshes context visibility and renders local prompt variables in the actual Node build', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'wocli-visibility-built-test-'));
	try {
		const visibilityFile = join(directory, 'visibility.yaml');
		const activeFile = join(directory, 'visibility.active.yaml');
		const visibilityBase = 'currentContext: local\nservices: []\nprompts:\n  greet:\n    template: Hello {{name}}\n';
		const visibilityActive = 'services:\n  - name: system\n    type: system\n';
		await writeFile(visibilityFile, visibilityBase);
		await writeFile(activeFile, visibilityActive);
		const visibleCall = (...argv: string[]) =>
			exec(process.execPath, ['dist/cli.js', '--config', visibilityFile, ...argv], {
				cwd,
				env: { ...process.env, HOME: directory, WOCTL_CONTEXT: '' },
			});
		expect((await visibleCall('--help')).stdout).not.toMatch(/^\s+system\s/mu);
		expect((await visibleCall('prompt', '--var', 'name=Node', 'render', 'greet')).stdout.trim()).toBe('Hello Node');
		await expect(visibleCall('system', 'info')).rejects.toMatchObject({ code: 2 });
		expect((await visibleCall('--context', 'active', '--help')).stdout).toMatch(/^\s+system\s/mu);
		expect(JSON.parse((await visibleCall('system', 'echo', 'active', '-cactive', '--json')).stdout)).toEqual({
			text: 'active',
		});
		expect(await readFile(visibilityFile, 'utf8')).toBe(visibilityBase);
		expect(await readFile(activeFile, 'utf8')).toBe(visibilityActive);
		await writeFile(activeFile, 'services: []\n');
		expect((await visibleCall('--context', 'active', '--help')).stdout).not.toMatch(/^\s+system\s/mu);
		await expect(visibleCall('system', 'info', '--context', 'active')).rejects.toMatchObject({ code: 2 });
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});

it('runs offline diagnostics and log flags in the actual Node build', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'wocli-diagnostics-built-test-'));
	try {
		const config = join(directory, 'config.yaml');
		await writeFile(
			config,
			[
				'services:',
				'  - name: system',
				'    type: system',
				'  - name: future',
				'    type: future',
				'  - name: disabled',
				'    type: system',
				'    disabled: true',
				'defaults:',
				'  services:',
				'    system: future',
			].join('\n'),
		);
		const call = (...argv: string[]) =>
			exec(process.execPath, ['dist/cli.js', '--config', config, ...argv], {
				cwd,
				env: { ...process.env, WOCTL_CONTEXT: '' },
			});
		const info = await call('info', '--json', '--verbose');
		const value = JSON.parse(info.stdout);
		expect(value).toMatchObject({
			configPath: config,
			services: { configured: 3, enabled: 2, disabled: 1, unsupported: 1 },
		});
		expect(info.stderr).toMatch(/\[info\]/u);
		const check = (await call('service', 'verify', '--json').catch((error) => error)) as {
			code: number;
			stdout: string;
		};
		expect(check.code).toBe(1);
		expect(JSON.parse(check.stdout)).toMatchObject({ ok: false });
		const relaxed = (await call('service', 'verify', '--strict').catch((error) => error)) as { code: number };
		expect(relaxed.code).toBe(1);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});
