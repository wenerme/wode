import { describe, expect, it, vi } from 'vitest';
import type { ServiceCliInputContext } from '../../../cli/ServiceCliDefinition';
import type { IFeishuService } from '../../IFeishuService';
import { FeishuCliDefinition } from '../commands';
import { command, context } from './command.fixture';
import { feishuCommand } from './index';

const writes: Array<[string, string, string[], ServiceCliInputContext['options']]> = [
	['message', 'edit', ['om_test'], { text: '@edit.txt' }],
	['drive', 'upload', ['f.bin'], { folder: 'fld_test' }],
	['message', 'reply', ['om_1'], { text: '@reply.txt' }],
	['message', 'delete', ['om_1'], {}],
	['message', 'react', ['om_1'], { emoji: 'THUMBSUP' }],
	['message', 'unreact', ['om_1'], { reaction: 'r_1' }],
	['file', 'upload', [], { type: 'pdf', file: 'a.pdf' }],
];

describe('Feishu command gates', () => {
	it('derives write confirmations from the contract risk, including --confirm-high-risk for message delete', async () => {
		const optionNames = (group: string, name: string) =>
			(command(group, name).options ?? []).map((option) => option.name);
		expect(optionNames('message', 'delete')).toEqual(['yes', 'confirm-high-risk', 'dry-run']);
		expect(optionNames('message', 'unreact')).toEqual(['reaction', 'yes', 'dry-run']);
		await expect(command('message', 'delete').prepare(context(['om_1'], { yes: true }))).rejects.toThrow(
			'requires --confirm-high-risk',
		);
		const client = {
			deleteMessage: vi.fn(async () => ({ messageId: 'om_1', deleted: true })),
		} as unknown as IFeishuService;
		const run = await command('message', 'delete').prepare(context(['om_1'], { yes: true, 'confirm-high-risk': true }));
		await run(client, {});
		expect(client.deleteMessage).toHaveBeenCalledWith({ messageId: 'om_1' }, {});
	});

	it('rejects unsupported identities and read-only services before reading input', async () => {
		const readOnly = context(['om_test'], { text: '@edit.txt', yes: true }, { readOnly: true });
		await expect(command('message', 'edit').prepare(readOnly)).rejects.toThrow('read-only');
		const asUser = context(['om_test'], { text: '@edit.txt', yes: true }, { identity: 'user' });
		await expect(command('message', 'edit').prepare(asUser)).rejects.toThrow(
			'identity is not supported by message edit',
		);
		const webhook = FeishuCliDefinition.commands.find((entry) => entry.name === 'webhook')!;
		const hook = context([], { text: '-', yes: true }, { identity: 'auto' });
		await expect(Promise.resolve().then(() => webhook.prepare(hook))).rejects.toThrow('does not accept --as');
		for (const ctx of [readOnly, asUser, hook]) expect(ctx.readText).not.toHaveBeenCalled();
	});

	it.each(writes)('%s %s requires --yes before reading any input', async (group, name, args, options) => {
		const readBytes = vi.fn(async () => new Uint8Array([1]));
		const ctx = context(args, options, { readBytes });
		await expect(command(group, name).prepare(ctx)).rejects.toThrow('requires --yes');
		expect(ctx.readText).not.toHaveBeenCalled();
		expect(readBytes).not.toHaveBeenCalled();
	});

	it('limits an adjusted risk to the two write levels, at definition and at run time', async () => {
		expect(() =>
			feishuCommand('listChat', {
				name: 'probe',
				description: 'Probe',
				adjustRisk: { risk: () => 'write', confirmText: 'x' },
				input: () => ({}),
			}),
		).toThrow('cannot adjust the risk of a read operation');
		const lowered = feishuCommand('request', {
			name: 'probe',
			description: 'Probe',
			// A JavaScript caller can still return 'read'; the gate refuses it instead of skipping --yes.
			adjustRisk: { risk: () => 'read' as 'write', confirmText: 'x' },
			input: () => ({ path: 'im/v1/chats' }),
		});
		await expect(
			Promise.resolve().then(() => lowered.prepare(context([], { yes: true, 'confirm-high-risk': true }))),
		).rejects.toThrow('may only choose a write risk');
		const raised = feishuCommand('pinMessage', {
			name: 'probe',
			description: 'Probe',
			adjustRisk: { risk: () => 'high-risk-write', confirmText: 'x' },
			input: () => ({ messageId: 'om_1' }),
		});
		await expect(Promise.resolve().then(() => raised.prepare(context([], { yes: true })))).rejects.toThrow(
			'--confirm-high-risk',
		);
	});

	it('adjusts only the writes of a command that also reads, and accepts both confirmations', async () => {
		const risk = vi.fn((_context: unknown, _tool: string) => 'high-risk-write' as const);
		const mixed = feishuCommand(['listSheets', 'writeSpreadsheetValues'], {
			name: 'probe',
			description: 'Probe',
			adjustRisk: { risk, confirmText: 'x' },
			steps: () => [],
		});
		expect((mixed.options ?? []).map((option) => option.name)).toEqual(['yes', 'confirm-high-risk', 'dry-run']);
		await expect(Promise.resolve().then(() => mixed.prepare(context([], { yes: true })))).rejects.toThrow(
			'is a high-risk write and requires --confirm-high-risk',
		);
		expect(risk.mock.calls.map(([, tool]) => tool)).toEqual(['writeSpreadsheetValues']);
	});
});
