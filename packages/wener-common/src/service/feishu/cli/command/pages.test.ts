import { describe, expect, it } from 'vitest';
import { FEISHU_PAGE_LIMIT_DEFAULT, feishuCommand } from './index';
import { feishuPageBudget } from './pages';

const probe = { name: 'probe', description: 'Probe', input: () => ({}) as never };
const budget = (options: Record<string, unknown>) => () =>
	feishuPageBudget({ args: [], options, readText: async (v: string) => v } as never);

describe('Feishu --page-all', () => {
	it('pages only through read operations of the same command', () => {
		expect(() => feishuCommand('pinMessage', { ...probe, pagination: {} })).toThrow(
			'may only page through its own read',
		);
		expect(() =>
			feishuCommand('listChat', { ...probe, pagination: { tools: ['listChatMembers' as 'listChat'] } }),
		).toThrow('may only page through its own read');
		expect(feishuCommand('listChat', { ...probe, pagination: { itemsKey: 'files' } }).listItems).toBe('files');
	});

	it('reads the page budget from --page-all and --page-limit', () => {
		expect(budget({})()).toBeUndefined();
		expect(budget({ 'page-all': true })()).toBe(FEISHU_PAGE_LIMIT_DEFAULT);
		expect(budget({ 'page-all': true, 'page-limit': '3' })()).toBe(3);
		expect(budget({ 'page-limit': '3' })).toThrow('--page-limit requires --page-all');
		expect(budget({ 'page-all': true, 'page-limit': '0' })).toThrow();
	});
});
