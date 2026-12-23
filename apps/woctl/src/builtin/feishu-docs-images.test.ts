import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createCli } from '../createCli';
import { createNativeHost } from '../native';
import { createNativePaths } from '../native/file-output';

/**
 * `docs write` with a local image through the real registration and the Node host's file ports, in a temporary
 * folder: the image path is relative to the Markdown file, a preview only measures it, and the real write uploads
 * its bytes into the image block the batch created before setting it there.
 */
const DOC = 'doxcnImageWriteImageWr';
const options = { appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}' };

it('uploads a local image next to the Markdown file into its block, and previews it without reading it', async () => {
	const root = await realpath(await mkdtemp(join(tmpdir(), 'woctl-docs-image-')));
	try {
		await mkdir(join(root, 'notes/attachments'), { recursive: true });
		const markdown = join(root, 'notes/plan.md');
		await writeFile(markdown, 'Intro\n\n![chart](attachments/chart.png)\n');
		await writeFile(join(root, 'notes/attachments/chart.png'), new Uint8Array([137, 80, 78, 71, 1, 2]));
		const remote = { revision: 3 };
		const seen: { route: string; query: Record<string, string>; body: unknown }[] = [];
		const requests = vi.fn<typeof fetch>(async (request, init) => {
			const url = new URL(String(request));
			if (url.pathname.endsWith('/tenant_access_token/internal'))
				return Response.json({ code: 0, tenant_access_token: 'fixture-tenant' });
			const route = `${init?.method ?? 'GET'} ${url.pathname.slice('/open-apis/'.length)}`;
			const body =
				init?.body instanceof FormData
					? Object.fromEntries(
							[...(init.body.entries() as Iterable<[string, unknown]>)].map(([key, value]) => [
								key,
								value instanceof Blob ? `<${value.size} bytes>` : value,
							]),
						)
					: typeof init?.body === 'string'
						? JSON.parse(init.body)
						: undefined;
			seen.push({ route, query: Object.fromEntries(url.searchParams), body });
			const data = (value: unknown) => Response.json({ code: 0, data: value });
			const base = `docx/v1/documents/${DOC}`;
			if (route === 'POST docx/v1/documents/blocks/convert')
				return data({
					first_level_block_ids: ['t', 'i'],
					blocks: [
						{ block_id: 't', block_type: 2, text: { elements: [{ text_run: { content: 'Intro' } }] } },
						{ block_id: 'i', block_type: 27, image: { token: '' } },
					],
					block_id_to_image_urls: [{ block_id: 'i', image_url: 'attachments/chart.png' }],
				});
			if (route === `GET ${base}`) return data({ document: { revision_id: remote.revision } });
			if (route === `GET ${base}/blocks/${DOC}`) return data({ block: { block_id: DOC, children: [] } });
			if (route === `POST ${base}/blocks/${DOC}/descendant`)
				return data({
					document_revision_id: ++remote.revision,
					block_id_relations: [
						{ temporary_block_id: 't', block_id: 'blk_text' },
						{ temporary_block_id: 'i', block_id: 'blk_image' },
					],
				});
			if (route === 'POST drive/v1/medias/upload_all') return data({ file_token: 'boxcnChartMedia' });
			if (route === `PATCH ${base}/blocks/blk_image`) return data({ block: {}, document_revision_id: ++remote.revision });
			throw new Error(`Unexpected fixture route: ${route}`);
		});
		const host = createNativeHost({ config: join(root, 'woctl.yaml') });
		const cli = createCli({
			config: createMemoryCliConfigStore({ services: [{ name: 'work', type: 'feishu', readOnly: false, options }] }),
			fetch: requests,
			getEnv: (name) => (name === 'APP_ID' ? 'cli_fixture' : 'fixture-secret'),
			readText: host.readText,
			openBytes: host.openBytes,
			paths: createNativePaths(root),
		});
		const stdout: string[] = [];
		const io = { signal: new AbortController().signal, stdout: (text: string) => stdout.push(text), stderr: () => {} };
		await cli.executeLine(`feishu docs write ${DOC} --markdown @${markdown} --dry-run --json`, io);
		expect(JSON.parse(stdout.join(''))).toMatchObject({ dryRun: true, images: { count: 1, bytes: 6 } });
		expect(requests).not.toHaveBeenCalled();
		stdout.length = 0;
		await cli.executeLine(`feishu docs write ${DOC} --markdown @${markdown} --yes --json`, io);
		expect(seen.map((entry) => entry.route)).toEqual([
			'POST docx/v1/documents/blocks/convert',
			`GET docx/v1/documents/${DOC}`,
			`GET docx/v1/documents/${DOC}/blocks/${DOC}`,
			`POST docx/v1/documents/${DOC}/blocks/${DOC}/descendant`,
			'POST drive/v1/medias/upload_all',
			`PATCH docx/v1/documents/${DOC}/blocks/blk_image`,
		]);
		expect(seen[4]!.body).toEqual({
			file_name: 'chart.png',
			parent_type: 'docx_image',
			parent_node: 'blk_image',
			size: '6',
			extra: `{"drive_route_token":"${DOC}"}`,
			file: '<6 bytes>',
		});
		expect(seen[5]!.body).toEqual({ replace_image: { token: 'boxcnChartMedia' } });
		expect(JSON.parse(stdout.join(''))).toMatchObject({ document_revision_id: 5 });
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
