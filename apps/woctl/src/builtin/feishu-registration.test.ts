import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createCli } from '../createCli';

/**
 * Host-facing declarations of Feishu commands reach the host through the real woctl registration (the binding
 * snapshot), not only through direct definitions: `--wait` checks its follow-up tool on the runtime first, and
 * `--output jsonl` writes one list item per line.
 */
const tool = (readOnlyHint: boolean) => ({ inputSchema: { type: 'object' }, annotations: { readOnlyHint } });

function setup(tools: Record<string, ReturnType<typeof tool>>, call = vi.fn(async () => ({}))) {
	const runtime = {
		getSchema: vi.fn(async () => ({ identities: ['tenant', 'user'], principalBinding: true as const, tools })),
		call,
	};
	const readText = vi.fn(async (value: string) => value);
	const cli = createCli({
		config: createMemoryCliConfigStore({
			services: [{ name: 'work', type: 'feishu', readOnly: false, options: { appId: '${env.APP}', appSecret: '${env.SECRET}' } }],
		}),
		runtime,
		readText,
	});
	const stdout: string[] = [];
	const io = { signal: new AbortController().signal, stdout: (text: string) => stdout.push(text) };
	return { cli, runtime, stdout, io };
}

it('checks the --wait follow-up tool on the runtime before writing', async () => {
	const { cli, runtime, io } = setup({ moveDriveFile: tool(false) });
	await expect(cli.executeLine('feishu drive move fld_1 --type folder --to fld_2 --yes --wait', io)).rejects.toThrow(
		'Selected service operation does not support --wait',
	);
	expect(runtime.call).not.toHaveBeenCalled();
});

it('refuses --wait with --page-all, and options a command does not declare', async () => {
	const { cli, runtime, io } = setup({ listChat: tool(true), moveDriveFile: tool(false), getDriveTask: tool(true) });
	await expect(cli.executeLine('feishu chat list --page-all --wait', io)).rejects.toThrow('Unknown option: --wait');
	await expect(cli.executeLine('feishu drive move fld_1 --type folder --to fld_2 --yes --wait --page-all', io)).rejects.toThrow(
		'Unknown option: --page-all',
	);
	expect(runtime.call).not.toHaveBeenCalled();
});

it('writes one chat per line for --output jsonl, with and without --page-all', async () => {
	const page = { items: [{ chat_id: 'oc_1' }, { chat_id: 'oc_2' }], has_more: false, hasMore: false };
	const whoami = { identity: 'tenant', appId: 'cli_app', principalId: 'cli_app', principal: 'cli_app:cli_app' };
	const call = vi.fn(async (input: { body: { toolName: string } }) => (input.body.toolName === 'whoami' ? whoami : page));
	const { cli, stdout, io } = setup({ listChat: tool(true), whoami: tool(true) }, call as never);
	for (const flags of ['', ' --page-all']) {
		stdout.length = 0;
		await cli.executeLine(`feishu chat list --output jsonl${flags}`, io);
		expect(stdout.join('').trim().split('\n').map((line) => JSON.parse(line))).toEqual(page.items);
	}
});

it('passes only the declared domain to commands, so a link of the other brand is refused before any call', async () => {
	const call = vi.fn(async () => ({}));
	const runtime = { getSchema: vi.fn(async () => ({ identities: ['tenant', 'user'], tools: { getDocxDocument: tool(true) } })), call };
	const cli = createCli({
		config: createMemoryCliConfigStore({
			services: [{ name: 'intl', type: 'feishu', readOnly: true, options: { domain: 'lark', appId: '${env.APP}', appSecret: '${env.SECRET}' } }],
		}),
		runtime,
		readText: vi.fn(),
	});
	const io = { signal: new AbortController().signal, stdout: () => {} };
	await expect(cli.executeLine('feishu docs get https://acme.feishu.cn/docx/AbCdEfGhIjKlMnOpQrStUvWxYz1', io)).rejects.toThrow(
		'The link is a Feishu link, but the selected service uses Lark; select a Feishu service',
	);
	expect(call).not.toHaveBeenCalled();
	// An offline lookup never reaches the runtime.
	const stdout: string[] = [];
	await cli.executeLine('feishu resolve https://acme.larksuite.com/wiki/wikAbCdEfGhIjKlMnOpQrStUv01 --offline --json', {
		...io,
		stdout: (text: string) => stdout.push(text),
	});
	expect(JSON.parse(stdout.join(''))).toMatchObject({ kind: 'wiki', brand: 'lark', resolved: false });
	expect(runtime.getSchema).not.toHaveBeenCalled();
});

it('checks the host output a command declares before any runtime, schema or credential access', async () => {
	const runtime = { getSchema: vi.fn(async () => ({ identities: ['tenant', 'user'], tools: {} })), call: vi.fn(async () => ({})) };
	const cliWith = (host: Record<string, unknown>) =>
		createCli({
			config: createMemoryCliConfigStore({
				services: [{ name: 'work', type: 'feishu', readOnly: true, options: { appId: '${env.APP}', appSecret: '${env.SECRET}' } }],
			}),
			runtime,
			readText: vi.fn(),
			...host,
		});
	const io = { signal: new AbortController().signal, stdout: () => {} };
	// An explicit --as user makes the host read the runtime's identities first; the output check comes before that.
	await expect(cliWith({}).executeLine('feishu --as user docs export doc_1 --out notes.md', io)).rejects.toThrow(
		'Host does not support file output for --out or --assets',
	);
	// A host that writes files but keeps no write policy cannot promise "only new files".
	const writeBytes = vi.fn(async () => undefined);
	await expect(cliWith({ writeBytes }).executeLine('feishu --as user docs export doc_1 --out notes.md', io)).rejects.toThrow(
		'Host does not support creating new files only for --out or --assets',
	);
	await expect(
		cliWith({ writeBytes, writePolicies: ['refuse'] }).executeLine('feishu docs export doc_1 --out n.md --overwrite', io),
	).rejects.toThrow('Host does not support replacing files in one step for --overwrite');
	await expect(
		cliWith({ writeBytes, writePolicies: ['refuse', 'replace'] }).executeLine('feishu docs export doc_1 --assets shots', io),
	).rejects.toThrow('Host does not support file paths for --assets');
	expect(runtime.getSchema).not.toHaveBeenCalled();
	expect(runtime.call).not.toHaveBeenCalled();
	expect(writeBytes).not.toHaveBeenCalled();
});
