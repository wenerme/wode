import type { CliCommand, CliOptions } from '../../cli/CliCommand';
import { CliUsageError, resolveCliOutputSelection } from '../../cli/CliCommand';
import { redact } from '../../redact';
import type { ServiceWriteRisk } from '../runtime/types';
import type {
	ServiceCliByteSource,
	ServiceCliDefinition,
	ServiceCliHostPort,
	ServiceCliInvoke,
	ServiceCliListFilesOptions,
	ServiceCliOpenBytesOptions,
	ServiceCliOperation,
	ServiceCliPaths,
	ServiceCliRenameOptions,
	ServiceCliRenameResult,
	ServiceCliWriteOptions,
	ServiceCliWritePolicy,
	ServiceCliXlsx,
} from './ServiceCliDefinition';
import { SERVICE_CLI_EXIT_MORE_RESULTS } from './ServiceCliDefinition';

export const ServiceCliRedactOption = Object.freeze({
	name: 'redact',
	type: 'boolean' as const,
	description: 'Redact sensitive values in displayed output; defaults to original data',
});

/** Selected-service facts the host resolves before any input is read. */
export interface ServiceCliPrepareScope {
	readOnly?: boolean;
	writeRisk?: ServiceWriteRisk;
	identity?: string;
	/** The declared `exposedConfig` of the selected service's configuration. */
	config?: Readonly<Record<string, unknown>>;
}

const HOST_PORT_TEXT: Readonly<Record<ServiceCliHostPort, string>> = {
	readBytes: 'binary file input',
	writeBytes: 'file output',
	openBytes: 'ranged file input',
	paths: 'file paths',
	listFiles: 'listing local files',
	removeFile: 'removing files',
	renameFile: 'renaming files',
	xlsx: 'XLSX workbooks',
};
const WRITE_POLICY_TEXT: Readonly<Record<ServiceCliWritePolicy, string>> = {
	refuse: 'creating new files only',
	replace: 'replacing files in one step',
};

/** 共享命令宿主的显式能力；不读进程环境、不创建本地服务。 */
export interface ServiceCliExecutionHost<S, C> {
	options?: CliCommand<C>['options'];
	readText(value: string, context: C, options?: { label?: string; maxBytes?: number }): Promise<string>;
	/** Optional binary ports, forwarded to operation preparation only when provided. */
	readBytes?(value: string, context: C, options?: { label?: string; maxBytes?: number }): Promise<Uint8Array>;
	writeBytes?(path: string, content: Uint8Array, context: C, options?: ServiceCliWriteOptions): Promise<void>;
	/** Optional ranged binary input, forwarded only when provided. */
	openBytes?(value: string, context: C, options?: ServiceCliOpenBytesOptions): Promise<ServiceCliByteSource>;
	/** Optional path arithmetic, forwarded when this execution has it. */
	paths?(context: C): ServiceCliPaths | undefined;
	/** Optional XLSX workbook codec, forwarded when this execution has it. */
	xlsx?(context: C): ServiceCliXlsx | undefined;
	/** Optional atomic move of one regular file, forwarded only when provided. */
	renameFile?(from: string, to: string, context: C, options: ServiceCliRenameOptions): Promise<ServiceCliRenameResult>;
	/** Optional removal of one regular file, forwarded only when provided. */
	removeFile?(path: string, context: C, options?: { signal?: AbortSignal }): Promise<void>;
	/** Optional listing of local files, forwarded only when provided. */
	listFiles?(path: string, context: C, options: ServiceCliListFilesOptions): Promise<string[]>;
	/**
	 * Whether this execution really has a port. A host whose port functions are wrappers (binding signals, checking
	 * input) answers here, so a port it lacks stays out of the input context and commands can refuse before any work.
	 */
	available?(
		port: 'readBytes' | 'writeBytes' | 'openBytes' | 'listFiles' | 'removeFile' | 'renameFile',
		context: C,
	): boolean;
	/** The `existing` write policies this execution's `writeBytes` keeps; none when omitted. */
	writePolicies?(context: C): readonly ServiceCliWritePolicy[];
	/** Optional progress output (stderr), forwarded only when provided. */
	progress?(message: string, context: C): void;
	/** A line for people on stderr that is not part of the result (a list printed without its cursor). */
	notice?(message: string, context: C): void;
	run(
		operation: ServiceCliOperation<S>,
		options: CliOptions,
		context: C,
		prepare: (scope?: ServiceCliPrepareScope) => Promise<ServiceCliInvoke<S>>,
	): Promise<void>;
	root?(options: CliOptions, context: C, help: string): Promise<void>;
}

/**
 * 共享输出层：声明了 `listItems` 的命令在 `--output jsonl` 时输出条目数组，由格式化器逐行写出；
 * 其他格式与未声明的命令保持原结果。
 */
export function serviceCliListOutput(
	operation: Pick<ServiceCliOperation<unknown>, 'listItems'>,
	options: CliOptions,
	result: unknown,
): unknown {
	if (!operation.listItems || resolveCliOutputSelection(options).format !== 'jsonl') return result;
	const items =
		result !== null && typeof result === 'object' && !Array.isArray(result)
			? (result as Record<string, unknown>)[operation.listItems]
			: undefined;
	return Array.isArray(items) ? items : result;
}

/** Whether the chosen output prints the whole result, cursor fields included: JSON or YAML without a projection. */
function serviceCliWholeOutput(options: CliOptions): boolean {
	const { format, fields } = resolveCliOutputSelection(options);
	return (format === 'json' || format === 'yaml' || format === 'yml') && !fields;
}

/** 与 Node builder 共用 definition，只有解析器、服务选择、I/O 与 lifecycle 由宿主适配。 */
export function createServiceCliCommand<S, C>(
	definition: ServiceCliDefinition<S>,
	host: ServiceCliExecutionHost<S, C>,
): CliCommand<C> {
	const commands: CliCommand<C>[] = [];
	for (const operation of definition.commands) {
		const command: CliCommand<C> = {
			name: operation.name,
			...(operation.output ? { output: operation.output } : {}),
			aliases: operation.aliases,
			description: operation.description,
			examples: operation.examples,
			arguments:
				operation.arguments ??
				(operation.argument ? `<${operation.argument}${operation.variadic ? '...' : ''}>` : undefined),
			options: operation.options,
			run: async ({ args, options }, context) => {
				if (options['list-services'])
					throw new CliUsageError('--list-services cannot be combined with a resource command');
				const has = (port: 'readBytes' | 'writeBytes' | 'openBytes' | 'listFiles' | 'removeFile' | 'renameFile') =>
					Boolean(host[port]) && host.available?.(port, context) !== false;
				const paths = host.paths?.(context);
				const xlsx = host.xlsx?.(context);
				const policies = host.writePolicies?.(context) ?? [];
				// Declared host needs are checked from the options alone, before the host touches a runtime, a schema
				// or a credential.
				for (const requirement of operation.requires ?? []) {
					const when = requirement.when;
					if (when && !when.some((name) => options[name] !== undefined && options[name] !== false)) continue;
					const reason = when ? ` for --${when.join(' or --')}` : '';
					for (const port of requirement.ports ?? [])
						if (port === 'paths' ? !paths : port === 'xlsx' ? !xlsx : !has(port))
							throw new CliUsageError(`Host does not support ${HOST_PORT_TEXT[port]}${reason}`);
					for (const policy of requirement.writePolicies ?? [])
						if (!policies.includes(policy))
							throw new CliUsageError(`Host does not support ${WRITE_POLICY_TEXT[policy]}${reason}`);
				}
				// The raw result, for an operation that decides its exit status from what it printed.
				let outcome: unknown;
				await host.run(operation, options, context, async (scope = {}) => {
					const invoke = await operation.prepare({
						args: operation.variadic && !operation.arguments ? [args.join(' ')] : args,
						options,
						...(scope.readOnly !== undefined ? { readOnly: scope.readOnly } : {}),
						...(scope.writeRisk !== undefined ? { writeRisk: scope.writeRisk } : {}),
						...(scope.identity !== undefined ? { identity: scope.identity } : {}),
						...(scope.config !== undefined ? { serviceConfig: scope.config } : {}),
						readText: (value, limits) => host.readText(value, context, limits),
						...(has('readBytes')
							? {
									readBytes: (value: string, limits?: { label?: string; maxBytes?: number }) =>
										host.readBytes!(value, context, limits),
								}
							: {}),
						...(has('writeBytes')
							? {
									writeBytes: async (path: string, content: Uint8Array, writeOptions?: ServiceCliWriteOptions) => {
										// A policy the host does not keep would silently become a plain write.
										if (writeOptions?.existing && !policies.includes(writeOptions.existing))
											throw new CliUsageError(`Host does not support ${WRITE_POLICY_TEXT[writeOptions.existing]}`);
										return host.writeBytes!(path, content, context, writeOptions);
									},
								}
							: {}),
						...(paths ? { paths } : {}),
						...(xlsx ? { xlsx } : {}),
						...(has('renameFile')
							? {
									renameFile: async (from: string, to: string, renameOptions: ServiceCliRenameOptions) => {
										if (!policies.includes(renameOptions.existing))
											throw new CliUsageError(`Host does not support ${WRITE_POLICY_TEXT[renameOptions.existing]}`);
										return host.renameFile!(from, to, context, renameOptions);
									},
								}
							: {}),
						...(has('removeFile')
							? {
									removeFile: (path: string, removeOptions?: { signal?: AbortSignal }) =>
										host.removeFile!(path, context, removeOptions),
								}
							: {}),
						...(has('listFiles')
							? {
									listFiles: (path: string, listOptions: ServiceCliListFilesOptions) =>
										host.listFiles!(path, context, listOptions),
								}
							: {}),
						...(has('openBytes')
							? {
									openBytes: (value: string, openOptions?: ServiceCliOpenBytesOptions) =>
										host.openBytes!(value, context, openOptions),
								}
							: {}),
						...(host.progress ? { progress: (message: string) => host.progress!(message, context) } : {}),
					});
					// The same display policy applies to a client call and to a local preview.
					const present = (result: unknown) => {
						outcome = result;
						return serviceCliListOutput(operation, options, options.redact === true ? redact(result) : result);
					};
					const local = invoke.local;
					return Object.assign(
						async (client: S, callOptions: { signal?: AbortSignal }) => present(await invoke(client, callOptions)),
						local ? { local: async (callOptions: { signal?: AbortSignal }) => present(await local(callOptions)) } : {},
					);
				});
				const code = operation.exitCode?.(outcome);
				// A list cut off in an output that drops its cursor is said on stderr and never exits 0. The line follows the
				// display policy: under --redact it is built from the redacted result.
				if (outcome !== undefined && operation.moreResults && !serviceCliWholeOutput(options)) {
					const more = operation.moreResults(options.redact === true ? redact(outcome) : outcome);
					if (more) {
						host.notice?.(more, context);
						return { exitCode: code || SERVICE_CLI_EXIT_MORE_RESULTS };
					}
				}
				return code ? { exitCode: code } : undefined;
			},
		};
		// A group may name a path of nested groups, space separated (`task comment` holds `task comment create`). A
		// command that takes arguments may also hold a group of the same name (`calendar event <calendar-id> <event-id>`
		// and `calendar event create`): a first argument naming a subcommand selects it, as for any CLI command.
		let siblings = commands;
		const path: string[] = [];
		for (const name of operation.group?.split(' ').filter(Boolean) ?? []) {
			path.push(name);
			let parent = siblings.find((entry) => entry.name === name);
			if (!parent) {
				parent = { name, description: `${path.join(' ')} operations`, commands: [] };
				siblings.push(parent);
			} else if (parent.run && !parent.arguments)
				throw new Error(`Service command group ${path.join(' ')} is also a command`);
			// A command holding subcommands keeps its own options: they never reach a subcommand.
			else if (parent.run) parent.ownOptions = true;
			// Only groups built here hold commands, and their lists are this builder's own.
			parent.commands ??= [];
			siblings = parent.commands as CliCommand<C>[];
		}
		const group = siblings.find((entry) => entry.name === command.name && !entry.run);
		if (group) {
			if (!command.arguments)
				throw new Error(`Service command group ${[...path, command.name].join(' ')} is also a command`);
			// The group was built here first: the command takes its place, keeps its subcommands and its own options.
			Object.assign(group, command, { commands: group.commands, ownOptions: true });
		} else siblings.push(command);
	}
	const root = host.root?.bind(host);
	const rootOptions = [...(host.options ?? []), ...(definition.options ?? [])];
	const identity = definition.identity;
	if (identity && !rootOptions.some((option) => option.name === identity.option))
		rootOptions.push({ name: identity.option, description: identity.description });
	if (!rootOptions.some((option) => option.name === ServiceCliRedactOption.name))
		rootOptions.push(ServiceCliRedactOption);
	return {
		name: definition.name,
		aliases: definition.aliases,
		description: definition.description,
		examples: definition.examples,
		options: rootOptions,
		commands,
		run: root ? ({ options, help }, context) => root(options, context, help) : undefined,
	};
}
