import { describe, expect, it } from 'vitest';
import { FeishuCliDefinition } from '../commands';
import { FEISHU_ORCHESTRATED_COMMANDS, feishuCommand } from './index';

describe('Feishu self-orchestrated commands', () => {
	const orchestrate = async () => async () => ({});

	it('are only the listed commands, each of which exists', () => {
		expect([...FEISHU_ORCHESTRATED_COMMANDS].sort()).toEqual([
			'base export',
			'chat list',
			'docs diff',
			'docs export',
			'docs pull',
			'drive export',
			'drive import',
			'drive media upload',
			'drive media-upload',
			'drive upload',
			'message list',
			'message mget',
			'message search',
			'sheets diff',
			'sheets export',
			'wiki move-docs',
			'wiki node delete',
		]);
		const names = FeishuCliDefinition.commands.map((entry) => [entry.group, entry.name].filter(Boolean).join(' '));
		for (const name of FEISHU_ORCHESTRATED_COMMANDS) expect(names).toContain(name);
	});

	it('refuses any other command at definition time', () => {
		expect(() =>
			feishuCommand('getDriveTask', { group: 'drive', name: 'probe', description: 'Probe', orchestrate }),
		).toThrow('Feishu drive probe may not orchestrate its own tools');
		expect(() =>
			feishuCommand('getDriveTask', { group: 'drive', name: 'upload', description: 'Probe', orchestrate }),
		).not.toThrow();
	});

	it('may page a list read, but not take a whole list or a follow-up', async () => {
		let budget: number | undefined;
		const paged = feishuCommand(['listChat', 'getChatUserSettings'], {
			group: 'chat',
			name: 'list',
			description: 'Probe',
			pagination: { tools: ['listChat'] },
			select: ({ options }) => (options.muted ? ['listChat', 'getChatUserSettings'] : 'listChat'),
			async orchestrate(_context, { maxPages }) {
				budget = maxPages;
				return async () => ({ items: [], hasMore: false });
			},
		});
		expect(paged.listItems).toBe('items');
		expect(paged.options?.map((option) => option.name)).toContain('page-all');
		await paged.prepare({
			args: [],
			options: { 'page-all': true, 'page-limit': '3', muted: true },
			readText: async () => '',
		});
		expect(budget).toBe(3);
		await paged.prepare({ args: [], options: {}, readText: async () => '' });
		expect(budget).toBeUndefined();
		expect(() =>
			feishuCommand('listChat', {
				group: 'chat',
				name: 'list',
				description: 'Probe',
				list: { itemsKey: 'items' },
				orchestrate,
			} as never),
		).toThrow('cannot declare pagination, a list or follow-up');
	});

	it('lets an orchestrated command take --wait only when it declares it', async () => {
		const options = { yes: true, 'confirm-high-risk': true, wait: true };
		const own = feishuCommand(['getWikiNode', 'deleteWikiNode'], {
			group: 'wiki node',
			name: 'delete',
			description: 'Probe',
			options: [{ name: 'wait', type: 'boolean', description: 'Wait' }],
			orchestrate,
		});
		await expect(own.prepare({ args: [], options, readText: async (value) => value })).resolves.toBeTypeOf('function');
		const none = feishuCommand(['getWikiNode', 'deleteWikiNode'], {
			group: 'wiki node',
			name: 'delete',
			description: 'Probe',
			orchestrate,
		});
		await expect(none.prepare({ args: [], options, readText: async (value) => value })).rejects.toThrow(
			'--wait does not apply to feishu wiki node delete',
		);
	});
});
