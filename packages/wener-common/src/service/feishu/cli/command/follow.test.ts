import { describe, expect, it } from 'vitest';
import { feishuSelectionFlags } from './follow';
import { type FeishuFollow, feishuCommand } from './index';

const follow: FeishuFollow = {
	tool: 'getDriveTask',
	input: () => undefined,
	state: () => 'done',
	hint: (id) => id,
	intervalMs: 1,
	maxIntervalMs: 1,
	attempts: 1,
};
const probe = { name: 'probe', description: 'Probe', input: () => ({}) as never };

describe('Feishu --wait follow-up', () => {
	it('follows up only a single write, with a read', () => {
		expect(() => feishuCommand('listChat', { ...probe, follow })).toThrow(
			'may only follow up a single write with a read',
		);
		expect(() => feishuCommand(['pinMessage', 'unpinMessage'], { ...probe, follow })).toThrow(
			'may only follow up a single write',
		);
		expect(() => feishuCommand('pinMessage', { ...probe, follow: { ...follow, tool: 'unpinMessage' } })).toThrow(
			'may only follow up a single write with a read',
		);
		expect(feishuCommand('pinMessage', { ...probe, follow }).optionTools).toEqual({ wait: ['getDriveTask'] });
	});

	it('repeats only the selection flags the user passed, quoted for a shell', () => {
		expect(feishuSelectionFlags({ options: {} })).toBe('');
		expect(
			feishuSelectionFlags({ options: { service: 'work', context: "my ctx'1", text: 'secret' }, identity: 'user' }),
		).toBe(` --context 'my ctx'\\''1' --service work --as user`);
	});
});
