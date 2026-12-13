import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { expect, it } from 'vitest';
import { createWordReportFixture } from '../../../packages/common/src/word/document.fixture';

it('builds and executes the Web SDK without process, Buffer, require or Node providers', async () => {
	const bundle = await build({
		entryPoints: [fileURLToPath(new URL('./web/index.ts', import.meta.url))],
		bundle: true,
		platform: 'browser',
		format: 'iife',
		globalName: 'Wocli',
		write: false,
		metafile: true,
	});
	const inputs = Object.keys(bundle.metafile?.inputs ?? {});
	expect(inputs.some((path) => /commander|@orpc\/server|mikro-orm|src\/node\//.test(path))).toBe(false);
	const lines: string[] = [];
	const sandbox = {
		lines,
		wordFixture: [...createWordReportFixture()],
		AbortController,
		AbortSignal,
		TextEncoder,
		TextDecoder,
		URL,
		Headers,
		Response,
		Blob,
		Request,
		structuredClone,
		fetch: async () => {
			throw new Error('Offline test must not access the network');
		},
	};
	const result = runInNewContext(
		`${bundle.outputFiles[0].text}\n(async () => {
			const cli = Wocli.createCli({ config: Wocli.createMemoryCliConfigStore({ services: [{ name: 'system', type: 'system' }] }) });
			const io = {signal: new AbortController().signal, stdout: text => lines.push(text)};
			await cli.executeLine('system echo "web-bundle" --json', io);
			await cli.executeLine('system echo "agent-host"', {...io, outputDefaults: {format: 'json', compact: true}});
			await cli.execute(['markdown', '--text', ${JSON.stringify('# Web render\n\n## Graph\n\n```mermaid\nflowchart LR\n A[Start] --> B[Done]\n```\n\n| Name | Value |\n| --- | --- |\n| Item | 1 |\n\n$$\\frac{x^2+1}{x-1}$$')}], io);
			await cli.executeLine('prompt import greet --text "Hello {{name}}"', io);
			await cli.executeLine('prompt render greet --var name=web', io);
			await cli.executeLine('prompt --var name=web render greet', io);
			const virtual = Wocli.createCli({config: Wocli.createMemoryCliConfigStore({}), term: {kind:'virtual',stdoutIsTTY:true,capabilities:{hyperlinks:true,images:'kitty'}}, loadMarkdownImage: async (href) => ({mimeType:'image/png',widthPx:1,heightPx:1,filename:href,image:{data:Uint8Array.from(${JSON.stringify([...Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')])})}})});
			const media = [];
			await virtual.executeLine('md --text "![logo](logo.png)"', {...io, stdout: text => media.push(text)});
			await virtual.executeLine('md --text "[Docs](https://example.test/docs)"', {...io, stdout: text => media.push(text)});
			const word = [];
			const doc = Wocli.createWebCli({readBytes: async () => Uint8Array.from(wordFixture)});
			await doc.executeLine('render - --format md', {...io, stdout: text => word.push(text)});
			const config = Wocli.createMemoryCliConfigStore({
				currentContext: 'empty',
				contexts: {empty: {services: []}, active: {services: [{name: 'system', type: 'system'}]}}
			});
			const selected = Wocli.createCli({config});
			const localIO = {signal: new AbortController().signal, stdout: () => {}};
			const before = (await selected.describe()).map(command => command.name);
			await selected.executeLine('context use active', localIO);
			const after = (await selected.describe()).map(command => command.name);
			const overridden = (await selected.describe({context: 'empty'})).map(command => command.name);
			let blocked = false;
			try { await selected.executeLine('system info --context empty', localIO); }
			catch { blocked = true; }
			return {before, after, overridden, blocked, media, word};
		})()`,
		sandbox,
	);
	const visibility = await result;
	expect(visibility.before).not.toContain('system');
	expect(visibility.after).toContain('system');
	expect(visibility.overridden).not.toContain('system');
	expect(visibility.blocked).toBe(true);
	expect(visibility.media[0]).toContain('\x1b_Ga=T,f=100');
	expect(visibility.media[1]).toContain('\x1b]8;;https://example.test/docs');
	expect(visibility.word[0]).toContain('# Report\n\n## Overview');
	expect(visibility.word[0]).toContain('![图](assets/image-1.png)');
	expect(JSON.parse(lines[0] ?? '')).toEqual({ text: 'web-bundle' });
	expect(lines[1]).toBe('{"text":"agent-host"}\n');
	expect(lines[2]).toContain('# Web render\n\n## Graph\n');
	expect(lines[2]).toContain('│ Start ├───▶│ Done │');
	expect(lines[2]).toContain('┌──────┬───────┐');
	expect(lines[2]).toContain('x²+1\n────\nx-1\n');
	expect(lines.at(-1)).toBe('Hello web');
	expect(Object.hasOwn(sandbox, 'process')).toBe(false);
	expect(Object.hasOwn(sandbox, 'Buffer')).toBe(false);
	expect(Object.hasOwn(sandbox, 'require')).toBe(false);
});
