import { expect, it, vi } from 'vitest';
import { Cli, type CliContext } from '../../cli';
import { createRedactor, setRedactor } from '../../redact';
import { createServiceCliCommand } from './createServiceCliCommand';
import { SERVICE_CLI_EXIT_MORE_RESULTS } from './ServiceCliDefinition';

it('preserves service results and applies redaction only to explicitly requested CLI output', async () => {
	const value = Object.freeze({ password: 'fixture-value', content: 'Bearer fixture-token', safe: 1 });
	const read = vi.fn(async () => value);
	const policy = createRedactor();
	const project = vi.fn();
	const previous = setRedactor({
		redact<T>(input: T): T {
			project();
			return policy.redact(input);
		},
		isSensitive: policy.isSensitive,
	});
	try {
		const results: unknown[] = [];
		const cli = new Cli<CliContext>('test');
		cli.add(
			createServiceCliCommand(
				{
					name: 'example',
					description: 'Read a business object',
					commands: [
						{
							name: 'read',
							description: 'Read',
							prepare: () => (client: { read(): Promise<typeof value> }) => client.read(),
						},
					],
				},
				{
					readText: async (input) => input,
					async run(_operation, _options, context: CliContext, prepare) {
						const invoke = await prepare();
						const result = await invoke({ read }, { signal: context.signal });
						results.push(result);
						context.stdout(JSON.stringify(result));
					},
				},
			),
		);
		const context = { signal: new AbortController().signal, stdout: vi.fn() };
		await cli.execute(['example', '--help'], context);
		expect(read).not.toHaveBeenCalled();
		expect(project).not.toHaveBeenCalled();
		await cli.execute(['example', 'read'], context);
		expect(results[0]).toBe(value);
		expect(project).not.toHaveBeenCalled();
		await cli.execute(['example', 'read', '--redact'], context);
		expect(results[1]).toEqual({ password: '<redacted>', content: 'Bearer <redacted>', safe: 1 });
		expect(results[1]).not.toBe(value);
		expect(project).toHaveBeenCalledTimes(1);
		await cli.execute(['example', 'read'], context);
		expect(results[2]).toBe(value);
		expect(project).toHaveBeenCalledTimes(1);
		expect(value.password).toBe('fixture-value');
	} finally {
		setRedactor(previous);
	}
});

it('prepares arguments before creating the client and shares grouped operations', async () => {
	const call = vi.fn(async (input: string) => ({ text: input }));
	const createClient = vi.fn(() => ({ call }));
	const readText = vi.fn(async (value: string) => value);
	const cli = new Cli<CliContext>('test');
	cli.add(
		createServiceCliCommand(
			{
				name: 'example',
				description: 'example service',
				examples: [{ command: 'test example text echo hello', description: 'Echo text' }],
				commands: [
					{
						name: 'echo',
						group: 'text',
						arguments: '<value>',
						description: 'echo input',
						examples: [{ command: 'test example text echo 00012' }],
						async prepare({ args, readText }) {
							if (args[0] === 'invalid') throw new Error('Invalid value');
							const value = await readText(args[0]);
							return (client: { call(input: string): Promise<unknown> }) => client.call(value);
						},
					},
				],
			},
			{
				readText,
				async run(_operation, _options, context: CliContext, prepare) {
					const invoke = await prepare();
					context.stdout(JSON.stringify(await invoke(createClient(), {})));
				},
			},
		),
	);
	expect(cli.describe()[0]?.examples).toEqual([{ command: 'test example text echo hello', description: 'Echo text' }]);
	expect(cli.describe()[0]?.commands?.[0]?.commands?.[0]?.examples).toEqual([
		{ command: 'test example text echo 00012' },
	]);
	const stdout = vi.fn();
	const context = { signal: new AbortController().signal, stdout };
	await cli.execute(['example', 'text', 'echo', '--help'], context);
	await expect(cli.execute(['example', 'text', 'echo', 'invalid'], context)).rejects.toThrow('Invalid value');
	await expect(cli.execute(['example', 'text', 'echo'], context)).rejects.toThrow();
	expect(createClient).not.toHaveBeenCalled();
	await cli.execute(['example', 'text', 'echo', '00012'], context);
	expect(createClient).toHaveBeenCalledTimes(1);
	expect(call).toHaveBeenCalledWith('00012');
	expect(stdout).toHaveBeenLastCalledWith('{"text":"00012"}');
});

it('forwards optional binary ports only when the host provides them', async () => {
	const seen: Array<{ readBytes: boolean; writeBytes: boolean }> = [];
	const definition = {
		name: 'bin',
		description: 'binary ports',
		commands: [
			{
				name: 'probe',
				description: 'probe ports',
				async prepare(context: import('./ServiceCliDefinition').ServiceCliInputContext) {
					seen.push({
						readBytes: typeof context.readBytes === 'function',
						writeBytes: typeof context.writeBytes === 'function',
					});
					if (context.readBytes && context.writeBytes) {
						const bytes = await context.readBytes('@in.bin', { maxBytes: 4 });
						await context.writeBytes('out.bin', bytes, {});
					}
					return async () => undefined;
				},
			},
		],
	};
	const run = async (_operation: unknown, _options: unknown, _context: CliContext, prepare: () => Promise<unknown>) => {
		await prepare();
	};
	const context = { signal: new AbortController().signal, stdout: vi.fn() };
	const plain = new Cli<CliContext>('test');
	plain.add(createServiceCliCommand(definition, { readText: async (value) => value, run }));
	await plain.execute(['bin', 'probe'], context);

	const readBytes = vi.fn(async () => new Uint8Array([1, 2]));
	const writeBytes = vi.fn(async () => undefined);
	const binary = new Cli<CliContext>('test');
	binary.add(createServiceCliCommand(definition, { readText: async (value) => value, readBytes, writeBytes, run }));
	await binary.execute(['bin', 'probe'], context);

	expect(seen).toEqual([
		{ readBytes: false, writeBytes: false },
		{ readBytes: true, writeBytes: true },
	]);
	expect(readBytes).toHaveBeenCalledWith('@in.bin', context, { maxBytes: 4 });
	expect(writeBytes).toHaveBeenCalledWith('out.bin', new Uint8Array([1, 2]), context, {});
});

it('forwards the XLSX codec only when the host has one, and refuses a command that requires it before the host runs', async () => {
	const seen: boolean[] = [];
	const definition = {
		name: 'book',
		description: 'workbooks',
		commands: [
			{
				name: 'probe',
				description: 'probe the codec',
				requires: [{ when: ['xlsx'], ports: ['xlsx' as const] }],
				options: [{ name: 'xlsx', description: 'workbook' }],
				async prepare(context: import('./ServiceCliDefinition').ServiceCliInputContext) {
					seen.push(context.xlsx !== undefined);
					return async () => undefined;
				},
			},
		],
	};
	const run = vi.fn(
		async (_operation: unknown, _options: unknown, _context: CliContext, prepare: () => Promise<unknown>) => {
			await prepare();
		},
	);
	const context = { signal: new AbortController().signal, stdout: vi.fn() };
	const plain = new Cli<CliContext>('test');
	plain.add(createServiceCliCommand(definition, { readText: async (value) => value, run }));
	await plain.execute(['book', 'probe'], context);
	await expect(plain.execute(['book', 'probe', '--xlsx', 'a.xlsx'], context)).rejects.toThrow(
		'Host does not support XLSX workbooks for --xlsx',
	);
	expect(run).toHaveBeenCalledTimes(1);
	const codec = { read: vi.fn(), write: vi.fn() };
	const withCodec = new Cli<CliContext>('test');
	withCodec.add(createServiceCliCommand(definition, { readText: async (value) => value, xlsx: () => codec, run }));
	await withCodec.execute(['book', 'probe', '--xlsx', 'a.xlsx'], context);
	expect(seen).toEqual([false, true]);
});

it('says on stderr when a list output drops the cursor of a cut-off list, and exits 3 instead of 0', async () => {
	const pages = { items: [{ id: 1 }], hasMore: true, pageToken: 'p2' };
	const notice = vi.fn();
	const cli = new Cli<CliContext>('test');
	cli.add(
		createServiceCliCommand(
			{
				name: 'example',
				description: 'example service',
				commands: [
					{
						name: 'list',
						description: 'List',
						arguments: '[mode]',
						listItems: 'items',
						moreResults: (value) =>
							(value as typeof pages).hasMore ? `more after ${(value as typeof pages).pageToken}` : undefined,
						prepare: (context) => async () => (context.args[0] === 'all' ? { ...pages, hasMore: false } : pages),
					},
				],
			},
			{
				options: [
					{ name: 'output', description: 'Output' },
					{ name: 'format', description: 'Projection' },
					{ name: 'json', type: 'boolean', description: 'JSON' },
				],
				readText: async (value) => value,
				notice,
				async run(_operation, _options, context: CliContext, prepare) {
					context.stdout(JSON.stringify(await (await prepare())({}, {})));
				},
			},
		),
	);
	const context = { signal: new AbortController().signal, stdout: vi.fn() };
	for (const output of [['--output', 'jsonl'], [], ['--output', 'csv'], ['--output', 'json', '--format', 'items']]) {
		notice.mockClear();
		expect(await cli.execute(['example', 'list', ...output], context)).toEqual({
			exitCode: SERVICE_CLI_EXIT_MORE_RESULTS,
		});
		expect(notice).toHaveBeenCalledWith('more after p2', context);
	}
	notice.mockClear();
	for (const output of [['--json'], ['--output', 'yaml'], ['--output', 'yml']])
		expect(await cli.execute(['example', 'list', ...output], context)).toBeUndefined();
	// A complete list is a plain success in any output.
	expect(await cli.execute(['example', 'list', 'all', '--output', 'jsonl'], context)).toBeUndefined();
	expect(notice).not.toHaveBeenCalled();
	expect(SERVICE_CLI_EXIT_MORE_RESULTS).toBe(3);
});

it('nests space separated groups under their parent group', async () => {
	const seen: string[] = [];
	const operation = (name: string, group?: string) => ({
		name,
		...(group ? { group } : {}),
		description: name,
		prepare: () => async () => {
			seen.push([group, name].filter(Boolean).join(' '));
		},
	});
	const cli = new Cli<CliContext>('test');
	cli.add(
		createServiceCliCommand(
			{
				name: 'example',
				description: 'nested groups',
				commands: [operation('list', 'task'), operation('create', 'task comment'), operation('list', 'task comment')],
			},
			{
				readText: async (input) => input,
				async run(_operation, _options, context: CliContext, prepare) {
					await (await prepare())(undefined, { signal: context.signal });
				},
			},
		),
	);
	const task = cli.describe()[0]?.commands?.[0];
	expect(task?.commands?.map((entry) => entry.name)).toEqual(['list', 'comment']);
	expect(task?.commands?.[1]?.commands?.map((entry) => entry.name)).toEqual(['create', 'list']);
	expect(task?.commands?.[1]?.description).toBe('task comment operations');
	const context = { signal: new AbortController().signal, stdout: vi.fn() };
	await cli.execute(['example', 'task', 'comment', 'list'], context);
	await cli.execute(['example', 'task', 'list'], context);
	expect(seen).toEqual(['task comment list', 'task list']);
	expect(() =>
		createServiceCliCommand(
			{
				name: 'bad',
				description: 'clash',
				commands: [operation('comment', 'task'), operation('list', 'task comment')],
			},
			{ readText: async (input) => input, run: async () => undefined },
		),
	).toThrow('Service command group task comment is also a command');
});

it('lets a command that takes arguments hold a group of the same name, in either order', async () => {
	const seen: string[] = [];
	const operation = (name: string, group?: string, argument?: string) => ({
		name,
		...(group ? { group } : {}),
		...(argument ? { argument, options: [{ name: 'attendees', type: 'boolean' as const, description: 'own' }] } : {}),
		description: name,
		prepare: (input: { args: readonly string[] }) => async () => {
			seen.push([group, name, ...input.args].filter(Boolean).join(' '));
		},
	});
	const host = {
		readText: async (input: string) => input,
		async run(_operation: unknown, _options: unknown, context: CliContext, prepare: () => Promise<any>) {
			await (await prepare())(undefined, { signal: context.signal });
		},
	};
	for (const commands of [
		[operation('event', 'calendar', 'event-id'), operation('create', 'calendar event')],
		[operation('create', 'calendar event'), operation('event', 'calendar', 'event-id')],
	]) {
		seen.length = 0;
		const cli = new Cli<CliContext>('test');
		cli.add(createServiceCliCommand({ name: 'example', description: 'leaf and group', commands }, host));
		const event = cli.describe()[0]?.commands?.[0]?.commands?.[0];
		expect([event?.name, event?.arguments, event?.commands?.map((entry) => entry.name)]).toEqual([
			'event',
			'<event-id>',
			['create'],
		]);
		const context = { signal: new AbortController().signal, stdout: vi.fn() };
		await cli.execute(['example', 'calendar', 'event', 'ev_1', '--attendees'], context);
		await cli.execute(['example', 'calendar', 'event', 'create'], context);
		expect(seen).toEqual(['calendar event ev_1', 'calendar event create']);
		// The command's own options stay its own: a subcommand refuses them.
		await expect(cli.execute(['example', 'calendar', 'event', 'create', '--attendees'], context)).rejects.toThrow(
			'Unknown option',
		);
	}
	// A command without arguments still cannot share its name with a group.
	expect(() =>
		createServiceCliCommand(
			{
				name: 'bad',
				description: 'clash',
				commands: [operation('create', 'task comment'), operation('comment', 'task')],
			},
			host,
		),
	).toThrow('Service command group task comment is also a command');
});
