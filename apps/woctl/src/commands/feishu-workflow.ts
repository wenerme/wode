import { type CliOptions, CliUsageError } from '@wener/common/cli';
import {
	FeishuServiceError,
	FeishuServiceErrorCodes,
	type IFeishuService,
	selectFeishuIdentity,
} from '@wener/common/service/feishu';
import {
	FEISHU_ARCHIVE_CURSOR_LIMIT,
	type FeishuArchiveCheckpoint,
	isFeishuArchiveChat,
	isFeishuArchiveCursor,
} from './feishu-archive-schema';
import { createFeishuServiceToolClient } from '@wener/common/service/feishu/cli';
import { ServiceCliRedactOption } from '@wener/common/service/cli';
import { selectProviderService } from '@wener/common/service/runtime';
import { redact } from '@wener/common/redact';
import { optionNumber, optionString, writeCommandOutput } from '../command-utils';
import type { CliExecution, WoctlCommand } from '../createCli';
import type { FeishuArchiveHost } from './feishu-archive';
import type { FeishuHostPorts } from './feishu-host';
import { parseFeishuHostIdentity } from './feishu-identity';
import {
	ARCHIVE_FILE,
	FeishuArchiveCapacityError,
	mergeMessages,
	parseArchive,
	parseImport,
	parseMessage,
	renderArchive,
	serializeArchive,
	sortMessages,
} from './feishu-archive';
import { createFeishuEventCommand } from './feishu-event';
import { parseFeishuHostOptions } from './feishu-config';

export function feishuWorkflowConnection(context: CliExecution, options: CliOptions) {
	const resolved = context.getConfigContext(options);
	const service = selectProviderService(resolved, {
		provider: 'feishu',
		explicit: optionString(options, 'service'),
		defaults: resolved.defaults,
		resolveProviderName: (name) => context.resolveServiceProvider?.(name) ?? name,
	});
	const config = resolved.services[service];
	const parsed = parseFeishuHostOptions(config.options, context.host.getEnv ?? ((key) => context.host.env?.[key]));
	if (!parsed.success) throw new CliUsageError('Feishu service configuration is invalid');
	return { context: resolved.name, service, domain: parsed.data.domain };
}

const integer = (options: CliOptions, key: string, min: number, max: number) =>
	optionNumber(options, key, { integer: true, min, max });
const windowTime = (options: CliOptions, key: string) => {
	const value = optionString(options, key);
	if (value !== undefined && !/^\d{1,13}$/u.test(value)) throw new CliUsageError(`--${key} requires Unix seconds`);
	return value === undefined ? undefined : String(Number(value));
};
const chat = (options: CliOptions) => {
	const value = optionString(options, 'chat');
	if (!isFeishuArchiveChat(value)) throw new CliUsageError('--chat requires a Feishu chat ID');
	return value;
};
const requireArchive = (archive: FeishuArchiveHost | undefined) => {
	if (!archive) throw new CliUsageError('Feishu chat archives require a native local archive host');
	return archive;
};
const archiveRequired = (text: string | undefined) => {
	if (text === undefined) throw new CliUsageError('Feishu archive.jsonl does not exist');
	return parseArchive(text);
};
function projection<T>(value: T, options: CliOptions): T {
	return options.redact === true ? (redact(value) as T) : value;
}

/**
 * A new archive adopts the caller reported by the standard `whoami`. Every later page request is
 * bound to that principal, so the provider refuses any other caller for the exact grant it would use.
 */
async function adoptPrincipal(
	client: IFeishuService,
	identity: 'tenant' | 'user',
	signal: AbortSignal,
): Promise<string> {
	try {
		const who = await client.whoami({}, { signal });
		if (who.identity !== identity) throw new Error('Unexpected identity');
		return who.principal;
	} catch {
		signal.throwIfAborted();
		throw new CliUsageError('Feishu could not verify the archive principal');
	}
}

const isPrincipalMismatch = (error: unknown) =>
	error instanceof FeishuServiceError && error.code === FeishuServiceErrorCodes.PrincipalMismatch;
const isUnboundUserGrant = (error: unknown) =>
	error instanceof FeishuServiceError && error.code === FeishuServiceErrorCodes.UnboundUserGrant;

const pull = (archive: FeishuArchiveHost | undefined): WoctlCommand => ({
	name: 'pull',
	output: 'fixed',
	arguments: '<dir>',
	description: 'Pull a bounded Feishu chat window into a private local JSONL archive',
	options: [
		{ name: 'chat', description: 'Required Feishu chat ID' },
		{ name: 'start-time', aliases: ['start'], description: 'Window start in Unix seconds (optional)' },
		{ name: 'end-time', aliases: ['end'], description: 'Window end in Unix seconds (default: pull start time)' },
		{ name: 'sort', description: 'API fetch order: asc (default) or desc' },
		{ name: 'page-size', description: 'Messages per page, 1..50 (default 50)' },
		{ name: 'page-limit', description: 'Pages per invocation, 1..100 (default 20)' },
		{ name: 'page-token', description: 'Start a new scan at this cursor; not used with an active checkpoint' },
		{ name: 'restart', type: 'boolean', description: 'Start a new scan without discarding archived messages' },
		ServiceCliRedactOption,
	],
	examples: [{ command: 'woctl feishu chat pull ./chat-archive --chat oc_xxx --page-limit 10' }],
	async run({ args, options }, context) {
		const host = requireArchive(archive);
		if (context.host.runtime)
			throw new CliUsageError('Feishu chat pull requires a local OpenAPI runtime to verify the archive principal');
		if (
			options['output-file'] !== undefined ||
			options.format !== undefined ||
			(options.output !== undefined && options.output !== 'jsonl')
		)
			throw new CliUsageError(
				'Feishu chat pull writes message JSONL to stdout; no output projection or file override is supported',
			);
		const chatId = chat(options);
		const start = windowTime(options, 'start-time');
		const end = windowTime(options, 'end-time');
		if (start !== undefined && end !== undefined && Number(start) > Number(end))
			throw new CliUsageError('--start-time must not be after --end-time');
		const size = integer(options, 'page-size', 1, 50);
		const limit = integer(options, 'page-limit', 1, 100) ?? 20;
		const sortOption = optionString(options, 'sort');
		if (sortOption !== undefined && sortOption !== 'asc' && sortOption !== 'desc')
			throw new CliUsageError('--sort must be asc or desc');
		const cursor = optionString(options, 'page-token');
		if (cursor !== undefined && !isFeishuArchiveCursor(cursor)) throw new CliUsageError('Invalid --page-token');
		const requested = parseFeishuHostIdentity(options);
		const connection = feishuWorkflowConnection(context, options);
		const signal = context.signal;
		const progress = (value: object) => context.stderr?.(JSON.stringify(value));
		return host.withDirectory(args[0], { write: true, create: true, signal }, async (dir) => {
			const content = await dir.read(ARCHIVE_FILE);
			const existing = content === undefined ? undefined : parseArchive(content);
			if (existing && existing.manifest.chatId !== chatId)
				throw new CliUsageError('Feishu archive belongs to another chat');
			const prior = existing?.manifest.checkpoint;
			if (existing && !prior?.principal) {
				throw new CliUsageError(
					'Feishu archive has no verified principal; keep it for offline render/export and pull into a new archive directory',
				);
			}
			const active = prior && !prior.exhausted && options.restart !== true ? prior : undefined;
			// `--as auto` means "not specified", so it resumes with the archive's identity exactly like omitting it.
			const identity = requested ?? prior?.identity ?? selectFeishuIdentity('auto', ['tenant', 'user'])!;
			if (
				prior &&
				(prior.context !== connection.context ||
					prior.service !== connection.service ||
					prior.domain !== connection.domain ||
					prior.identity !== identity)
			) {
				throw new CliUsageError(
					'Feishu archive belongs to another connection or identity; use a new archive directory',
				);
			}
			if (
				active &&
				(cursor !== undefined ||
					(start !== undefined && start !== active.startTime) ||
					(end !== undefined && end !== active.endTime) ||
					(size !== undefined && size !== active.pageSize) ||
					(sortOption !== undefined && sortOption !== active.sort))
			) {
				throw new CliUsageError(
					'Feishu pull options differ from the active checkpoint; use --restart to start another scan',
				);
			}
			let checkpoint: FeishuArchiveCheckpoint = active ?? {
				...connection,
				identity,
				principal: prior?.principal,
				startTime: start,
				endTime: end ?? String(Math.floor(Date.now() / 1000)),
				sort: sortOption ?? 'asc',
				pageSize: size ?? 50,
				fromCursor: cursor !== undefined,
				pages: 0,
				seen: cursor === undefined ? [] : [cursor],
				next: cursor,
				exhausted: false,
			};
			if (checkpoint.startTime !== undefined && Number(checkpoint.startTime) > Number(checkpoint.endTime))
				throw new CliUsageError('--start-time must not be after --end-time');
			const messages = existing?.messages ?? new Map();
			const commit = (value: FeishuArchiveCheckpoint) =>
				dir.write(
					ARCHIVE_FILE,
					serializeArchive({ archive: 'woctl.feishu.chat', version: 1, chatId, checkpoint: value }, messages),
				);
			const atScanLimit = () =>
				checkpoint.pages >= FEISHU_ARCHIVE_CURSOR_LIMIT || checkpoint.seen.length >= FEISHU_ARCHIVE_CURSOR_LIMIT;
			const stopAtScanLimit = () => {
				progress({
					status: 'partial',
					reason: 'scan-limit',
					pages: checkpoint.pages,
					hasMore: true,
					resumable: false,
					hint: 'Use --restart with a smaller time window',
				});
				return { exitCode: 1 };
			};
			if (atScanLimit()) return stopAtScanLimit();
			progress({
				status: active ? 'resuming' : 'starting',
				pages: checkpoint.pages,
				startTime: checkpoint.startTime,
				endTime: checkpoint.endTime,
				sort: checkpoint.sort,
				fromCursor: checkpoint.fromCursor,
				hasCursor: Boolean(checkpoint.next),
			});
			try {
				return await context.withServices(options, async (runtime) => {
					const client = await createFeishuServiceToolClient(runtime, connection.service, {
						readOnly: true,
						signal,
						identity,
					});
					try {
						// An archive keeps its principal; only a new archive asks who the caller is, before any page.
						const principal = checkpoint.principal ?? (await adoptPrincipal(client, identity, signal));
						for (let i = 0; i < limit; i++) {
							signal.throwIfAborted();
							const page = await client.listMessage(
								{
									chatId,
									pageSize: checkpoint.pageSize,
									pageToken: checkpoint.next,
									startTime: checkpoint.startTime,
									endTime: checkpoint.endTime,
									sortType: checkpoint.sort === 'asc' ? 'ByCreateTimeAsc' : 'ByCreateTimeDesc',
								},
								{ signal, context: { principal } },
							);
							const next = page.hasMore ? page.pageToken : undefined;
							if (page.hasMore && (!next || checkpoint.seen.includes(next)))
								throw new CliUsageError(
									next ? 'Feishu returned a repeated page cursor' : 'Feishu returned hasMore without a page cursor',
								);
							if (page.items.length > checkpoint.pageSize)
								throw new CliUsageError('Feishu returned too many messages in a page');
							const changed = mergeMessages(
								messages,
								page.items.map((item) => parseMessage(item, chatId)),
							);
							const advanced: FeishuArchiveCheckpoint = {
								...checkpoint,
								principal,
								pages: checkpoint.pages + 1,
								next,
								exhausted: !page.hasMore,
								seen: next ? [...checkpoint.seen, next] : checkpoint.seen,
							};
							await commit(advanced);
							checkpoint = advanced;
							for (const item of changed) context.stdout(JSON.stringify(projection(item, options)));
							progress({
								status: 'page',
								pages: checkpoint.pages,
								fetched: page.items.length,
								changed: changed.length,
								hasMore: page.hasMore,
							});
							if (checkpoint.exhausted) {
								progress({ status: 'window-exhausted', pages: checkpoint.pages, fromCursor: checkpoint.fromCursor });
								return { exitCode: 0 };
							}
							if (atScanLimit()) return stopAtScanLimit();
						}
						progress({
							status: 'partial',
							reason: 'page-limit',
							pages: checkpoint.pages,
							hasMore: true,
							resumable: true,
						});
						return { exitCode: 2 };
					} finally {
						await client.close();
					}
				});
			} catch (error) {
				if (isUnboundUserGrant(error)) {
					progress({
						status: 'partial',
						reason: 'unbound-user-grant',
						pages: checkpoint.pages,
						resumable: !checkpoint.exhausted,
						hint: 'Run woctl feishu auth login again, then resume',
					});
					throw new CliUsageError(
						'Feishu user grant does not record the signed-in user; run woctl feishu auth login again',
					);
				}
				if (isPrincipalMismatch(error)) {
					progress({
						status: 'partial',
						reason: 'principal-mismatch',
						pages: checkpoint.pages,
						resumable: false,
						hint: 'Use a new archive directory',
					});
					throw new CliUsageError('Feishu archive belongs to another principal; use a new archive directory');
				}
				if (error instanceof FeishuArchiveCapacityError) {
					progress({
						status: 'partial',
						reason: error.reason,
						pages: checkpoint.pages,
						resumable: false,
						hint: 'Use a new archive directory with a smaller time window',
					});
					return { exitCode: 1 };
				}
				progress({
					status: 'partial',
					reason: signal.aborted ? 'cancelled' : 'failed',
					pages: checkpoint.pages,
					resumable: checkpoint.pages > 0 && !checkpoint.exhausted && !atScanLimit(),
				});
				throw error;
			}
		});
	},
});

const render = (archive: FeishuArchiveHost | undefined): WoctlCommand => ({
	offline: true,
	name: 'render',
	arguments: '<dir>',
	description: 'Render a local Feishu archive as Markdown or JSON without connecting to Feishu',
	options: [
		{ name: 'render-format', description: 'markdown (default) or json' },
		{ name: 'check', type: 'boolean', description: 'Compare with the current rendered file, with no writes' },
		ServiceCliRedactOption,
	],
	async run({ args, options }, context) {
		const format = optionString(options, 'render-format') ?? 'markdown';
		if (format !== 'markdown' && format !== 'json') throw new CliUsageError('--render-format must be markdown or json');
		if (options['output-file'] !== undefined)
			throw new CliUsageError('Feishu chat render uses a fixed archive output file');
		const check = options.check === true;
		return requireArchive(archive).withDirectory(args[0], { write: !check, signal: context.signal }, async (dir) => {
			const { messages } = archiveRequired(await dir.read(ARCHIVE_FILE));
			const name = format === 'markdown' ? 'messages.md' : 'messages.json';
			const rendered = renderArchive(projection(sortMessages(messages), options), format);
			const current = (await dir.read(name)) === rendered;
			if (!check && !current) await dir.write(name, rendered);
			writeCommandOutput(
				{ file: name, records: messages.size, current: current || !check, written: !current && !check },
				options,
				context,
			);
			return { exitCode: check && !current ? 1 : 0 };
		});
	},
});

const importCommand = (archive: FeishuArchiveHost | undefined): WoctlCommand => ({
	offline: true,
	name: 'import',
	arguments: '<dir> <file>',
	description: 'Validate or merge a local JSON array or JSONL of Feishu messages; never send messages',
	options: [
		{ name: 'chat', description: 'Required Feishu chat ID' },
		{ name: 'check', type: 'boolean', description: 'Validate without creating or modifying the archive' },
	],
	async run({ args, options }, context) {
		const host = requireArchive(archive);
		const chatId = chat(options);
		const signal = context.signal;
		const incoming = parseImport(await host.readImport(args[1], signal), chatId);
		if (options.check === true) {
			writeCommandOutput({ valid: true, records: incoming.length, written: false }, options, context);
			return;
		}
		await host.withDirectory(args[0], { write: true, create: true, signal }, async (dir) => {
			const current = await dir.read(ARCHIVE_FILE);
			const existing = current === undefined ? undefined : parseArchive(current);
			if (existing && existing.manifest.chatId !== chatId)
				throw new CliUsageError('Feishu archive belongs to another chat');
			const messages = existing?.messages ?? new Map();
			const changed = mergeMessages(messages, incoming);
			if (changed.length)
				await dir.write(
					ARCHIVE_FILE,
					serializeArchive(
						existing?.manifest ?? {
							archive: 'woctl.feishu.chat',
							version: 1,
							chatId,
						},
						messages,
					),
				);
			writeCommandOutput(
				{ valid: true, records: messages.size, changed: changed.length, written: changed.length > 0 },
				options,
				context,
			);
		});
	},
});

export function createFeishuWorkflowCommands(ports: Pick<FeishuHostPorts, 'archive' | 'eventSource'>): WoctlCommand[] {
	const { archive } = ports;
	return [
		{
			name: 'chat',
			description: 'Feishu chat commands and local archives',
			commands: [pull(archive), render(archive), importCommand(archive)],
		},
		createFeishuEventCommand(feishuWorkflowConnection, ports.eventSource),
	];
}
