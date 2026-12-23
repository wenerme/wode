import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createDnsServiceToolClient } from '@wener/common/service/dns/client';
import { createGrafanaServiceToolClient } from '@wener/common/service/grafana/client';
import { PowerDnsCliDefinition } from '@wener/common/service/powerdns/cli';
import { createPowerDnsServiceToolClient } from '@wener/common/service/powerdns/client';
import { createCli, createWoctlServiceCommand } from './createCli';

type FixtureClient = { apply(input: { dryRun?: boolean }): Promise<unknown> };

function setup(readOnly = true) {
	const call = vi.fn(async (_tool: string, input: unknown) => ({ applied: !(input as { dryRun?: boolean }).dryRun }));
	const readText = vi.fn(async () => '{"dryRun":true}');
	const cli = createCli({
		config: createMemoryCliConfigStore({ services: [{ name: 'fixture', type: 'fixture', readOnly }] }),
		readText,
		providers: [
			{
				name: 'fixture',
				create: () => ({
					getSchema: async () => ({
						tools: {
							apply: {
								inputSchema: { type: 'object' },
								annotations: { readOnlyHint: false, destructiveHint: true, supportsDryRun: true },
							},
							request: { inputSchema: { type: 'object' }, annotations: { readOnlyHint: false } },
						},
					}),
					call,
				}),
			},
		],
		commands: [
			createWoctlServiceCommand<FixtureClient>({
				name: 'fixture',
				description: 'Fixture service',
				commands: [
					{
						name: 'apply',
						description: 'Apply a change',
						mutating: true,
						supportsDryRun: true,
						dryRunTools: ['apply'],
						options: [{ name: 'dry-run', type: 'boolean', description: 'Preview only' }],
						prepare: ({ options }) => (client) => client.apply(options['dry-run'] === true ? { dryRun: true } : {}),
					},
				],
			}),
		],
	});
	return { cli, call, readText };
}

it('lets a declared dry-run through a read-only service and still blocks the real write', async () => {
	const { cli, call } = setup();
	const stdout: string[] = [];
	const io = { signal: new AbortController().signal, stdout: (text: string) => stdout.push(text) };
	await cli.executeLine('fixture apply --dry-run --json', io);
	expect(JSON.parse(stdout.at(-1)!)).toEqual({ applied: false });
	expect(call).toHaveBeenCalledTimes(1);
	await expect(cli.executeLine('fixture apply --json', io)).rejects.toThrow('Selected service is read-only');
	expect(call).toHaveBeenCalledTimes(1);
});

it.each(['{}', '{"dryRun":false}', '{"dryRun":"true"}'])('never dispatches a real write with --dry-run: %s', async (input) => {
	const { cli, call, readText } = setup(false);
	const io = { signal: new AbortController().signal, stdout: () => {} };
	for (const source of [input, '@preview.json', '-']) {
		readText.mockResolvedValueOnce(input);
		await expect(cli.execute(['service', 'call', 'fixture', 'apply', '--dry-run', '--yes', '--input', source], io))
			.rejects.toThrow('--dry-run requires input with dryRun: true');
	}
	expect(call).not.toHaveBeenCalled();
});

it('requires write authorization before reading deferred input on a preview-capable operation', async () => {
	const { cli, call, readText } = setup(false);
	const io = { signal: new AbortController().signal, stdout: () => {} };
	await expect(cli.executeLine('service call fixture apply --input @preview.json', io)).rejects.toThrow('require --yes');
	await expect(cli.executeLine('service call fixture request --dry-run --yes --input -', io)).rejects.toThrow('does not support --dry-run');
	expect(readText).not.toHaveBeenCalled();
	expect(call).not.toHaveBeenCalled();
});

it('preserves high-risk confirmation from an HTTP runtime before reading deferred input', async () => {
	const readText = vi.fn(async () => '{}');
	const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
		const url = new URL(String(input));
		if (url.pathname.endsWith('/schema')) return Response.json({
			tools: { apply: { inputSchema: { type: 'object' }, annotations: { writeRisk: 'high-risk-write' } } },
		});
		if (url.pathname.endsWith('/call')) return Response.json({ applied: true });
		throw new Error('Unexpected fixture request');
	});
	const cli = createCli({
		config: createMemoryCliConfigStore({ services: [{ name: 'remote', type: 'http', baseUrl: 'https://fixture.test', readOnly: false }] }),
		fetch, readText,
	});
	const io = { signal: new AbortController().signal, stdout: () => {} };
	await expect(cli.executeLine('svc call remote apply --input @change.json --yes', io)).rejects.toThrow('--confirm-high-risk');
	expect(readText).not.toHaveBeenCalled();
	expect(fetch.mock.calls.every(([input]) => new URL(String(input)).pathname.endsWith('/schema'))).toBe(true);
	await cli.executeLine('svc call remote apply --input @change.json --yes --confirm-high-risk', io);
	expect(readText).toHaveBeenCalledTimes(1);
	expect(fetch.mock.calls.filter(([input]) => new URL(String(input)).pathname.endsWith('/call'))).toHaveLength(1);
});

it('inspects deferred input for declared previews only and requires a boolean dryRun', async () => {
	const { cli, call, readText } = setup();
	const io = { signal: new AbortController().signal, stdout: () => {} };
	await expect(cli.executeLine('service call fixture request --input @preview.json --yes', io)).rejects.toThrow('read-only');
	await expect(cli.executeLine(`service call fixture apply --input '{"dryRun":"true"}' --yes`, io)).rejects.toThrow('read-only');
	expect(readText).not.toHaveBeenCalled();
	expect(call).not.toHaveBeenCalled();
	await cli.executeLine('service call fixture apply --dry-run --input @preview.json --json', io);
	expect(readText).toHaveBeenCalledTimes(1);
	expect(call).toHaveBeenCalledTimes(1);
});

it.each([
	['grafana', 'grafana', 'grafana dashboard update @dashboard.json --dry-run --json'],
	['grafana', 'grafana', 'grafana panel patch dash/1 --set title=Preview --dry-run --json'],
	['dns', 'powerdns', 'dns zone create example.com --dry-run --json'],
	['dns', 'powerdns', 'dns record delete example.com www A --dry-run --json'],
	['powerdns', 'powerdns', 'powerdns zone create example.com --dry-run --json'],
] as const)('fails closed for %s when an older writable runtime does not declare previews: %s', async (_name, type, command) => {
	const call = vi.fn();
	const readText = vi.fn(async () => '{}');
	const tools = Object.fromEntries(['updateDashboard', 'patchPanel', 'createZone', 'deleteRecord', 'createPowerDnsZone']
		.map((name) => [name, { inputSchema: { type: 'object' }, annotations: { readOnlyHint: false } }]));
	const cli = createCli({
		config: createMemoryCliConfigStore({ services: [{ name: 'target', type, readOnly: false }] }),
		runtime: { getSchema: async () => ({ tools }), call },
		readText,
		commands: [createWoctlServiceCommand(PowerDnsCliDefinition, 'powerdns', createPowerDnsServiceToolClient)],
	});
	const io = { signal: new AbortController().signal, stdout: () => {} };
	await expect(cli.executeLine(command, io)).rejects.toThrow('Selected service operation does not support --dry-run');
	expect(call).not.toHaveBeenCalled();
	expect(readText).not.toHaveBeenCalled();
});

it('rejects a dry-run input in the DNS, Grafana and PowerDNS tool clients when the runtime does not declare it', async () => {
	const call = vi.fn();
	const runtime = {
		getSchema: async () => ({ tools: Object.fromEntries(['deleteZone', 'updateDashboard', 'createPowerDnsZone']
			.map((name) => [name, { inputSchema: {}, annotations: { readOnlyHint: false } }])) }),
		call,
	};
	const dns = await createDnsServiceToolClient(runtime, 'target', { readOnly: false });
	await expect(dns.deleteZone({ zone: 'example.com', dryRun: true })).rejects.toThrow('does not support --dry-run');
	const grafana = await createGrafanaServiceToolClient(runtime, 'target', { readOnly: false });
	await expect(grafana.updateDashboard({ dashboard: { title: 'x' }, dryRun: true })).rejects.toThrow('does not support --dry-run');
	const powerdns = await createPowerDnsServiceToolClient(runtime, 'target', { readOnly: false });
	await expect(powerdns.createPowerDnsZone({ zone: 'example.com', dryRun: true })).rejects.toThrow('does not support --dry-run');
	expect(call).not.toHaveBeenCalled();
});

it('checks the tools an option adds on the selected runtime before reading input or writing', async () => {
	const call = vi.fn(async () => ({ ok: true }));
	const readText = vi.fn(async () => 'value');
	const prepare = vi.fn(({ readText: read }: { readText(value: string): Promise<string> }) =>
		read('@input').then(() => async () => call()));
	const cli = createCli({
		config: createMemoryCliConfigStore({ services: [{ name: 'fixture', type: 'fixture', readOnly: false }] }),
		runtime: { getSchema: async () => ({ tools: { apply: { inputSchema: {}, annotations: { readOnlyHint: false } } } }), call },
		readText,
		commands: [
			createWoctlServiceCommand<object>({
				name: 'fixture',
				description: 'Fixture service',
				commands: [
					{
						name: 'apply',
						description: 'Apply a change',
						mutating: true,
						optionTools: { wait: ['checkTask'] },
						options: [{ name: 'wait', type: 'boolean', description: 'Wait' }],
						prepare,
					},
				],
			}),
		],
	});
	const io = { signal: new AbortController().signal, stdout: () => {} };
	await expect(cli.executeLine('fixture apply --wait', io)).rejects.toThrow('Selected service operation does not support --wait');
	expect(readText).not.toHaveBeenCalled();
	expect(call).not.toHaveBeenCalled();
	await cli.executeLine('fixture apply --json', io);
	expect(call).toHaveBeenCalledTimes(1);
});

it('writes the declared list items one per line for jsonl, after redaction, and leaves other formats alone', async () => {
	const result = { items: [{ id: 'a', token: 'secret-token-value' }, { id: 'b' }], has_more: false };
	const cli = createCli({
		config: createMemoryCliConfigStore({ services: [{ name: 'fixture', type: 'fixture', readOnly: true }] }),
		runtime: { getSchema: async () => ({ tools: {} }), call: vi.fn() },
		readText: vi.fn(),
		commands: [
			createWoctlServiceCommand<object>({
				name: 'fixture',
				description: 'Fixture service',
				commands: [
					{ name: 'list', description: 'List', listItems: 'items', prepare: () => async () => result },
					{ name: 'raw', description: 'Raw', prepare: () => async () => result },
				],
			}),
		],
	});
	const run = async (line: string) => {
		const stdout: string[] = [];
		await cli.executeLine(line, { signal: new AbortController().signal, stdout: (text: string) => stdout.push(text) });
		return stdout.join('');
	};
	expect((await run('fixture list -o jsonl')).trim().split('\n').map((line) => JSON.parse(line).id)).toEqual(['a', 'b']);
	expect(await run('fixture list -o jsonl --redact')).not.toContain('secret-token-value');
	expect(JSON.parse(await run('fixture list --json'))).toEqual(result);
	expect((await run('fixture raw -o jsonl')).trim().split('\n')).toHaveLength(1);
});
