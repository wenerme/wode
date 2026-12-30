import { describe, expect, it, vi } from 'vitest';
import { Cli, type CliContext } from './Cli';
import type { CliCommand } from './CliCommand';

function fixture(reverse = false) {
	const cli = new Cli('test');
	const run = vi.fn();
	const children: CliCommand<CliContext>[] = [
		{ name: 'list', aliases: ['ls'], description: 'List', run },
		{ name: 'show', aliases: ['sh'], description: 'Show', run: vi.fn() },
	];
	cli.add({ name: 'service', aliases: ['svc'], description: 'Service', commands: reverse ? children.reverse() : children });
	return { cli, run, io: { stdout: vi.fn(), signal: new AbortController().signal } };
}

describe('Cli.merge', () => {
	it('rejects a nested alias conflict atomically, including earlier valid changes in the same merge', async () => {
		const { cli, io, run } = fixture();
		const before = cli.describe();
		expect(() => cli.merge({
			name: 'svc', aliases: ['services'], description: 'Extension',
			commands: [
				{ name: 'extra', description: 'Extra' },
				{ name: 'inspect', aliases: ['ls'], description: 'Inspect' },
			],
		})).toThrow('Duplicate CLI command or alias: ls');
		expect(cli.describe()).toEqual(before);
		expect(cli.parse(['service', 'ls']).path).toEqual(['service', 'list']);
		await cli.execute(['service', 'ls'], io);
		expect(run).toHaveBeenCalledOnce();
	});

	it.each([false, true])('rejects a name/alias that selects different existing targets (reverse=%s)', (reverse) => {
		const { cli } = fixture(reverse);
		const before = cli.describe();
		expect(() => cli.merge({
			name: 'service', description: 'Extension',
			commands: [{ name: 'ls', aliases: ['show'], description: 'Ambiguous' }],
		})).toThrow('Ambiguous CLI command merge target: ls');
		expect(cli.describe()).toEqual(before);
	});

	it('checks siblings at more than one nested level', () => {
		const cli = new Cli('test');
		cli.add({
			name: 'service', description: 'Service', commands: [{
				name: 'key', description: 'Key', commands: [
					{ name: 'list', aliases: ['ls'], description: 'List' },
					{ name: 'show', description: 'Show' },
				],
			}],
		});
		const before = cli.describe();
		expect(() => cli.merge({
			name: 'service', description: 'Extension', commands: [{
				name: 'key', description: 'Key extension',
				commands: [{ name: 'show', aliases: ['ls'], description: 'Show' }],
			}],
		})).toThrow('Duplicate CLI command or alias: ls');
		expect(cli.describe()).toEqual(before);
	});

	it('retains the same target and original handler for explicit merges by name or alias', async () => {
		const { cli, io, run } = fixture();
		const replacement = vi.fn();
		for (const [name, aliases] of [['list', ['listing']], ['ls', ['lister']], ['enumerate', ['list']]] as const) {
			cli.merge({
				name: 'svc', description: 'Extension',
				commands: [{ name, aliases, description: 'List extension', run: replacement }],
			});
		}
		expect(cli.describe()[0]?.commands?.[0]).toMatchObject({ name: 'list', aliases: ['ls', 'listing', 'lister'] });
		await cli.execute(['svc', 'lister'], io);
		expect(run).toHaveBeenCalledOnce();
		expect(replacement).not.toHaveBeenCalled();
	});
});
