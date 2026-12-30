import { describe, expect, it, vi } from 'vitest';
import { Cli } from './Cli';
import { CliUsageError } from './CliCommand';
import { parseCliArgs } from './parseCliArgs';

function fixture() {
	const cli = new Cli('test', {
		options: [
			{ name: 'context', description: 'Context' },
			{ name: 'root-check', description: 'Root help only', helpScope: 'root' },
		],
	});
	const run = vi.fn();
	cli.add({
		name: 'service',
		aliases: ['svc'],
		description: 'Service',
		options: [{ name: 'dry-run', description: 'Dry run', type: 'boolean', negatable: true }],
		commands: [
			{ name: 'list', description: 'List', arguments: '[filter]', run },
			{
				name: 'configure',
				aliases: ['edit'],
				description: 'Configure',
				options: [{ name: 'input', aliases: ['i', 'message'], description: 'Input' }],
				run,
			},
			{ name: 'internal', aliases: ['concealed'], description: 'Hidden', hidden: true, run },
		],
	});
	cli.add({
		name: 'tools',
		description: 'Tools',
		ownOptions: true,
		options: [{ name: 'parent-only', description: 'Parent only' }],
		commands: [{
			name: 'review', description: 'Review', options: [{ name: 'interactive', description: 'Interactive' }], run,
		}],
	});
	cli.add({
		name: 'secret',
		description: 'Secret',
		commands: [{
			name: 'set',
			description: 'Set',
			redactUnknownOptions: true,
			options: [{ name: 'input', description: 'Input' }],
			run,
		}],
	});
	return { cli, run, io: { stdout: vi.fn(), signal: new AbortController().signal } };
}

describe('CLI spelling hints', () => {
	it.each([
		[['sevrice'], 'service'],
		[['scv'], 'svc'],
		[['--context', 'lsit', 'svc', 'lsit'], 'service list'],
		[['service', 'eidt'], 'service edit'],
	])('suggests the visible root or sibling, without invoking it: %j', async (argv, expected) => {
		const { cli, io, run } = fixture();
		const message = `Did you mean '${expected}'?`;
		expect(() => cli.parse(argv)).toThrow(message);
		await expect(cli.execute(argv, io)).rejects.toThrow(CliUsageError);
		await expect(cli.execute(argv, io)).rejects.toThrow(message);
		expect(run).not.toHaveBeenCalled();
		expect(io.stdout).not.toHaveBeenCalled();
	});

	it.each([
		['service', 'interanl'],
		['service', 'conceaeld'],
		['service', 'reveiw'],
		['service', 'not-even-close'],
	])('does not suggest hidden commands, other branches, or distant matches: %j %j', (group, token) => {
		const { cli } = fixture();
		expect(() => cli.parse([group, token])).toThrow(`Unknown command: ${group} ${token}; run the command with --help`);
		expect(() => cli.parse([group, token])).not.toThrow('Did you mean');
	});

	it('does not guess between equally close siblings or reinterpret positional arguments', async () => {
		const { cli, io, run } = fixture();
		cli.add({ name: 'part', description: 'Part' });
		cli.add({ name: 'post', description: 'Post' });
		expect(() => cli.parse(['port'])).not.toThrow('Did you mean');
		await cli.execute(['service', 'list', 'interanl'], io);
		expect(run).toHaveBeenCalledWith(expect.objectContaining({ args: ['interanl'] }), io);
	});

	it.each([
		[['service', 'configure', '--ipnut=synthetic-value-123'], '--input'],
		[['service', 'configure', '--messgae', 'synthetic-value-123'], '--message'],
		[['service', 'configure', '--no-dry-rnu'], '--no-dry-run'],
		[['service', 'configure', '--cotnext'], '--context'],
		[['--root-chekc'], '--root-check'],
	])('uses the selected branch, aliases, and inherited option spellings without any values: %j', (argv, expected) => {
		const { cli } = fixture();
		expect(() => cli.parse(argv)).toThrow(`Did you mean '${expected}'?`);
		expect(() => cli.parse(argv)).not.toThrow('synthetic-value-123');
	});

	it.each([
		['service', 'list', '--ipnut'],
		['service', 'configure', '--root-chekc'],
		['tools', 'review', '--parent-olny'],
		['service', 'list', '--not-even-close'],
	])('does not reveal other branches, help-hidden options, or distant option matches: %j', (...argv) => {
		const { cli } = fixture();
		expect(() => cli.parse(argv)).toThrow('Unknown option: ');
		expect(() => cli.parse(argv)).not.toThrow('Did you mean');
	});

	it('keeps unsafe tokens generic, does not compare unknown values, and skips all hints on private leaves', () => {
		const { cli } = fixture();
		const generic = /^Invalid or unknown option; run the command with --help$/u;
		expect(() => cli.parse(['sevrice=synthetic-value-123'])).toThrow(/^Unknown command; run the command with --help$/u);
		expect(() => cli.parse(['service', 'configure', '--ipnut123'])).toThrow(generic);
		expect(() => cli.parse(['service', 'configure', '--faraway=input'])).toThrow(/^Unknown option: --faraway; run the command with --help$/u);
		expect(() => cli.parse(['service', 'configure', '-Zprivate-marker'])).toThrow(/^Unknown option: -Z; run the command with --help$/u);
		const suggestionOptions = vi.fn(() => [{ name: 'input', description: 'Input' }]);
		expect(() => cli.parse(['secret', 'set', '--ipnut=synthetic-value-123'])).toThrow(generic);
		expect(() => parseCliArgs(['--ipnut'], [], { redactUnknownOptions: true, suggestionOptions })).toThrow(generic);
		expect(suggestionOptions).not.toHaveBeenCalled();
	});
});
