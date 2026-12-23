import { CliUsageError } from '@wener/common/cli';
import { describeTerminalImage } from 'common/tui';
import { describe, expect, it, vi } from 'vitest';
import { createWebCli } from '../web';

describe('render commands', () => {
	it('does not load service configuration for embedded render or its help', async () => {
		const load = vi.fn(async () => {
			throw new Error('render must not load service configuration');
		});
		const cli = createWebCli({ config: { load, save: vi.fn() } });
		const stdout = vi.fn();
		const io = { signal: new AbortController().signal, stdout };
		await cli.executeLine('md --text "# Offline"', io);
		expect(stdout).toHaveBeenLastCalledWith('# Offline\n');
		await cli.executeLine('render --help', io);
		expect(stdout.mock.lastCall?.[0]).toContain('Usage: woctl render');
		expect(load).not.toHaveBeenCalled();
	});
	it('uses host stdin/file ports and supports output file semantics', async () => {
		const stdout = vi.fn();
		const writeText = vi.fn(async (_path: string, _content: string) => {});
		const cli = createWebCli({ readText: async () => '{"n":1}', writeText });
		const io = { signal: new AbortController().signal, stdout };
		await cli.executeLine('render package.json', io);
		expect(stdout).toHaveBeenLastCalledWith('{\n  "n": 1\n}\n');
		await cli.executeLine('render - --input json --format yaml -o output.yaml', io);
		expect(writeText).toHaveBeenCalledWith('output.yaml', 'n: 1\n', expect.objectContaining({ signal: io.signal }));
	});
	it('runs inline Markdown offline and rejects invalid render arguments before writing', async () => {
		const stdout = vi.fn();
		const cli = createWebCli();
		const io = { signal: new AbortController().signal, stdout };
		await cli.executeLine('md --text "# Title" --no-color', io);
		expect(stdout).toHaveBeenLastCalledWith('# Title\n');
		await expect(cli.executeLine('render --text hello --width 0', io)).rejects.toThrow('width');
		await expect(cli.executeLine('render --text hello -o output.txt', io)).rejects.toThrow('file output');
	});
	it('renders Mermaid and Markdown tables through host input and preserves explicit raw Markdown output', async () => {
		const markdown =
			'# Report\n\n## Flow\n\n```mermaid\nflowchart LR\n A[Start] --> B[Done]\n```\n\n| State | Count |\n| --- | ---: |\n| Ready | 1 |\n';
		const stdout = vi.fn();
		const writeText = vi.fn(async (_path: string, _content: string) => {});
		const cli = createWebCli({ readText: async () => markdown, writeText });
		const io = {
			signal: new AbortController().signal,
			stdout,
			outputDefaults: { format: 'json' as const, compact: true },
		};
		await cli.executeLine('render report.md --no-color --width 60', io);
		const text = stdout.mock.lastCall?.[0];
		expect(text).toContain('# Report\n\n## Flow\n');
		expect(text).toContain('│ Start ├───▶│ Done │');
		expect(text).toContain('┌───────┬───────┐');
		await cli.executeLine('md - --format md -o report-copy.md', io);
		expect(writeText).toHaveBeenCalledWith('report-copy.md', markdown, expect.objectContaining({ signal: io.signal }));
	});
	it('accepts latex or tex as explicit input without changing Markdown source export', async () => {
		const stdout = vi.fn();
		const cli = createWebCli();
		const io = { signal: new AbortController().signal, stdout };
		await cli.execute(['render', '--input', 'latex', '--text', String.raw`\frac{x^2+1}{x-1}`], io);
		expect(stdout).toHaveBeenLastCalledWith('x²+1\n────\nx-1\n');
		await cli.execute(['render', '--input', 'tex', '--text', String.raw`\alpha^2`], io);
		expect(stdout).toHaveBeenLastCalledWith('α²\n');
	});
	it('uses host capabilities and an explicit local image port, without fetching remote references', async () => {
		const png = Uint8Array.from(
			atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='),
			(c) => c.charCodeAt(0),
		);
		const info = describeTerminalImage(png, 'logo.png')!;
		const source =
			'![logo](assets/logo.png)\n\n![remote](https://example.test/a.png)\n\n[docs](https://example.test/docs)';
		const stdout = vi.fn();
		const fetch = vi.fn<typeof globalThis.fetch>();
		const loadMarkdownImage = vi.fn(async () => ({ ...info, image: { data: png } }));
		const writeText = vi.fn(async (_path: string, _content: string) => {});
		const cli = createWebCli({
			term: { kind: 'virtual', stdoutIsTTY: true, capabilities: { images: 'kitty', hyperlinks: true } },
			readText: async () => source,
			loadMarkdownImage,
			writeText,
			fetch,
		});
		const io = { signal: new AbortController().signal, stdout };
		await cli.execute(['render', 'docs/report.md'], io);
		expect(stdout.mock.lastCall?.[0]).toContain('\x1b_G');
		expect(stdout.mock.lastCall?.[0]).toContain('\x1b]8;;https://example.test/docs');
		expect(loadMarkdownImage).toHaveBeenCalledExactlyOnceWith(
			'assets/logo.png',
			expect.objectContaining({ source: 'docs/report.md', protocol: 'kitty' }),
		);
		expect(fetch).not.toHaveBeenCalled();
		loadMarkdownImage.mockClear();
		await cli.execute(['render', 'docs/report.md', '--image', 'never', '--link', 'never'], io);
		expect(stdout.mock.lastCall?.[0]).toContain('![logo](assets/logo.png)');
		expect(stdout.mock.lastCall?.[0]).not.toContain('\x1b_G');
		expect(stdout.mock.lastCall?.[0]).not.toContain('\x1b]8;');
		await cli.execute(['render', 'docs/report.md', '--image', 'always', '--link', 'always', '--format', 'text'], io);
		expect(stdout.mock.lastCall?.[0]).not.toContain('\x1b');
		await cli.execute(['render', 'docs/report.md', '--image', 'always', '--link', 'always', '-o', 'out.txt'], io);
		expect(writeText.mock.lastCall?.[1]).not.toContain('\x1b');
		expect(loadMarkdownImage).not.toHaveBeenCalled();
	});
	it('renders standalone images using the existing bounded binary port or text fallback', async () => {
		const gif = Uint8Array.from(atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'), (c) =>
			c.charCodeAt(0),
		);
		const readBytes = vi.fn(async () => gif);
		const stdout = vi.fn();
		const cli = createWebCli({ readBytes, env: { TERM_PROGRAM: 'iTerm.app' }, term: { stdoutIsTTY: false } });
		const io = { signal: new AbortController().signal, stdout };
		await cli.execute(['render', 'logo.gif'], io);
		expect(stdout.mock.lastCall?.[0]).toBe('![Image: logo.gif image/gif 1x1](logo.gif)\n');
		expect(readBytes).toHaveBeenCalledWith('@logo.gif', expect.objectContaining({ maxBytes: 4 * 1024 * 1024 }));
		await cli.execute(['render', '-', '--input', 'image', '--image', 'iterm2', '--image-width', '12'], io);
		expect(stdout.mock.lastCall?.[0]).toContain('\x1b]1337;File=inline=1;width=1;height=1');
		await cli.execute(['render', '-', '--image', 'iterm2'], io);
		expect(stdout.mock.lastCall?.[0]).toContain('\x1b]1337;File=inline=1');
		await expect(cli.execute(['render', '-', '--max-image-bytes', '1'], io)).rejects.toThrow(
			'Image input exceeds size limit',
		);
		await cli.execute(['render', 'logo.gif', '--image', 'kitty'], io);
		expect(stdout.mock.lastCall?.[0]).not.toContain('\x1b_G');
		await expect(cli.execute(['render', 'logo.gif', '--image-height', '0'], io)).rejects.toThrow('image-height');
	});
	it('reads auto stdin exactly once and retains the text and structured-data paths', async () => {
		const source = new TextEncoder().encode('# Title\n\ntext');
		const readBytes = vi.fn(async () => source);
		const readText = vi.fn(async () => {
			throw new Error('stdin must not be read twice');
		});
		const stdout = vi.fn();
		const cli = createWebCli({ readBytes, readText });
		await cli.execute(['render', '-'], { signal: new AbortController().signal, stdout });
		expect(readBytes).toHaveBeenCalledOnce();
		expect(readText).not.toHaveBeenCalled();
		expect(stdout.mock.lastCall?.[0]).toBe('# Title\n\ntext\n');
	});
	it('does not consume the retained image budget on unresolved or metadata-only references', async () => {
		const png = Uint8Array.from(
			atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='),
			(c) => c.charCodeAt(0),
		);
		const info = describeTerminalImage(png, 'valid.png')!;
		const missing = Array.from({ length: 5 }, (_, i) => `![](missing-${i}.png)`);
		const metadata = Array.from({ length: 5 }, (_, i) => `![](meta-${i}.png)`);
		const loadMarkdownImage = vi.fn(async (href: string) =>
			href.startsWith('missing')
				? undefined
				: href.startsWith('meta')
					? { ...info, filename: href }
					: { ...info, image: { data: png } },
		);
		const stdout = vi.fn();
		const cli = createWebCli({ loadMarkdownImage });
		await cli.execute(['md', '--text', [...missing, ...metadata, '![](valid.png)'].join('\n\n'), '--image', 'kitty'], {
			signal: new AbortController().signal,
			stdout,
		});
		expect(loadMarkdownImage).toHaveBeenCalledTimes(11);
		expect(stdout.mock.lastCall?.[0]).toContain('\x1b_Ga=T,f=100');
		expect(stdout.mock.lastCall?.[0]).toContain('meta-4.png image/png 1x1');
	});
	it('enriches unnamed image references on unsupported interactive terminals without probing in pipe mode', async () => {
		const loadMarkdownImage = vi.fn(async (href: string) => ({
			filename: href,
			mimeType: 'image/png' as const,
			widthPx: 20,
			heightPx: 10,
		}));
		const stdout = vi.fn();
		const source = '![](a.png)\n\n![logo](b.png)';
		const cli = createWebCli({
			term: { kind: 'tty', stdoutIsTTY: true },
			env: { TERM: 'xterm-256color' },
			loadMarkdownImage,
		});
		const io = { signal: new AbortController().signal, stdout };
		await cli.execute(['md', '--text', source], io);
		expect(loadMarkdownImage).toHaveBeenCalledExactlyOnceWith('a.png', expect.objectContaining({ protocol: null }));
		expect(stdout.mock.lastCall?.[0]).toContain('Image: a.png image/png 20x10');
		expect(stdout.mock.lastCall?.[0]).toContain('![logo](b.png)');
		loadMarkdownImage.mockClear();
		await cli.execute(['md', '--text', source], { ...io, term: { stdoutIsTTY: false } });
		expect(loadMarkdownImage).not.toHaveBeenCalled();
		await cli.execute(['md', '--text', source, '--image', 'never'], io);
		expect(loadMarkdownImage).not.toHaveBeenCalled();
	});
	it('maps --json to json format, rejects conflicting --format, and forwards --compact and --width to renderDocument', async () => {
		const stdout = vi.fn();
		const renderDocument = vi.fn(async () => '{"ok":true}\n');
		const cli = createWebCli({ readText: async () => 'a: 1\n', renderDocument });
		const io = { signal: new AbortController().signal, stdout };
		await cli.execute(['render', 'data.yaml', '--json'], io);
		expect(JSON.parse(stdout.mock.lastCall?.[0])).toEqual({ a: 1 });
		await cli.execute(['render', 'data.yaml', '--json', '--format', 'json'], io);
		expect(JSON.parse(stdout.mock.lastCall?.[0])).toEqual({ a: 1 });
		await expect(cli.execute(['render', 'data.yaml', '--json', '--format', 'yaml'], io)).rejects.toThrow(CliUsageError);
		await cli.execute(['render', 'sample.pdf', '--json', '--compact', '--width', '72'], io);
		expect(renderDocument).toHaveBeenCalledExactlyOnceWith(
			'sample.pdf',
			expect.objectContaining({ input: 'pdf', format: 'json', compact: true, width: 72 }),
		);
	});
	it('keeps md scoped to text and never dispatches PDF or XLSX to renderDocument via --input auto', async () => {
		const stdout = vi.fn();
		const renderDocument = vi.fn(async () => 'document');
		const readText = vi.fn(async () => '# Plain text');
		const cli = createWebCli({ readText, renderDocument });
		const io = { signal: new AbortController().signal, stdout };
		await cli.execute(['md', '--input', 'auto', 'sample.pdf'], io);
		await cli.execute(['md', '--input', 'auto', 'sample.xlsx'], io);
		expect(renderDocument).not.toHaveBeenCalled();
		expect(readText).toHaveBeenCalledTimes(2);
	});
	it('uses openBytes for standalone image files with size and concurrent-change checks', async () => {
		const gif = Uint8Array.from(atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'), (c) =>
			c.charCodeAt(0),
		);
		const read = vi.fn(async () => gif);
		const close = vi.fn(async () => {});
		const stat = vi.fn(async () => ({ size: gif.byteLength, version: 'v2' }));
		let size = 4 * 1024 * 1024 + 1;
		const readBytes = vi.fn(async () => {
			throw new Error('readBytes should not be called when openBytes is available');
		});
		const cli = createWebCli({
			openBytes: async () => ({ size, version: 'v1', read, close, stat }),
			readBytes,
		});
		const stdout = vi.fn();
		const io = { signal: new AbortController().signal, stdout };
		await expect(cli.execute(['render', 'large.gif'], io)).rejects.toThrow('size limit');
		expect(read).not.toHaveBeenCalled();
		expect(close).toHaveBeenCalledTimes(1);
		size = gif.byteLength;
		await expect(cli.execute(['render', 'changed.gif'], io)).rejects.toThrow('changed');
		expect(close).toHaveBeenCalledTimes(2);
		stat.mockResolvedValueOnce({ size: gif.byteLength, version: 'v1' });
		await cli.execute(['render', 'logo.gif'], io);
		expect(stdout.mock.lastCall?.[0]).toBe('![Image: logo.gif image/gif 1x1](logo.gif)\n');
		expect(close).toHaveBeenCalledTimes(3);
		expect(readBytes).not.toHaveBeenCalled();
	});
});
