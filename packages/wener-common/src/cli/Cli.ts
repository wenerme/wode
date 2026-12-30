import {
	applyCliOutputDefaults,
	type CliCommand,
	type CliCommandDefinition,
	type CliCommandResult,
	CliHelpOption,
	type CliOption,
	type CliOptions,
	type CliOutputDefaults,
	CliOutputOptions,
	resolveCliOutput,
} from './CliCommand';
import type { CliIO } from './CliIO';
import type { CliTerminalInfo } from './CliRuntime';
import { expandCliVariadicOptions } from './expandCliVariadicOptions';
import {
	findCliCommandIndex,
	parseCliArgs,
	resolveCliOptions,
	unknownCliCommandError,
	validateCliArguments,
} from './parseCliArgs';
import { renderCliHelp } from './renderCliHelp';

export interface CliContext extends CliIO {
	signal: AbortSignal;
	columns?: number;
	/** Explicit host snapshot; presentation never reads ambient process state. */
	term?: CliTerminalInfo;
	env?: Readonly<Record<string, string | undefined>>;
	/** Optional output preference supplied by the executing host. */
	outputDefaults?: CliOutputDefaults;
}

export interface CliParsedInput {
	/** Canonical command names, with aliases resolved. */
	path: readonly string[];
	args: string[];
	options: CliOptions;
}

/** A host may suppress hints for names and flags not known visible during preflight. */
export interface CliSuggestionVisibility {
	command?(path: readonly string[], command: CliCommandDefinition): boolean;
	option?(path: readonly string[], option: CliOption): boolean;
}

export class Cli<C extends CliContext = CliContext> {
	readonly #commands: CliCommand<C>[] = [];
	readonly #globals: readonly CliOption[];
	#sealed = false;
	readonly #helpFooter?: string;

	constructor(
		readonly name: string,
		options: { options?: readonly CliOption[]; helpFooter?: string } = {},
	) {
		this.#globals = [CliHelpOption, ...(options.options ?? CliOutputOptions)];
		this.#helpFooter = options.helpFooter;
	}

	add(command: CliCommand<C>): void {
		if (this.#sealed) throw new Error('CLI command registry is sealed');
		const snapshot = snapshotCommand(command);
		checkSiblings([...this.#commands, snapshot]);
		this.#commands.push(snapshot);
	}

	/** 将宿主适配器合并到已注册的命令树；普通add仍然拒绝重复根命令。 */
	merge(command: CliCommand<C>): void {
		if (this.#sealed) throw new Error('CLI command registry is sealed');
		const snapshot = snapshotCommand(command);
		const index = this.#commands.findIndex(
			(existing) => existing.name === snapshot.name || existing.aliases?.some((alias) => alias === snapshot.name),
		);
		if (index < 0) {
			checkSiblings([...this.#commands, snapshot]);
			this.#commands.push(snapshot);
			return;
		}
		const existing = this.#commands[index];
		if (!existing) throw new Error('CLI command merge target disappeared');
		const merged = mergeCommand(existing, snapshot);
		const next = [...this.#commands];
		next[index] = merged;
		checkSiblings(next);
		this.#commands[index] = merged;
	}

	seal(): void {
		this.#sealed = true;
	}

	describe(): readonly CliCommandDefinition[] {
		return Object.freeze(this.#commands.map(describeCommand));
	}

	/** Static effective global options, including the built-in help flag. */
	describeOptions(): readonly CliOption[] {
		return Object.freeze(
			this.#globals.map((option) =>
				Object.freeze({
					...option,
					...(option.aliases ? { aliases: Object.freeze([...option.aliases]) } : {}),
				}),
			),
		);
	}

	/** Parse the selected branch without running handlers or requiring complete positional arguments. */
	parse(
		argv: readonly string[],
		{ suggestionVisibility }: { suggestionVisibility?: CliSuggestionVisibility } = {},
	): CliParsedInput {
		const raw = this.#resolveRaw(argv);
		if (raw) {
			const parsed = parseCliArgs(raw.prefix, this.#globals);
			return {
				path: [raw.command.name],
				args: [...raw.args],
				options: resolveCliOptions(this.#globals, parsed.options),
			};
		}
		const { path, args, options } = this.#parseCommand(argv, suggestionVisibility);
		return { path: path.map((command) => command.name), args, options };
	}

	#resolveRaw(argv: readonly string[]) {
		const rootIndex = findCliCommandIndex(argv, this.#globals);
		const raw = this.#commands.find(
			(command) => command.name === argv[rootIndex] || command.aliases?.includes(argv[rootIndex]),
		);
		const childIndex = raw
			? findCliCommandIndex(argv, mergeOptions([...this.#globals, ...(raw.options ?? [])]), rootIndex + 1)
			: -1;
		const rawChild = raw?.commands?.find(
			(command) => command.name === argv[childIndex] || command.aliases?.includes(argv[childIndex]),
		);
		const rest = argv.slice(rootIndex + 1);
		const helpOnlyMerged =
			!rawChild &&
			Boolean(raw?.commands?.some((child) => child.raw !== true)) &&
			rest.every((token) => token === '--help' || token === '-h');
		const canRunRaw = !helpOnlyMerged && (!raw?.commands?.length || !rawChild || rawChild.raw !== false);
		if (raw?.runRaw && canRunRaw && (rootIndex === 0 || raw.raw === false)) {
			return {
				command: raw,
				run: raw.runRaw,
				prefix: argv.slice(0, rootIndex),
				args: argv.slice(rootIndex + 1),
				argv: [...argv.slice(0, rootIndex), ...argv.slice(rootIndex + 1)],
			};
		}
		return undefined;
	}

	#parseCommand(argv: readonly string[], suggestionVisibility?: CliSuggestionVisibility) {
		const path: CliCommand<C>[] = [];
		let commands: readonly CliCommand<C>[] = this.#commands;
		let cursor = 0;
		// 先沿 argv 定位命令路径，只用已经匹配的祖先声明跳过选项值。
		// 兄弟分支的同名选项、别名和类型不会参与当前命令的解析。
		while (commands.length && cursor < argv.length) {
			cursor = findCliCommandIndex(argv, mergeOptions([...this.#globals, ...pathOptions(path)]), cursor);
			if (cursor < 0 || cursor >= argv.length) break;
			const name = argv[cursor];
			const command = commands.find((command) => command.name === name || command.aliases?.includes(name));
			if (!command) break;
			path.push(command);
			cursor++;
			commands = command.commands ?? [];
		}
		const command = path.at(-1);
		const definitions = mergeOptions([...this.#globals, ...pathOptions(path)]);
		const names = path.map((entry) => entry.name);
		const parsed = parseCliArgs(
			definitions.some((option) => option.variadic) ? expandCliVariadicOptions(argv, definitions) : argv,
			definitions,
			{
				redactUnknownOptions: command?.redactUnknownOptions,
				suggestionOptions: () => definitions.filter((option) =>
					(!path.length || option.helpScope !== 'root') && suggestionVisibility?.option?.(names, option) !== false,
				),
			},
		);
		const args = parsed.args.slice(path.length);
		if ((!command || (command.commands?.length && !(command.run && command.arguments))) && args.length) {
			throw unknownCliCommandError(args[0], names.join(' '), () =>
				commands.flatMap((entry) =>
					entry.hidden || suggestionVisibility?.command?.(names, entry) === false
						? []
						: [entry.name, ...(entry.aliases ?? [])],
				),
			);
		}
		const options = resolveCliOptions(definitions, parsed.options);
		return { path, command, definitions, args, options };
	}

	async execute(argv: readonly string[], context: C): Promise<CliCommandResult | undefined> {
		context.signal.throwIfAborted();
		const raw = this.#resolveRaw(argv);
		if (raw) return (await raw.run.call(raw.command, raw.argv, context)) ?? undefined;
		const { path, command, definitions, args, options: parsedOptions } = this.#parseCommand(argv);
		const options =
			command && (command.output === undefined || command.output === 'standard')
				? applyCliOutputDefaults(parsedOptions, context.outputDefaults)
				: parsedOptions;
		const name = this.name;
		const commandsForHelp = this.#commands;
		const helpFooter = this.#helpFooter;
		let help: string | undefined;
		const input = {
			args,
			options,
			get help() {
				return (help ??= renderCliHelp(name, commandsForHelp, path, definitions, context.columns, helpFooter));
			},
		};
		if (options.help || !command || !command.run) {
			context.stdout(input.help);
			return;
		}
		if (command.output !== 'custom') resolveCliOutput(options);
		validateCliArguments(args, command.arguments);
		context.signal.throwIfAborted();
		return (await command.run(input, context)) ?? undefined;
	}
}

/** The options a command path parses: every ancestor's (except one that keeps its own) and the last command's. */
function pathOptions<C>(path: readonly CliCommand<C>[]): CliOption[] {
	return path.flatMap((entry, index) => (index === path.length - 1 || !entry.ownOptions ? (entry.options ?? []) : []));
}

function mergeOptions(options: readonly CliOption[]): CliOption[] {
	return [...new Map(options.map((option) => [option.name, option])).values()];
}

function snapshotCommand<C>(command: CliCommand<C>): CliCommand<C> {
	if ([command.name, ...(command.aliases ?? [])].some((name) => !/^[a-z][a-z0-9-]*$/u.test(name)))
		throw new Error('Invalid CLI command name');
	const commands = (command.commands ?? []).map(snapshotCommand);
	checkSiblings(commands);
	return Object.freeze({
		...command,
		aliases: Object.freeze([...(command.aliases ?? [])]),
		summary: command.summary ? Object.freeze([...command.summary]) : undefined,
		examples: command.examples
			? Object.freeze(command.examples.map((example) => Object.freeze({ ...example })))
			: undefined,
		options: Object.freeze(
			(command.options ?? []).map((option) =>
				Object.freeze({ ...option, aliases: Object.freeze([...(option.aliases ?? [])]) }),
			),
		),
		commands: Object.freeze(commands),
	});
}

function mergeCommand<C>(base: CliCommand<C>, incoming: CliCommand<C>): CliCommand<C> {
	const children = [...(base.commands ?? [])];
	for (const child of incoming.commands ?? []) {
		let index = -1;
		for (const [candidate, existing] of children.entries()) {
			if (
				existing.name !== child.name &&
				!existing.aliases?.includes(child.name) &&
				!child.aliases?.includes(existing.name)
			) continue;
			if (index !== -1) throw new Error(`Ambiguous CLI command merge target: ${child.name}`);
			index = candidate;
		}
		if (index < 0) children.push(child);
		else {
			const existing = children[index];
			if (!existing) throw new Error('CLI child merge target disappeared');
			children[index] = mergeCommand(existing, child);
		}
	}
	checkSiblings(children);
	const aliases = new Set([...(base.aliases ?? []), ...(incoming.aliases ?? [])]);
	// An incoming alias can explicitly select the canonical target; do not retain it as a duplicate of the name.
	if (incoming.name !== base.name) aliases.delete(base.name);
	const options = [...(base.options ?? [])];
	for (const option of incoming.options ?? []) {
		const index = options.findIndex((existing) => existing.name === option.name);
		if (index < 0) options.push(option);
		else options[index] = option;
	}
	return Object.freeze({
		...base,
		output: base.run ? base.output : (incoming.output ?? base.output),
		aliases: Object.freeze([...aliases]),
		description: base.description || incoming.description,
		hidden: base.hidden ?? incoming.hidden,
		summary: base.summary || incoming.summary,
		examples: base.examples ?? incoming.examples,
		arguments: base.arguments ?? incoming.arguments,
		usage: base.usage ?? incoming.usage,
		options: Object.freeze(options),
		commands: children.length ? Object.freeze(children) : undefined,
		raw: base.raw ?? incoming.raw,
		run: base.run ?? incoming.run,
		runRaw: base.runRaw ?? incoming.runRaw,
		redactUnknownOptions: base.redactUnknownOptions || incoming.redactUnknownOptions,
		ownOptions: base.ownOptions ?? incoming.ownOptions,
	});
}

function describeCommand<C>(command: CliCommand<C>): CliCommandDefinition {
	const {
		name,
		hidden,
		output,
		aliases,
		description,
		summary,
		examples,
		arguments: args,
		usage,
		options,
		commands,
	} = command;
	return Object.freeze({
		name,
		...(output ? { output } : {}),
		...(hidden ? { hidden } : {}),
		...(command.runRaw || command.raw !== undefined ? { raw: command.raw !== false } : {}),
		aliases,
		description,
		summary,
		...(examples ? { examples } : {}),
		arguments: args,
		usage,
		options,
		commands: Object.freeze((commands ?? []).map(describeCommand)),
	});
}

function checkSiblings<C>(commands: readonly CliCommand<C>[]): void {
	const names = new Set<string>();
	for (const command of commands) {
		for (const name of [command.name, ...(command.aliases ?? [])]) {
			if (names.has(name)) throw new Error(`Duplicate CLI command or alias: ${name}`);
			names.add(name);
		}
	}
}
