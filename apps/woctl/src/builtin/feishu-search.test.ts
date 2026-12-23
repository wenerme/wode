import { type FeishuAuthStore } from '@wener/common/service/feishu';
import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createFeishuHostExtension } from '../commands/feishu-host';
import { createCli } from '../createCli';

/** `docs search` through the real woctl registration on a read-only service: the request, JSONL, and exit 3 when cut. */
it('searches through the host, writes JSONL, and exits 3 when a table leaves results unread', async () => {
	const bodies: unknown[] = [];
	const fetch = vi.fn<typeof globalThis.fetch>(async (request, init) => {
		const url = new URL(String(request));
		if (url.pathname.endsWith('/tenant_access_token/internal')) return Response.json({ code: 0, tenant_access_token: 'fixture-tenant' });
		bodies.push(JSON.parse(String(init?.body)));
		return Response.json({
			code: 0,
			data: { res_units: [{ entity_type: 'DOC', title_highlighted: 'Plan' }], has_more: true, page_token: '{"offset":1}', total: 9 },
		});
	});
	const store = { load: vi.fn(), save: vi.fn(), remove: vi.fn(), async withRefreshLock(_, __, run) { return run(); } } satisfies FeishuAuthStore;
	const cli = createCli({
		config: createMemoryCliConfigStore({ services: [{ name: 'work', type: 'feishu', readOnly: true, options: { appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}' } }] }),
		hostExtensions: [createFeishuHostExtension({ authStore: store })],
		fetch,
		getEnv: (name: string) => (name === 'APP_ID' ? 'cli_fixture' : 'fixture-secret'),
	});
	const stdout: string[] = [];
	const stderr: string[] = [];
	const io = { signal: new AbortController().signal, stdout: (text: string) => stdout.push(text), stderr: (text: string) => stderr.push(text) };
	await cli.executeLine("feishu --as bot docs search plan --type docx --output jsonl", io);
	expect(bodies).toEqual([{ query: 'plan', doc_filter: { doc_types: ['DOCX'] }, wiki_filter: { doc_types: ['DOCX'] } }]);
	expect(JSON.parse(stdout.join('').trim())).toEqual({ entity_type: 'DOC', title_highlighted: 'Plan' });
	stdout.length = 0;
	const result = await cli.executeLine('feishu --as bot docs search plan', io);
	expect(result?.exitCode).toBe(3);
	expect(stderr.join('')).toContain('more results remain');
	// The default agent JSON keeps the cursor, so a partial page remains machine-readable and succeeds.
	stdout.length = 0;
	stderr.length = 0;
	const agent = { ...io, outputDefaults: { format: 'json', compact: true } as const };
	expect(await cli.executeLine('feishu --as bot docs search plan', agent)).toEqual({ exitCode: 0 });
	const agentPage = JSON.parse(stdout.join(''));
	expect(agentPage).toMatchObject({ res_units: [{ title_highlighted: 'Plan' }], has_more: true, page_token: '{"offset":1}' });
	expect(stdout.join('')).toBe(`${JSON.stringify(agentPage)}\n`);
	expect(stderr).toEqual([]);
	expect(await cli.executeLine('feishu --as bot docs search plan --output table', agent)).toEqual({ exitCode: 3 });
	expect(stderr.join('')).toContain('more results remain');
	// --page-all that stops at --page-limit with results left also exits 3, its cursor in --json.
	stderr.length = 0;
	stdout.length = 0;
	let page = 0;
	fetch.mockImplementation(async (request) => {
		if (String(request).endsWith('/tenant_access_token/internal')) return Response.json({ code: 0, tenant_access_token: 'fixture-tenant' });
		page++;
		return Response.json({ code: 0, data: { res_units: [{ title_highlighted: `p${page}`, total: '9' }], has_more: true, page_token: `{"offset":${page}}`, total: '9' } });
	});
	const cut = await cli.executeLine('feishu --as bot docs search plan --page-all --page-limit 2 --output jsonl', io);
	expect(cut?.exitCode).toBe(3);
	expect(stdout.join('').trim().split('\n')).toHaveLength(2);
	expect(stderr.join('')).toContain('stopped at --page-limit after 2 page(s)');
});
