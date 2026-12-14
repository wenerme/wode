import { expect, it } from 'vitest';
import { serviceCliInteger, serviceCliRequireYes, ServiceCliYesOption } from './options';

it('shares bounded integer parsing without printing input values', () => {
	expect(serviceCliInteger({}, 'timeout')).toBeUndefined();
	for (const value of ['1', '600']) expect(serviceCliInteger({ timeout: value }, 'timeout', { max: 600 })).toBe(Number(value));
	for (const value of ['0', '601', '1e3', '1.1', '9007199254740992', 'private-value'])
		expect(() => serviceCliInteger({ timeout: value }, 'timeout', { max: 600 })).toThrow(/^--timeout must be an integer between 1 and 600$/u);
	for (const value of [true, ['1', '2']]) expect(() => serviceCliInteger({ timeout: value }, 'timeout')).toThrow('--timeout requires one value');
});

it('accepts only a positive boolean confirmation', () => {
	expect(ServiceCliYesOption).toMatchObject({ name: 'yes', type: 'boolean' });
	expect(() => serviceCliRequireYes({ yes: true }, 'Operation')).not.toThrow();
	for (const yes of [false, undefined, 'true', ['true']])
		expect(() => serviceCliRequireYes({ yes }, 'Operation')).toThrow(/^Operation requires --yes$/u);
});
