import { describe, expect, it, vi } from 'vitest';
import { Cli, type CliContext } from './Cli';
import type { CliInput } from './CliCommand';
import { getCliOutputOptions } from './getCliOutputOptions';
import { renderCliOutput } from './render/renderCliOutput';

const page = { items: [{ id: '01', title: 'Plan', extra: true }], pageInfo: { hasNextPage: true, endCursor: 'next' } };
const agentDefaults = { format: 'json', compact: true } as const;

function fixture(outputDefaults?: CliContext['outputDefaults']) {
	const cli = new Cli('test');
	const stdout = vi.fn<(value: string) => void>();
	const context = { signal: new AbortController().signal, stdout, outputDefaults };
	const run = vi.fn(({ options }: CliInput, ctx: CliContext) =>
		ctx.stdout(renderCliOutput(page, getCliOutputOptions(ctx, options))),
	);
	cli.add({ name: 'list', description: 'List the page', run });
	return { cli, context, run, stdout, execute: (args: string[]) => cli.execute(['list', ...args], context) };
}

describe('host CLI output defaults', () => {
	it('only adapts at execution, preserving all data and not changing parse or the default renderer for other hosts', async () => {
		const f = fixture(agentDefaults);
		expect(f.cli.parse(['list']).options).toEqual({});
		await f.execute([]);
		expect(f.stdout.mock.lastCall?.[0]).toBe(`${JSON.stringify(page)}\n`);
		await f.cli.execute(['list'], { ...f.context, outputDefaults: undefined });
		expect(f.stdout.mock.lastCall?.[0]).toContain('pageInfo');
		expect(f.stdout.mock.lastCall?.[0]).not.toBe(`${JSON.stringify(page)}\n`);
		expect(f.cli.parse(['list']).options).toEqual({});
	});

	it.each([
		[['--json'], `${JSON.stringify(page, null, 2)}\n`],
		[['--output', 'json'], `${JSON.stringify(page, null, 2)}\n`],
		[['--no-compact'], `${JSON.stringify(page, null, 2)}\n`],
		[['--json', '--compact'], `${JSON.stringify(page)}\n`],
		[['--format', 'pageInfo.endCursor'], '{"pageInfo.endCursor":"next"}\n'],
		[['--format', 'json(pageInfo.endCursor)'], '{\n  "pageInfo.endCursor": "next"\n}\n'],
		[['--output', 'jsonl'], `${JSON.stringify(page)}\n`],
	])('honors explicit output or compactness: %j', async (args, expected) => {
		const f = fixture(agentDefaults);
		await f.execute(args);
		expect(f.stdout.mock.lastCall?.[0]).toBe(expected);
	});

	it('allows opting out and still rejects conflicting explicit formats', async () => {
		const f = fixture(agentDefaults);
		for (const args of [['--output', 'table'], ['--json=false']]) {
			await f.execute(args);
			expect(f.stdout.mock.lastCall?.[0]).toContain('pageInfo');
			expect(() => JSON.parse(f.stdout.mock.lastCall![0])).toThrow();
		}
		await expect(f.execute(['--json', '--output', 'yaml'])).rejects.toThrow('--json conflicts');
		await expect(f.execute(['--output', 'json', '--format', 'csv(items)'])).rejects.toThrow('--output conflicts');
	});

	it('does not inject options into fixed, custom, or raw handlers or into help', async () => {
		const f = fixture(agentDefaults);
		const fixed = vi.fn();
		const custom = vi.fn();
		const raw = vi.fn();
		f.cli.add({ name: 'stream', description: 'Stream records', output: 'fixed', run: fixed });
		f.cli.add({ name: 'document', description: 'Write a file', output: 'custom', run: custom });
		f.cli.add({ name: 'raw', description: 'Forward argv', runRaw: raw });
		await f.cli.execute(['stream'], f.context);
		expect(fixed.mock.lastCall?.[0].options).toEqual({});
		await expect(f.cli.execute(['stream', '-o', 'invalid'], f.context)).rejects.toThrow('Supported output formats');
		await f.cli.execute(['document', '-o', 'some-file'], f.context);
		expect(custom.mock.lastCall?.[0].options).toEqual({ output: 'some-file' });
		await f.cli.execute(['raw', '-o', 'some-file'], f.context);
		expect(raw.mock.lastCall?.[0]).toEqual(['-o', 'some-file']);
		await f.execute(['--help']);
		expect(f.stdout.mock.lastCall?.[0]).toContain('Usage:');
		expect(f.run).not.toHaveBeenCalled();
	});

	it('keeps list field projection and the output policy of a merged command handler', async () => {
		const f = fixture(agentDefaults);
		f.cli.add({
			name: 'rows',
			description: 'List rows',
			run({ options }, context) {
				context.stdout(renderCliOutput(page.items, getCliOutputOptions(context, options)));
			},
		});
		await f.cli.execute(['rows', '--format', 'id,title'], f.context);
		expect(f.stdout.mock.lastCall?.[0]).toBe('[{"id":"01","title":"Plan"}]\n');

		const fixed = vi.fn();
		f.cli.add({ name: 'merged', description: 'Extension group' });
		f.cli.merge({ name: 'merged', description: 'Fixed output', output: 'fixed', run: fixed });
		await f.cli.execute(['merged'], f.context);
		expect(fixed.mock.lastCall?.[0].options).toEqual({});
		expect(f.cli.describe().find((command) => command.name === 'merged')?.output).toBe('fixed');
	});
});
