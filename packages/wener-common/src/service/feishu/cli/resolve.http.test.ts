import { describe, expect, it, vi } from 'vitest';
import { local, ok } from '../provider.fixture';
import { cliContext, command, routeHarness, runCommand, type Seen, TENANT, USER } from './routes.fixture';

/** `resolve` and links in typed commands, end to end over a fake fetch. */
const WIKI = 'wikAbCdEfGhIjKlMnOpQrStUv01';
const DOC = 'AbCdEfGhIjKlMnOpQrStUvWxYz1';
const SHEET = 'ShAbCdEfGhIjKlMnOpQrStUvW1';
const FOLDER = 'FoAbCdEfGhIjKlMnOpQrStUvW1';
const OC = 'oc_0123456789abcdef0123456789abcdef';
const node = { space_id: '7123', node_token: WIKI, obj_token: DOC, obj_type: 'docx', title: 'Plan', has_child: false };
const feishu = { domain: 'feishu' } as const;

describe('Feishu resolve', () => {
	it('looks a wiki node up online, as bot or user, and points at the object behind it', async () => {
		for (const identity of ['tenant', 'user'] as const) {
			const { result, seen } = await runCommand(
				undefined,
				'resolve',
				[`https://acme.feishu.cn/wiki/${WIKI}?from=from_copylink`],
				{},
				{ 'GET wiki/v2/spaces/get_node': () => ({ node }) },
				{ identity, serviceConfig: feishu },
			);
			expect(seen.map((entry) => [entry.path, entry.query, entry.auth])).toEqual([
				['wiki/v2/spaces/get_node', { token: WIKI }, identity === 'user' ? USER : TENANT],
			]);
			expect(result).toMatchObject({
				kind: 'wiki',
				token: WIKI,
				brand: 'feishu',
				tenant: 'acme',
				resolved: true,
				target: { kind: 'docx', token: DOC },
				title: 'Plan',
				node,
				next: [
					`woctl feishu docs get ${DOC} --as ${identity}`,
					`woctl feishu docs export ${DOC} --output value --format markdown --as ${identity}`,
				],
			});
		}
	});

	it('answers everything else without a request, and --offline never calls the service', async () => {
		const { result, fetch } = await runCommand(
			undefined,
			'resolve',
			[`https://acme.feishu.cn/sheets/${SHEET}?sheet=s1`],
			{},
			{},
		);
		expect(result).toMatchObject({
			kind: 'sheet',
			token: SHEET,
			resolved: false,
			extra: { sheet: 's1' },
			next: [`woctl feishu sheets get ${SHEET}`, `woctl feishu sheets read ${SHEET} 's1!A1:Z100'`],
		});
		expect(fetch).not.toHaveBeenCalled();
		const prepared = await command(undefined, 'resolve').prepare(
			cliContext([`https://acme.feishu.cn/wiki/${WIKI}`], { offline: true, service: 'work' }),
		);
		expect(prepared.local).toBeTypeOf('function');
		await expect(prepared.local!({})).resolves.toMatchObject({
			kind: 'wiki',
			resolved: false,
			next: [`woctl feishu resolve https://acme.feishu.cn/wiki/${WIKI} --service work`],
		});
	});

	it('reports links that cannot be resolved, with a fixed hint and no token', async () => {
		const { result } = await runCommand(
			undefined,
			'resolve',
			['https://applink.feishu.cn/client/message/link/open?token=Amn%2B3r9IgIvO'],
			{},
			{},
		);
		expect(result).toMatchObject({ kind: 'message_link', supported: false, resolved: false, next: [] });
		expect((result as { hint: string }).hint).toContain('om_ message ID');
		expect(result).not.toHaveProperty('token');
	});

	it('refuses a wiki link of the other brand before any request', async () => {
		const test = routeHarness({});
		const ctx = cliContext([`https://acme.larksuite.com/wiki/${WIKI}`], {}, { serviceConfig: feishu });
		await expect(Promise.resolve().then(() => command(undefined, 'resolve').prepare(ctx))).rejects.toThrow(
			'The link is a Lark link, but the selected service uses Feishu; select a Lark service',
		);
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});

	it('resolves through the service contract and refuses an unsafe node response', async () => {
		const { feishu: service } = local({
			'GET wiki/v2/spaces/get_node': (url) =>
				url.searchParams.get('token') === WIKI ? ok({ node }) : ok({ node: { title: 'no object' } }),
		});
		await expect(service.resolveRef({ ref: `https://acme.feishu.cn/wiki/${WIKI}` })).resolves.toMatchObject({
			resolved: true,
			target: { kind: 'docx', token: DOC },
		});
		await expect(service.resolveRef({ ref: `https://acme.feishu.cn/wiki/${'wikZ'.repeat(7)}` })).rejects.toThrow(
			'response is invalid',
		);
		await expect(service.resolveRef({ ref: OC })).resolves.toEqual({
			kind: 'chat',
			source: 'id',
			token: OC,
			supported: true,
			resolved: false,
		});
	});

	it('refuses a wiki link of the other brand in the service itself, before any request', async () => {
		const { feishu: service, fetch } = local({}, false, { appId: '${env.APP}', appSecret: '${env.SECRET}', domain: 'lark' });
		await expect(service.resolveRef({ ref: `https://acme.feishu.cn/wiki/${WIKI}` })).rejects.toThrow(
			'The link is a Feishu link, but the selected service uses Lark; select a Feishu service',
		);
		await expect(
			service.resolveRef({
				ref: `https://applink.feishu.cn/client/docs/open?url=${encodeURIComponent(`https://acme.feishu.cn/wiki/${WIKI}`)}`,
			}),
		).rejects.toThrow('The link is a Feishu link');
		// Other kinds are answered offline, and links on other hosts classify as unsupported: neither sends a request.
		await expect(service.resolveRef({ ref: `https://acme.feishu.cn/docx/${DOC}` })).resolves.toMatchObject({
			kind: 'docx',
			resolved: false,
		});
		await expect(service.resolveRef({ ref: `https://example.com/wiki/${WIKI}` })).resolves.toMatchObject({
			kind: 'unknown',
			supported: false,
			resolved: false,
		});
		await expect(service.resolveRef({ ref: `https://acme.feishu.cn/wiki/${WIKI}/x` })).resolves.toMatchObject({
			supported: false,
			resolved: false,
		});
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe('Feishu typed commands take links', () => {
	const routes = {
		[`GET docx/v1/documents/${DOC}`]: () => ({ document: { document_id: DOC } }),
		[`GET sheets/v3/spreadsheets/${SHEET}`]: () => ({ spreadsheet: { token: SHEET } }),
		'GET drive/v1/files': () => ({ files: [], has_more: false }),
		[`GET im/v1/chats/${OC}`]: () => ({ chat_id: OC }),
		[`POST drive/v1/files/${DOC}/copy`]: () => ({ file: { token: 'copy' } }),
		'POST im/v1/messages': () => ({ message_id: 'om_1' }),
	};
	const path = (seen: Seen[]) => seen.map((entry) => `${entry.method} ${entry.path} ${JSON.stringify(entry.query)}`);

	it.each([
		['docs', 'get', [`https://acme.feishu.cn/docx/${DOC}?from=x#heading`], {}, `GET docx/v1/documents/${DOC} {}`],
		[
			'sheets',
			'get',
			[`https://acme.feishu.cn/sheets/${SHEET}?sheet=s1`],
			{},
			`GET sheets/v3/spreadsheets/${SHEET} {}`,
		],
		[
			'drive',
			'list',
			[],
			{ folder: `https://acme.feishu.cn/drive/folder/${FOLDER}` },
			`GET drive/v1/files {"folder_token":"${FOLDER}"}`,
		],
		['chat', 'get', [`https://applink.feishu.cn/client/chat/open?openChatId=${OC}`], {}, `GET im/v1/chats/${OC} {}`],
		[
			'drive',
			'copy',
			[`https://acme.feishu.cn/docx/${DOC}`],
			{ type: 'docx', to: `https://acme.feishu.cn/drive/folder/${FOLDER}`, name: 'Copy', yes: true },
			`POST drive/v1/files/${DOC}/copy {}`,
		],
		[
			'message',
			'send',
			[],
			{ chat: `https://applink.feishu.cn/client/chat/open?openChatId=${OC}`, text: 'hi', yes: true },
			'POST im/v1/messages {"receive_id_type":"chat_id"}',
		],
	] as const)('%s %s takes a link in place of the token', async (group, name, args, options, request) => {
		const { seen } = await runCommand(group, name, [...args], options, routes, { serviceConfig: feishu });
		expect(path(seen)).toEqual([request]);
		if (name === 'send') expect((seen[0]!.body as { receive_id: string }).receive_id).toBe(OC);
		if (name === 'copy') expect((seen[0]!.body as { folder_token: string }).folder_token).toBe(FOLDER);
	});

	it.each([
		[
			'docs',
			'get',
			[`https://acme.feishu.cn/wiki/${WIKI}`],
			{},
			'Document id is a wiki link; find the object behind it first with: woctl feishu resolve <link>',
		],
		['docs', 'get', [`https://acme.feishu.cn/sheets/${SHEET}`], {}, 'Document id must be a docx link or ID'],
		['docs', 'get', [`https://example.com/docx/${DOC}`], {}, 'Document id must be a docx link or ID'],
		[
			'drive',
			'copy',
			[`https://acme.feishu.cn/sheets/${SHEET}`],
			{ type: 'docx', to: FOLDER, name: 'c', yes: true },
			'File token must be a docx link or ID',
		],
		[
			'drive',
			'delete',
			[`https://acme.feishu.cn/docx/${DOC}`],
			{ type: 'shortcut', yes: true, 'confirm-high-risk': true },
			'File token must be an ID or token for --type shortcut',
		],
		[
			'chat',
			'get',
			['https://applink.feishu.cn/client/message/link/open?token=x'],
			{},
			'Chat id must be a chat link or ID',
		],
		[
			'docs',
			'get',
			[`https://acme.larksuite.com/docx/${DOC}`],
			{},
			'The link is a Lark link, but the selected service uses Feishu',
		],
		// A write never takes a link it would have to cut down or guess at.
		[
			'docs',
			'write',
			[`https://acme.feishu.cn/docx/${DOC}%2Fother`],
			{ markdown: '# T', yes: true },
			'Document id must be a docx link or ID',
		],
		[
			'docs',
			'write',
			[`https://acme.feishu.cn/docx/${'A'.repeat(65)}`],
			{ markdown: '# T', yes: true },
			'Document id must be a docx link or ID',
		],
		[
			'sheets',
			'write',
			[`https://acme.feishu.cn/sheets/${SHEET}/other`, 'Sheet1!A1'],
			{ values: '[["a"]]', yes: true },
			'Spreadsheet token must be a sheet link or ID',
		],
		[
			'drive',
			'move',
			[`https://acme.feishu.cn/drive/folder/${FOLDER}`],
			{ type: 'file', to: FOLDER, yes: true },
			'File token must be a file link or ID',
		],
		[
			'drive',
			'copy',
			[`https://acme.feishu.cn/docx/${DOC}`],
			{ type: 'docx', to: `https://acme.feishu.cn/drive/folder/x/../${FOLDER}`, name: 'c', yes: true },
			'--to must be a folder link or ID',
		],
		[
			'message',
			'send',
			[],
			{ chat: `https://applink.feishu.cn/client/chat%2Fopen?openChatId=${OC}`, text: 'hi', yes: true },
			'--chat must be a chat link or ID',
		],
	] as const)(
		'%s %s refuses a link it cannot use, before any request (%#)',
		async (group, name, args, options, message) => {
			const test = routeHarness(routes);
			const ctx = cliContext([...args], options as never, { serviceConfig: feishu });
			await expect(Promise.resolve().then(() => command(group, name).prepare(ctx))).rejects.toThrow(message);
			expect(test.fetch).not.toHaveBeenCalled();
			await test.runtime.close();
		},
	);

	it('accepts a link of the selected brand, a larkoffice link and any link when the host passes no domain', async () => {
		const lark = await runCommand('docs', 'get', [`https://acme.larksuite.com/docx/${DOC}`], {}, routes, {
			serviceConfig: { domain: 'lark' },
		});
		expect(lark.seen).toHaveLength(1);
		const office = await runCommand('docs', 'get', [`https://acme.larkoffice.com/docx/${DOC}`], {}, routes, {
			serviceConfig: feishu,
		});
		expect(office.seen).toHaveLength(1);
		const unknown = await runCommand('docs', 'get', [`https://acme.larksuite.com/docx/${DOC}`], {}, routes);
		expect(unknown.seen).toHaveLength(1);
	});

	it('previews a write given by link without any request', async () => {
		const { result, fetch } = await runCommand(
			'docs',
			'write',
			[`https://acme.feishu.cn/docx/${DOC}`],
			{ markdown: '# T', 'dry-run': true },
			{},
			{ readOnly: true, serviceConfig: feishu },
		);
		expect(result).toMatchObject({
			dryRun: true,
			requests: [{ path: '/open-apis/docx/v1/documents/{document_id}/blocks/{block_id}/descendant' }],
		});
		expect(fetch).not.toHaveBeenCalled();
		vi.restoreAllMocks();
	});
});
