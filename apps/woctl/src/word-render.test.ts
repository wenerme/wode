import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CliUsageError } from '@wener/common/cli';
import { WordDocumentError } from 'common/word';
import { expect, it, vi } from 'vitest';
import {
	createDocxFixture,
	createWordReportFixture,
	WordFixtureImage,
	wordFixtureParagraph,
} from '../../../packages/common/src/word/document.fixture';
import { createNativePaths, NATIVE_WRITE_POLICIES, removeNativeFile, writeNativeFile } from './native/file-output';
import { createWebCli } from './web';

function io() {
	return {
		signal: new AbortController().signal,
		stdout: vi.fn<(text: string) => void>(),
		stderr: vi.fn<(text: string) => void>(),
	};
}

it('renders a Word document through the same Markdown, table and image renderers without opening external references', async () => {
	const data = createWordReportFixture();
	const readBytes = vi.fn(async () => data);
	const loadMarkdownImage = vi.fn();
	const fetch = vi.fn<typeof globalThis.fetch>();
	const cli = createWebCli({ readBytes, loadMarkdownImage, fetch });
	const output = io();
	await cli.execute(['render', 'report.DOCX', '--no-color'], output);
	const text = output.stdout.mock.lastCall![0];
	expect(text).toContain('# Report\n\n## Overview');
	expect(text).toContain('Plain text & literal <tag>.');
	expect(text).toContain('│ 中文 │ 1   │');
	expect(text).toContain('![图](assets/image-1.png)');
	expect(readBytes).toHaveBeenCalledExactlyOnceWith(
		'@report.DOCX',
		expect.objectContaining({ maxBytes: 16 * 1024 * 1024 }),
	);
	await cli.execute(['render', '@report.DOCX', '--image', 'kitty'], output);
	expect(output.stdout.mock.lastCall![0]).toContain('\x1b_Ga=T,f=100');
	await cli.execute(['render', 'report.DOCX', '--image', 'kitty', '--max-image-bytes', '1'], output);
	expect(output.stdout.mock.lastCall![0]).not.toContain('\x1b_G');
	await cli.execute(['render', 'report.DOCX', '--image', 'kitty', '--format', 'text'], output);
	expect(output.stdout.mock.lastCall![0]).not.toContain('\x1b');
	expect(loadMarkdownImage).not.toHaveBeenCalled();
	expect(fetch).not.toHaveBeenCalled();
});

it('exports raw Markdown and structured metadata and recognizes DOCX stdin with a single read', async () => {
	const readBytes = vi.fn(async () => createWordReportFixture());
	const cli = createWebCli({ readBytes });
	const output = io();
	await cli.execute(['render', '-', '--format', 'md'], output);
	const md = output.stdout.mock.lastCall![0];
	expect(md).toContain('# Report\n\n## Overview\n\nPlain text');
	expect(md).toContain('| Item | Qty |\n| --- | --- |');
	expect(md).toContain('![图](assets/image-1.png)');
	expect(readBytes).toHaveBeenCalledOnce();
	expect(output.stderr.mock.calls.flat().join('\n')).toContain('--media-dir');
	await cli.execute(['render', '-', '--input', 'docx', '--format', 'json'], output);
	const result = JSON.parse(output.stdout.mock.lastCall![0]);
	expect(result).toEqual({
		kind: 'word.read',
		input: 'docx',
		markdown: md.trimEnd(),
		images: [
			{
				href: 'assets/image-1.png',
				filename: 'image-1.png',
				mediaType: 'image/png',
				sizeBytes: WordFixtureImage.byteLength,
			},
		],
		warnings: [],
	});
	await cli.execute(['render', '-', '--input', 'docx', '--format', 'jsonl'], output);
	expect(output.stdout.mock.lastCall![0].trim().split('\n')).toHaveLength(1);
});

it('preserves line and paragraph boundaries in a multi-paragraph Word table cell', async () => {
	const paragraph = wordFixtureParagraph;
	const cell = paragraph('北京') + '<x:p><x:r><x:t>上海</x:t><x:br/><x:t>深圳</x:t></x:r></x:p>';
	const data = createDocxFixture(
		`<x:tbl><x:tr><x:trPr><x:tblHeader/></x:trPr><x:tc>${paragraph('Cities')}</x:tc></x:tr><x:tr><x:tc>${cell}</x:tc></x:tr></x:tbl>`,
	);
	const cli = createWebCli({ readBytes: async () => data });
	const output = io();
	await cli.execute(['render', 'report.docx', '--format', 'md'], output);
	expect(output.stdout.mock.lastCall![0]).toBe('| Cities |\n| --- |\n| 北京<br>上海<br>深圳 |\n');
	for (const format of ['terminal', 'text']) {
		await cli.execute(['render', 'report.docx', '--format', format, '--no-color'], output);
		expect(output.stdout.mock.lastCall![0]).toContain('│ 北京   │\n│ 上海   │\n│ 深圳   │');
	}
});

it('preserves visible text in adjacent Word runs carrying identical formatting', async () => {
	const run = (value: string) => `<x:r><x:rPr><x:b/></x:rPr><x:t>${value}</x:t></x:r>`;
	const data = createDocxFixture(`<x:p>${run('季度')}${run('报告')}</x:p>`);
	const cli = createWebCli({ readBytes: async () => data });
	const output = io();
	await cli.execute(['render', 'runs.docx', '--format', 'md'], output);
	expect(output.stdout.mock.lastCall![0]).toBe('**季度报告**\n');
	await cli.execute(['render', 'runs.docx', '--format', 'text'], output);
	expect(output.stdout.mock.lastCall![0]).toBe('季度报告\n');
});

it('requires the legacy converter only for .doc and rejects ambiguous compound documents on auto stdin', async () => {
	const data = Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
	const readBytes = vi.fn(async () => data);
	const output = io();
	await expect(createWebCli({ readBytes }).execute(['render', 'report.doc'], output)).rejects.toThrow('LibreOffice');
	expect(readBytes).not.toHaveBeenCalled();
	const convertLegacyWordToDocx = vi.fn(async () => createDocxFixture(wordFixtureParagraph('Legacy Word')));
	const cli = createWebCli({ readBytes, convertLegacyWordToDocx });
	await cli.execute(['render', '-', '--input', 'doc'], output);
	expect(convertLegacyWordToDocx).toHaveBeenCalledExactlyOnceWith(
		data,
		expect.objectContaining({ signal: expect.any(AbortSignal) }),
	);
	expect(output.stdout.mock.lastCall![0]).toBe('Legacy Word\n');
	await expect(cli.execute(['render', '-'], output)).rejects.toThrow('--input doc');
	expect(convertLegacyWordToDocx).toHaveBeenCalledOnce();
});

it('rejects unsupported options and invalid input before writing any file', async () => {
	const readBytes = vi.fn(async () => Uint8Array.of(1, 2, 3, 4));
	const writeText = vi.fn();
	const convertLegacyWordToDocx = vi.fn();
	const cli = createWebCli({ readBytes, writeText, convertLegacyWordToDocx });
	const output = io();
	await expect(cli.execute(['render', 'report.docx', '--format', 'csv'], output)).rejects.toThrow('Word output format');
	await expect(cli.execute(['render', 'report.docx', '--media-dir', 'assets'], output)).rejects.toThrow(
		'Markdown output',
	);
	await expect(
		cli.execute(['render', 'report.docx', '--format', 'md', '--media-dir', 'assets'], output),
	).rejects.toThrow('safe media export');
	await expect(cli.execute(['render', '--input', 'docx', '--text', 'hello'], output)).rejects.toThrow(
		'Word rendering requires',
	);
	expect(readBytes).not.toHaveBeenCalled();
	await expect(cli.execute(['render', 'report.doc', '-o', 'out.md'], output)).rejects.toThrow('Invalid legacy Word');
	await expect(cli.execute(['render', 'report.docx', '-o', 'out.md'], output)).rejects.toThrow('Word document');
	expect(convertLegacyWordToDocx).not.toHaveBeenCalled();
	expect(writeText).not.toHaveBeenCalled();
});

it('exports embedded assets with document-relative references and exclusive file creation', async () => {
	const root = await mkdtemp(join(tmpdir(), 'woctl-word-render-'));
	const output = io();
	const readBytes = vi.fn(async () => createWordReportFixture());
	const cli = createWebCli({
		readBytes,
		paths: createNativePaths(root),
		writeBytes: writeNativeFile,
		writePolicies: NATIVE_WRITE_POLICIES,
	});
	try {
		const dest = join(root, 'docs', 'report.md');
		const media = join(root, 'my assets');
		const argv = ['render', 'report.docx', '--format', 'md', '-o', dest, '--media-dir', media];
		await cli.execute(argv, output);
		expect(await readFile(dest, 'utf8')).toContain('![图](../my%20assets/image-1.png)');
		const image = join(media, 'image-1.png');
		expect(new Uint8Array(await readFile(image))).toEqual(WordFixtureImage);
		await writeFile(image, 'existing');
		await expect(cli.execute(argv, output)).rejects.toThrow('already exists');
		expect(await readFile(image, 'utf8')).toBe('existing');
		await expect(
			cli.execute(['render', 'report.docx', '--format', 'md', '-o', image, '--media-dir', media], output),
		).rejects.toThrow('conflicts');
		await writeFile(dest, 'existing Markdown');
		await expect(cli.execute(['render', 'report.docx', '--format', 'md', '-o', dest], output)).rejects.toThrow(
			'already exists',
		);
		expect(await readFile(dest, 'utf8')).toBe('existing Markdown');
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

it('bounds and closes ranged inputs, including on size and version errors', async () => {
	const data = createDocxFixture(wordFixtureParagraph('ranged'));
	const read = vi.fn(async () => data);
	const close = vi.fn(async () => {});
	const stat = vi.fn(async () => ({ size: data.byteLength, version: 'v2' }));
	let size = 16 * 1024 * 1024 + 1;
	const cli = createWebCli({ openBytes: async () => ({ size, version: 'v1', read, close, stat }) });
	await expect(cli.execute(['render', 'large.docx'], io())).rejects.toThrow('size limit');
	expect(read).not.toHaveBeenCalled();
	expect(close).toHaveBeenCalledTimes(1);
	size = data.byteLength;
	await expect(cli.execute(['render', 'large.docx'], io())).rejects.toThrow('changed');
	expect(close).toHaveBeenCalledTimes(2);
	stat.mockResolvedValueOnce({ size: data.byteLength, version: 'v1' });
	const output = io();
	await cli.execute(['render', 'large.docx'], output);
	expect(output.stdout.mock.lastCall![0]).toBe('ranged\n');
	expect(close).toHaveBeenCalledTimes(3);
});

it('supports --json and --compact on Word rendering', async () => {
	const cli = createWebCli({ readBytes: async () => createWordReportFixture() });
	const output = io();
	await cli.execute(['render', 'report.docx', '--json', '--compact'], output);
	const raw = output.stdout.mock.lastCall![0];
	expect(raw.trim().split('\n')).toHaveLength(1);
	expect(JSON.parse(raw)).toMatchObject({ kind: 'word.read', input: 'docx' });
});

it('validates --media-dir as a folder and avoids orphaned images when -o exists or export fails', async () => {
	const root = await mkdtemp(join(tmpdir(), 'woctl-word-media-'));
	try {
		const hostBase = {
			paths: createNativePaths(root),
			writeBytes: writeNativeFile,
			removeFile: removeNativeFile,
			writePolicies: NATIVE_WRITE_POLICIES,
		};
		const notADir = join(root, 'not-a-dir');
		await writeFile(notADir, 'file');

		// Non-directory --media-dir with images fails cleanly with CliUsageError and writes no output file.
		const destWithImg = join(root, 'with-img.md');
		const cliWithImg = createWebCli({ ...hostBase, readBytes: async () => createWordReportFixture() });
		await expect(
			cliWithImg.execute(['render', 'report.docx', '--format', 'md', '-o', destWithImg, '--media-dir', notADir], io()),
		).rejects.toBeInstanceOf(CliUsageError);
		await expect(readFile(destWithImg)).rejects.toMatchObject({ code: 'ENOENT' });

		// Non-directory --media-dir with zero images also fails cleanly with CliUsageError.
		const destNoImg = join(root, 'no-img.md');
		const cliNoImg = createWebCli({
			...hostBase,
			readBytes: async () => createDocxFixture(wordFixtureParagraph('Plain text')),
		});
		await expect(
			cliNoImg.execute(['render', 'plain.docx', '--format', 'md', '-o', destNoImg, '--media-dir', notADir], io()),
		).rejects.toBeInstanceOf(CliUsageError);
		await expect(readFile(destNoImg)).rejects.toMatchObject({ code: 'ENOENT' });

		// Existing -o must not leave orphaned images in --media-dir.
		const existingOut = join(root, 'existing.md');
		const freshMedia = join(root, 'fresh-media');
		await writeFile(existingOut, 'keep me');
		await expect(
			cliWithImg.execute(
				['render', 'report.docx', '--format', 'md', '-o', existingOut, '--media-dir', freshMedia],
				io(),
			),
		).rejects.toThrow('already exists');
		expect(await readFile(existingOut, 'utf8')).toBe('keep me');
		await expect(readFile(join(freshMedia, 'image-1.png'))).rejects.toMatchObject({ code: 'ENOENT' });

		// Existing media asset rolls back the newly written -o file via removeFile.
		const rollbackOut = join(root, 'rollback.md');
		const busyMedia = join(root, 'busy-media');
		await createNativePaths(root).directory(busyMedia);
		await writeFile(join(busyMedia, 'image-1.png'), 'keep image');
		await expect(
			cliWithImg.execute(
				['render', 'report.docx', '--format', 'md', '-o', rollbackOut, '--media-dir', busyMedia],
				io(),
			),
		).rejects.toThrow('already exists');
		expect(await readFile(join(busyMedia, 'image-1.png'), 'utf8')).toBe('keep image');
		await expect(readFile(rollbackOut)).rejects.toMatchObject({ code: 'ENOENT' });
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

it('maps runtime legacy .doc WordDocumentError to Error (exit 1) and input errors to CliUsageError (exit 2)', async () => {
	const ole = Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
	const runtimeErr = Object.assign(new WordDocumentError('LibreOffice conversion failed'), { kind: 'runtime' });
	const cliRuntime = createWebCli({
		readBytes: async () => ole,
		convertLegacyWordToDocx: async () => {
			throw runtimeErr;
		},
	});
	const caughtRuntime = await cliRuntime.execute(['render', 'legacy.doc'], io()).catch((e: unknown) => e);
	expect(caughtRuntime).toBeInstanceOf(Error);
	expect(caughtRuntime).not.toBeInstanceOf(CliUsageError);
	expect((caughtRuntime as Error).message).toBe('LibreOffice conversion failed');

	const inputErr = Object.assign(new WordDocumentError('LibreOffice (soffice) is not available'), { kind: 'input' });
	const cliInput = createWebCli({
		readBytes: async () => ole,
		convertLegacyWordToDocx: async () => {
			throw inputErr;
		},
	});
	await expect(cliInput.execute(['render', 'legacy.doc'], io())).rejects.toBeInstanceOf(CliUsageError);
});
