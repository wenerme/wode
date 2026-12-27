import type { MaybePromise } from '@wener/utils';
import type { CliExample, CliOption, CliOptions } from '../../cli/CliCommand';
import type { CliTable } from '../../cli/render/CliTable';
import type { CliServiceConfig } from '../config';
import type { ServiceWriteRisk } from '../runtime/types';
import { ServiceCliInputError } from './ServiceCliInputError';

export type ServiceCliOptions = CliOptions;
export type ServiceCliOption = CliOption;

/** Invocation-local connection settings; credentials stay behind a scoped resolver. */
export interface ServiceCliAdHocConnection {
	name?: string;
	readOnly?: boolean;
	options?: CliServiceConfig['options'];
	getEnv?(name: string): string | undefined;
}

export interface ServiceCliAdHocDefinition {
	/** Presence of any trigger requests a temporary connection; help never calls create(). */
	options: readonly string[];
	/** Pure validation and construction: no files, environment lookup or network access. */
	create(options: ServiceCliOptions): ServiceCliAdHocConnection;
}

/** How `writeBytes` treats an existing entry; see {@link ServiceCliWriteOptions.existing}. */
export type ServiceCliWritePolicy = 'refuse' | 'replace';
/** Optional host ports a command may need. */
export type ServiceCliHostPort =
	| 'readBytes'
	| 'writeBytes'
	| 'openBytes'
	| 'paths'
	| 'listFiles'
	| 'removeFile'
	| 'renameFile'
	| 'xlsx';

/** Capabilities an invocation needs when any of `when` (option names) is given, or always without `when`. */
export interface ServiceCliHostRequirement {
	when?: readonly string[];
	ports?: readonly ServiceCliHostPort[];
	/** The `existing` policies the invocation passes to `writeBytes`. */
	writePolicies?: readonly ServiceCliWritePolicy[];
}

/** What `listFiles` collects under a folder. */
export interface ServiceCliListFilesOptions {
	/** File name extensions to collect, with the dot and in lower case (`.md`); matched case-insensitively. */
	ext: readonly string[];
	/** Folder names never entered (`.git`, `node_modules`). */
	skip: readonly string[];
	/** More matching files than this is an error, never a truncated list. */
	maxFiles: number;
	/** Folders nested deeper than this below the root are an error. */
	maxDepth: number;
	signal?: AbortSignal;
}

/** How a host writes a file. */
export interface ServiceCliWriteOptions {
	signal?: AbortSignal;
	/**
	 * What to do with an existing entry at the path. `refuse` only creates a new file: anything already there, a link
	 * included, is an error. `replace` swaps an existing regular file for the new content in one step, and refuses a
	 * link or anything that is not a regular file. Without it the host's plain write applies.
	 */
	existing?: ServiceCliWritePolicy;
}

/** How a host moves a staged file into place. */
export interface ServiceCliRenameOptions {
	signal?: AbortSignal;
	/**
	 * What to do with an existing entry at the target, with the same meaning as for `writeBytes`. `refuse` commits only
	 * if nothing is there, in one step that never overwrites (an entry that appears in between fails the move).
	 * `replace` swaps an existing regular file and refuses a link or anything that is not a regular file.
	 */
	existing: ServiceCliWritePolicy;
}

/**
 * What a move did: the file is now at the target either way. `sourceLeft` means the source name could not be removed
 * afterwards; it names the same file, so it only needs deleting.
 */
export interface ServiceCliRenameResult {
	sourceLeft?: boolean;
}

/** How a host opens a file for ranged reads. */
export interface ServiceCliOpenBytesOptions {
	label?: string;
	/**
	 * Refuse a link at the path, whether or not it resolves, rather than following it; anything but a regular file is
	 * refused as always. For a command comparing what it may later replace. Without it, a link the user named is
	 * followed.
	 */
	noFollow?: boolean;
}

/**
 * Whether a host port failed because nothing exists at the path: the host reports it with the code `ENOENT`. Any
 * other failure (no permission, a folder, a link refused under `noFollow`) is not a missing file. Without
 * `noFollow`, a link whose target is missing is followed to nothing and reports `ENOENT` too.
 */
/**
 * The exit status of a list printed without its cursor while more results remain (see
 * `ServiceCliOperation.moreResults`): not a failure (1) nor a usage error (2), so a caller can tell "read on" apart.
 */
export const SERVICE_CLI_EXIT_MORE_RESULTS = 3;

export function serviceCliMissing(error: unknown): boolean {
	return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'ENOENT';
}

/**
 * The host file system's paths, so commands never assemble them. Paths are the host's own (absolute after
 * `resolve`); `relative` answers with `/` separators, ready for a link. `directory` and `file` consult the file
 * system to give real (canonical) paths: a link the user named is followed once, up front, and writes then go to
 * where it pointed.
 */
export interface ServiceCliPaths {
	/** Create `path` as a folder if missing and answer its real path; anything but a folder is refused. */
	directory(path: string): Promise<string>;
	/**
	 * The real path a file at `path` would have: its folder's real path (as far as it exists) and its own name, which
	 * is never followed, so a link there stays a link.
	 */
	file(path: string): Promise<string>;
	/** Resolve as `file`, but require the final entry to be absent, including links. This does not reserve it. */
	newFile?(path: string): Promise<string>;
	/** An absolute, normalized path for one given by the user (relative to the working directory). */
	resolve(path: string): string;
	/** A relative `name` (one or more `/`-separated segments) inside `folder`. */
	join(folder: string, name: string): string;
	/** The folder holding `path`. */
	dirname(path: string): string;
	/** The path from folder `from` to `to`, with `/` separators. */
	relative(from: string, to: string): string;
}

/** What an open file looks like now: its size and an opaque version that changes when the content is rewritten. */
export interface ServiceCliByteSourceState {
	readonly size: number;
	/**
	 * An opaque marker of the content state (a host may derive it from modification times); equal markers mean the
	 * host saw no change. Absent when the host cannot tell.
	 */
	readonly version?: string;
}

/**
 * A local file opened for reading in slices, so a large upload never holds the whole file. Opening it reads no
 * content; `size` and `version` are the state at that moment.
 */
export interface ServiceCliByteSource extends ServiceCliByteSourceState {
	/** `length` bytes from `offset`; fewer only where the file ends (it may have shrunk since it was opened). */
	read(offset: number, length: number, options?: { signal?: AbortSignal }): Promise<Uint8Array>;
	/** The current state through the same open handle, reading no content. */
	stat(options?: { signal?: AbortSignal }): Promise<ServiceCliByteSourceState>;
	close(): Promise<void>;
}

/** One cell of a workbook: text, a number, a boolean, or `null` for an empty cell. */
export type ServiceCliXlsxCell = string | number | boolean | null;

/** One worksheet read from a workbook. */
export interface ServiceCliXlsxSheet {
	name: string;
	/**
	 * The cells from A1, row by row, without trailing empty cells and rows. A cell holds what the file stores: text as
	 * text, a number as a number (its display format dropped), a boolean, a number shown as a date or time as ISO 8601
	 * text (`2024-01-31`, `2024-01-31 08:30:00` or `08:30:00`), and anything else (an error value, a duration) as the
	 * text the file's format shows. A formula cell holds its saved result, empty when the file saved none.
	 */
	rows: ServiceCliXlsxCell[][];
	/** Cells with a formula; `rows` holds their saved results. */
	formulas: number;
	/** Merged ranges; only their top-left cell holds the value. */
	merges: number;
}

export interface ServiceCliXlsxReadOptions {
	/** The sheets to read, by exact name; the others are only listed. Every sheet when omitted. */
	sheets?: readonly string[];
	/** More cells than this in the used ranges of the sheets read is an error, never a shortened workbook. */
	maxCells: number;
	signal?: AbortSignal;
}

/** What a workbook holds: every sheet name in order, and the sheets read, in workbook order. */
export interface ServiceCliXlsxWorkbook {
	names: string[];
	sheets: ServiceCliXlsxSheet[];
}

/** A sheet to write; its name must be a valid XLSX sheet name (1 to 31 characters, none of `[]:*?/\`, unique ignoring case). */
export interface ServiceCliXlsxSheetInput {
	name: string;
	rows: readonly (readonly ServiceCliXlsxCell[])[];
}

/**
 * A host's XLSX codec: bytes to cell values and back, with no file access of its own (files go through `readBytes`
 * and `writeBytes`). It fails with fixed messages (an unreadable workbook, too many cells, a name or a cell XLSX cannot
 * hold) and never shortens content. Text is written as text, never as a formula.
 */
export interface ServiceCliXlsx {
	read(content: Uint8Array, options: ServiceCliXlsxReadOptions): Promise<ServiceCliXlsxWorkbook>;
	write(sheets: readonly ServiceCliXlsxSheetInput[], options?: { signal?: AbortSignal }): Promise<Uint8Array>;
}

export interface ServiceCliInputContext {
	/** Effective write risk for the selected service; the host can raise the contract's base risk. */
	writeRisk?: ServiceWriteRisk;
	args: readonly string[];
	options: ServiceCliOptions;
	readText(value: string, options?: { label?: string; maxBytes?: number }): Promise<string>;
	/** Optional binary input (`@file` or `-`); hosts without file access leave it undefined. */
	readBytes?(value: string, options?: { label?: string; maxBytes?: number }): Promise<Uint8Array>;
	/**
	 * Optional ranged binary input for `@file` (never stdin): opened without reading, then read in slices. Nothing at
	 * the path rejects with code `ENOENT` (see {@link serviceCliMissing}); `noFollow` refuses a link there. Hosts
	 * without file access leave it undefined.
	 */
	openBytes?(value: string, options?: ServiceCliOpenBytesOptions): Promise<ServiceCliByteSource>;
	/** Optional progress channel for people (stderr on a terminal host); never part of the result. */
	progress?(message: string): void;
	/** Optional binary file output; hosts without file access leave it undefined. */
	writeBytes?(path: string, content: Uint8Array, options?: ServiceCliWriteOptions): Promise<void>;
	/**
	 * Optional removal of one regular file, for a command undoing a file it just created; a link or anything but a
	 * regular file is refused. Hosts without file access leave it undefined.
	 */
	removeFile?(path: string, options?: { signal?: AbortSignal }): Promise<void>;
	/**
	 * Optional atomic move of a regular file (never a link) to `to` in the same folder under an existing-entry policy
	 * (see {@link ServiceCliRenameOptions}); for committing a file a command staged. Hosts without file access leave
	 * it undefined.
	 */
	renameFile?(from: string, to: string, options: ServiceCliRenameOptions): Promise<ServiceCliRenameResult>;
	/** Optional path arithmetic of the host's file system, for commands that write files that refer to each other. */
	paths?: ServiceCliPaths;
	/** Optional XLSX workbook codec (bytes to cell values and back); hosts without one leave it undefined. */
	xlsx?: ServiceCliXlsx;
	/**
	 * Optional listing of local files: a file given as `path` is answered as itself; a folder is walked (links inside
	 * it are never followed) for files with one of `ext`. Paths come back resolved, in sorted order.
	 */
	listFiles?(path: string, options: ServiceCliListFilesOptions): Promise<string[]>;
	/** Whether the selected service is read-only; hosts set it before input is read. */
	readOnly?: boolean;
	/** Canonical identity requested through the definition's identity option. */
	identity?: string;
	/** The selected service's configuration options the definition declares in `exposedConfig`, and only those. */
	serviceConfig?: Readonly<Record<string, unknown>>;
}

/** Option names that hold or point at credentials (`appSecret`, `apiKey`, `appIdEnv` …). */
const CREDENTIAL_OPTION = /(secret|token|password|passwd|key|credentials?|cookie|env)$/iu;

/**
 * Enforce what a definition may expose to its commands (`exposedConfig`): never a credential-like option name, and,
 * once the provider's option names are known, only names its options schema defines. A violation is a definition
 * bug, so it throws a plain error rather than a usage error.
 */
export function assertServiceCliExposedConfig(
	names: readonly string[] | undefined,
	providerOptions?: ReadonlySet<string>,
): void {
	for (const name of names ?? []) {
		if (CREDENTIAL_OPTION.test(name))
			throw new Error(`Service CLI definition cannot expose the credential option ${name}`);
		if (providerOptions && !providerOptions.has(name))
			throw new Error(`Service CLI definition exposes ${name}, which the provider options do not define`);
	}
}

/** A provider's selectable execution identity, exposed as one root option. */
export interface ServiceCliIdentityDeclaration {
	option: string;
	description: string;
	/** Canonical values sent to the runtime. */
	values: readonly string[];
	/** Accepted spellings mapped to canonical values. */
	aliases?: Readonly<Record<string, string>>;
	/** A value that means "let the service choose"; it is accepted but never sent. */
	omitted?: string;
}

/** Normalize the identity option without contacting the service. */
export function parseServiceCliIdentity(
	declaration: ServiceCliIdentityDeclaration | undefined,
	options: ServiceCliOptions,
	option = declaration?.option,
): string | undefined {
	if (!option) return undefined;
	const raw = options[option];
	if (raw === undefined) return undefined;
	if (!declaration) throw new ServiceCliInputError(`--${option} is not supported by the selected service`);
	const aliases = declaration.aliases ?? {};
	const value = typeof raw === 'string' && Object.hasOwn(aliases, raw) ? aliases[raw] : raw;
	if (value === declaration.omitted) return undefined;
	if (typeof value !== 'string' || !declaration.values.includes(value)) {
		const accepted = [...declaration.values, ...Object.keys(aliases)].join(', ');
		throw new ServiceCliInputError(`--${option} must be one of ${accepted}`);
	}
	return value;
}

/**
 * A prepared invocation. `local`, present when a `localOptions` option is set, is the entry that runs entirely in this
 * process and takes no client; a host uses it instead of resolving a client.
 */
export type ServiceCliInvoke<S> = ((client: S, options: { signal?: AbortSignal }) => Promise<unknown>) & {
	readonly local?: (options: { signal?: AbortSignal }) => Promise<unknown>;
};

export interface ServiceCliOperation<S> {
	/** Keep the command's fallback when output selection affects behavior (e.g. Base64 vs a downloaded file). */
	output?: 'standard' | 'fixed';
	/** 供宿主在读取输入文件前完成选中服务的只读准入。 */
	mutating?: boolean;
	/** 标记该操作支持 dry-run；宿主可在 `--dry-run` 时放行只读配置的服务继续执行。 */
	supportsDryRun?: boolean;
	/** dry-run 可能派发的工具；宿主在读取输入前确认所选 runtime 均声明 supportsDryRun。 */
	dryRunTools?: readonly string[];
	/**
	 * 设置其中任一布尔选项时（如 `dry-run`、`offline`），命令完全在本进程内运行：宿主不构造 runtime、
	 * 不读取声明、不创建 client，改用 prepare 结果的 `local` 入口（不接收 client）。
	 */
	localOptions?: readonly string[];
	/**
	 * 选项会额外派发的工具（按选项名）。该选项被设置时，
	 * 宿主在读取输入前确认所选 runtime 声明了这些工具，
	 * 避免写入完成后才发现无法跟进。
	 */
	optionTools?: Readonly<Record<string, readonly string[]>>;
	/**
	 * Host capabilities the invocation needs when one of an entry's options is given (for example `--out` needs file
	 * output). The host checks them from the options alone, before any runtime, schema or credential access.
	 */
	requires?: readonly ServiceCliHostRequirement[];
	/**
	 * 列表结果中条目数组所在的键。`--output jsonl` 时
	 * 由共享输出层展开为每行一条（在 `--redact` 之后），
	 * 使分页合并结果与单页结果的 jsonl 形状一致；结果中没有该数组时原样输出。
	 */
	listItems?: string;
	/** 仅用于对人展示；JSON 输出保留完整原始合同结果。 */
	table?(value: unknown): CliTable;
	/**
	 * The exit status for a result that is printed in full but did not fully succeed (a batch where some items
	 * failed); `0` or `undefined` for success.
	 */
	exitCode?(value: unknown): number | undefined;
	/**
	 * For a list: the line telling people how to read on when the result says more results remain, or `undefined`
	 * when it is complete. Whole JSON or YAML output carries the cursor and exits 0; any other output (JSONL items, a
	 * table, a projection) drops it, so the host prints this line on stderr and exits with
	 * {@link SERVICE_CLI_EXIT_MORE_RESULTS}, never a silent success on a cut-off list.
	 */
	moreResults?(value: unknown): string | undefined;
	name: string;
	/** The primary contract tool for host-side policy, when a command directly invokes one tool. */
	tool?: string;
	/** The group the command sits in; space separated names nest groups (`task comment`). */
	group?: string;
	variadic?: boolean;
	aliases?: readonly string[];
	description: string;
	examples?: readonly CliExample[];
	argument?: string;
	/** 多个或可选位置参数；不包含宿主提供的 Service 选择参数。 */
	arguments?: string;
	options?: readonly ServiceCliOption[];
	/**
	 * Prepare arguments/files before the host resolves the authenticated client.
	 * Preserve service results by default; explicit presentation policy belongs to the CLI layer.
	 */
	prepare(context: ServiceCliInputContext): MaybePromise<ServiceCliInvoke<S>>;
}

/** 业务命令由 Provider 所属 cli 维护，宿主只适配解析器、认证、FS 与输出。 */
export interface ServiceCliDefinition<S> {
	name: string;
	aliases?: readonly string[];
	description: string;
	examples?: readonly CliExample[];
	/** 领域级选项由两种宿主共同挂载，配置/认证/transport 选项仍属于宿主。 */
	options?: readonly ServiceCliOption[];
	/** Optional execution identity selection; hosts parse it generically and forward the canonical value. */
	identity?: ServiceCliIdentityDeclaration;
	/**
	 * Pure checks run on a generic `service call` input after it is read and before dispatch, keyed by
	 * tool name. They throw a fixed message and never echo the input.
	 */
	preflight?: Readonly<Record<string, (input: unknown) => void>>;
	helpText?: string;
	adHoc?: ServiceCliAdHocDefinition;
	/**
	 * 命令需要读取的选中服务配置项名（只限非敏感项，如 `domain`）；宿主只把这些项作为 `serviceConfig`
	 * 传给 prepare，其余配置（含凭据环境变量名）不进入命令。宿主用 `assertServiceCliExposedConfig` 强制：
	 * 凭据类名称一律拒绝，且只能是 provider options schema 定义的键。
	 */
	exposedConfig?: readonly string[];
	commands: readonly ServiceCliOperation<S>[];
}

export function serviceCliString(options: ServiceCliOptions, name: string): string | undefined {
	const value = options[name];
	if (value === undefined) return undefined;
	if (typeof value !== 'string') throw new ServiceCliInputError(`--${name} requires one value`);
	return value;
}

export function serviceCliStrings(options: ServiceCliOptions, name: string): string[] | undefined {
	const value = options[name];
	if (value === undefined) return undefined;
	if (typeof value === 'string') return [value];
	if (Array.isArray(value)) return value;
	throw new ServiceCliInputError(`--${name} requires a value`);
}
