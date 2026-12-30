import { expect, it, vi } from 'vitest';
import { Cli } from './Cli';
import type { CliCommandDefinition } from './CliCommand';

it('snapshots examples and preserves them through describe serialization and reconstruction', () => {
	const examples = [{ command: 'test read', description: 'Read a value' }];
	const cli = new Cli('test');
	cli.add({ name: 'read', description: 'Read', examples, run: vi.fn() });
	examples[0]!.command = 'changed';
	expect(cli.describe()[0]?.examples).toEqual([{ command: 'test read', description: 'Read a value' }]);
	expect(Object.isFrozen(cli.describe()[0]?.examples?.[0])).toBe(true);
	const restored = new Cli('test');
	const restoredDefinitions: readonly CliCommandDefinition[] = JSON.parse(JSON.stringify(cli.describe()));
	for (const command of restoredDefinitions) restored.add(command);
	expect(restored.describe()).toEqual(cli.describe());
	expect(JSON.parse(JSON.stringify(restored.describe()))).toEqual(JSON.parse(JSON.stringify(cli.describe())));
});

it('keeps base examples and adopts incoming examples when merging an undescribed command', () => {
	const cli = new Cli('test');
	cli.add({ name: 'read', description: 'Read' });
	cli.merge({ name: 'read', description: 'Read', examples: [{ command: 'test read first' }] });
	cli.merge({ name: 'read', description: 'Read', examples: [{ command: 'test read second' }] });
	expect(cli.describe()[0]?.examples).toEqual([{ command: 'test read first' }]);
});

it('renders only the selected command examples in declaration order without running handlers', async () => {
	const cli = new Cli('test', { options: [] });
	const run = vi.fn();
	const groupExample = 'test service read group-value';
	const multiline = "test service read - <<'EOF'\n  value\nEOF";
	const bare = 'test service read value';
	cli.add({
		name: 'service',
		aliases: ['svc'],
		description: 'Services',
		examples: [{ command: groupExample }],
		run,
		commands: [
			{
				name: 'read',
				aliases: ['r'],
				description: 'Read a value',
				arguments: '<input>',
				examples: [
					{ command: multiline, description: 'Read from stdin\nKeep the input indentation' },
					{ command: bare },
				],
				run,
			},
			{ name: 'status', description: 'Show status', examples: [], run },
		],
	});
	const help = async (...path: string[]) => {
		const stdout = vi.fn<(text: string) => void>();
		await cli.execute([...path, '--help'], { stdout, signal: new AbortController().signal });
		expect(stdout).toHaveBeenCalledTimes(1);
		return stdout.mock.calls[0]![0];
	};

	const rootHelp = await help();
	for (const text of ['Examples:', groupExample, multiline, bare]) expect(rootHelp).not.toContain(text);
	const groupHelp = await help('service');
	expect(groupHelp.split('\n\nExamples:\n').slice(1)).toEqual([`${groupExample}\n`]);
	for (const text of [multiline, bare]) expect(groupHelp).not.toContain(text);

	const leafHelp = await help('service', 'read');
	expect(leafHelp).not.toContain(groupExample);
	expect(leafHelp.split('\n\nExamples:\n').slice(1)).toEqual([
		`# Read from stdin\n# Keep the input indentation\n${multiline}\n\n${bare}\n`,
	]);
	expect(await help('svc', 'r')).toBe(leafHelp);
	expect(await help('service', 'status')).not.toContain('Examples:');
	expect(run).not.toHaveBeenCalled();
});
