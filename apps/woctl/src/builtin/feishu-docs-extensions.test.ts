import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createCli } from '../createCli';
import { createNativeHost } from '../native';
import { createNativePaths } from '../native/file-output';

/**
 * `docs write` with a user mention and a callout through the real registration and the Node host, reading the
 * Markdown from a file: a preview counts them without any request, and the real write sends Feishu only markers to
 * convert, then a `mention_user` element and a callout block holding the converted paragraph.
 */
const DOC = 'doxcnMentionWriteMenti';
const ALICE = 'ou_0123456789abcdef0123456789abcdef';
const options = { appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}' };

it('writes a mention and a callout from a Markdown file, and previews them without a request', async () => {
	const root = await realpath(await mkdtemp(join(tmpdir(), 'woctl-docs-extensions-')));
	try {
		const markdown = join(root, 'notes.md');
		await writeFile(markdown, `Ask [@${ALICE}]\n\n> [!callout emoji_id=bulb background_color=5]\n> Remember this\n`);
		const remote = { revision: 3, converted: '' };
		const seen: { route: string; body: unknown }[] = [];
		const requests = vi.fn<typeof fetch>(async (request, init) => {
			const url = new URL(String(request));
			if (url.pathname.endsWith('/tenant_access_token/internal'))
				return Response.json({ code: 0, tenant_access_token: 'fixture-tenant' });
			const route = `${init?.method ?? 'GET'} ${url.pathname.slice('/open-apis/'.length)}`;
			const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
			seen.push({ route, body });
			const data = (value: unknown) => Response.json({ code: 0, data: value });
			const base = `docx/v1/documents/${DOC}`;
			if (route === 'POST docx/v1/documents/blocks/convert') {
				// One paragraph block per Markdown paragraph, as Feishu converts these.
				remote.converted = body.content;
				const paragraphs = (body.content as string).split(/\n{2,}/u);
				return data({
					first_level_block_ids: paragraphs.map((_, index) => `t${index}`),
					blocks: paragraphs.map((content, index) => ({
						block_id: `t${index}`,
						block_type: 2,
						text: { elements: [{ text_run: { content } }] },
					})),
				});
			}
			if (route === `GET ${base}`) return data({ document: { revision_id: remote.revision } });
			if (route === `GET ${base}/blocks/${DOC}`) return data({ block: { block_id: DOC, children: [] } });
			if (route === `POST ${base}/blocks/${DOC}/descendant`)
				return data({
					document_revision_id: ++remote.revision,
					block_id_relations: (body.children_id as string[]).map((id, index) => ({
						temporary_block_id: id,
						block_id: `blk_${index}`,
					})),
				});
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
		expect(JSON.parse(stdout.join(''))).toMatchObject({ dryRun: true, mentions: 1, callouts: 1 });
		expect(requests).not.toHaveBeenCalled();
		stdout.length = 0;
		expect(await cli.executeLine(`feishu docs write ${DOC} --markdown @${markdown} --yes --json`, io)).toEqual({
			exitCode: 0,
		});
		expect(seen.map((entry) => entry.route)).toEqual([
			'POST docx/v1/documents/blocks/convert',
			`GET docx/v1/documents/${DOC}`,
			`GET docx/v1/documents/${DOC}/blocks/${DOC}`,
			`POST docx/v1/documents/${DOC}/blocks/${DOC}/descendant`,
		]);
		expect(remote.converted).not.toMatch(/\[@ou_|\[!callout/u);
		const sent = seen[3]!.body as { children_id: string[]; descendants: Record<string, unknown>[] };
		expect(sent.descendants).toEqual([
			{
				block_id: 't1',
				block_type: 2,
				text: { elements: [{ text_run: { content: 'Ask ' } }, { mention_user: { user_id: ALICE } }] },
			},
			{
				block_id: sent.children_id[1],
				block_type: 19,
				callout: { emoji_id: 'bulb', background_color: 5 },
				children: ['t4'],
			},
			{ block_id: 't4', block_type: 2, text: { elements: [{ text_run: { content: 'Remember this' } }] } },
		]);
		expect(JSON.parse(stdout.join(''))).toMatchObject({ document_revision_id: 4 });
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
