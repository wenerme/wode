import { type VaultJsonObject, VAULT_MAX_JSON_BYTES, parseVaultJson } from '@wener/client/vault';
import { type CliContext, type CliInput, type CliOptions, CliUsageError, renderCliOutput } from '@wener/common/cli';
import { getCliOutputOptions } from '@wener/common/cli/getCliOutputOptions';
import { serviceCliConfirmOptions, serviceCliConfirmWrite } from '@wener/common/service/cli';
import {
	type IVaultService,
	type VaultServiceContract,
	type VaultServiceHostPort,
	createVaultService,
	getVaultWriteRisk,
	parseVaultServiceOptions,
	preflightVaultDatabaseRole,
	preflightVaultOperation,
} from '@wener/common/service/vault';
import type { CliConfig } from 'common/context';
import { optionString, optionStrings, readCommandBytes, writeCommandOutput } from '../command-utils';
import { listCapabilityServices, selectCapabilityService } from '../commands/service-capability';
import type { CliExecution, WoctlCommand } from '../createCli';

type Operation = keyof typeof VaultServiceContract;
type Location = { mount: string; path: string };
type Call = { signal: AbortSignal };

export interface CliVaultHost {
	connection(snapshot: CliConfig): VaultServiceHostPort;
	prepareSecretFile?(path: string, options: Call): Promise<{ write(content: Uint8Array, options: Call): Promise<void> }>;
	allowSecretStdout?(context: Pick<CliContext, 'term'>): boolean;
}

function selectVault(options: CliOptions, context: CliExecution) {
	if (options['list-services'] === true) throw new CliUsageError('--list-services is only available on the vault command');
	const resolved = userVaultContext(context, options);
	const name = selectCapabilityService(context, resolved, 'vault', options);
	return { name, config: resolved.services[name] };
}

function userVaultContext(context: CliExecution, options: CliOptions) {
	return context.getUserConfigContext?.(options) ?? context.getConfigContext(options);
}

async function openVault(context: CliExecution, selection: ReturnType<typeof selectVault>): Promise<IVaultService> {
	const { host } = context;
	if (host.runtime || !host.vault) throw new CliUsageError('Vault requires an authorized local host');
	const snapshot = await host.config.load({ context: context.selectedContext });
	context.signal.throwIfAborted();
	return createVaultService({ ...selection, host: host.vault.connection(snapshot), fetch: host.fetch });
}

function location(args: readonly string[]): Location {
	return { mount: args[0], path: args[1] };
}

function positiveVersion(value: string | undefined, flag: string): number {
	if (value === undefined || !/^[1-9][0-9]*$/u.test(value) || !Number.isSafeInteger(Number(value)))
		throw new CliUsageError(`${flag} requires a positive integer`);
	return Number(value);
}

function metadataCommand<I>(definition: {
	name: string;
	operation: Operation;
	description: string;
	arguments?: string;
	input(args: readonly string[]): I;
	invoke(service: IVaultService, input: I, options: Call): Promise<unknown>;
}): WoctlCommand {
	return {
		name: definition.name,
		description: definition.description,
		...(definition.arguments ? { arguments: definition.arguments } : {}),
		async run({ args, options }, context) {
			const selection = selectVault(options, context);
			const input = definition.input(args);
			preflightVaultOperation(selection.config, definition.operation, input);
			const service = await openVault(context, selection);
			writeCommandOutput(await definition.invoke(service, input, { signal: context.signal }), options, context);
		},
	};
}

type MutationInput = Location & { cas?: number; versions?: number[]; json: VaultJsonObject };
interface Mutation {
	name: string;
	operation: Operation;
	description: string;
	body?: 'data' | 'patch';
	cas?: 'required' | 'optional';
	versions?: true;
	invoke(service: IVaultService, input: MutationInput, options: Call): Promise<unknown>;
}

async function writeVaultBytes(stream: WritableStream<Uint8Array>, bytes: Uint8Array, signal: AbortSignal) {
	signal.throwIfAborted();
	const writer = stream.getWriter();
	try { await writer.write(bytes); }
	finally { writer.releaseLock(); }
}

async function readSecretJson(source: string, context: CliExecution): Promise<VaultJsonObject> {
	try {
		const bytes = await readCommandBytes(source, context, { maxBytes: VAULT_MAX_JSON_BYTES });
		const value = parseVaultJson(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
		if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error();
		return value as VaultJsonObject;
	} catch {
		context.signal.throwIfAborted();
		throw new CliUsageError('Vault input must be a UTF-8 JSON object within size and numeric limits');
	}
}

function requireWriteRisk(operation: Operation) {
	const risk = getVaultWriteRisk(operation);
	if (!risk) throw new TypeError('Vault mutation is missing its write policy');
	return risk;
}

function requireSecretInput(options: CliOptions) {
	const source = optionString(options, 'input');
	if (!source || (source !== '-' && (!source.startsWith('@') || source.length === 1)))
		throw new CliUsageError('Provide Vault input with --input @file or --input -');
	return source;
}

function requireSummaryStream(context: CliExecution) {
	const output = context.stdoutStream ?? context.writeStream;
	if (!output || output.locked) throw new CliUsageError('Host does not provide an available Vault summary stream');
	return output;
}

async function writeVaultSummary(output: WritableStream<Uint8Array>, result: unknown, options: CliOptions, context: CliExecution) {
	try {
		const summary = renderCliOutput(result, getCliOutputOptions(context, options));
		await writeVaultBytes(output, new TextEncoder().encode(summary.endsWith('\n') ? summary : `${summary}\n`), context.signal);
	} catch {
		throw new Error('Vault applied the change, but its summary was not delivered');
	}
}

function mutationCommand(action: Mutation): WoctlCommand {
	const risk = requireWriteRisk(action.operation);
	return {
		name: action.name,
		description: action.description,
		arguments: '<mount> <path>',
		options: [
			...serviceCliConfirmOptions(risk),
			...(action.body ? [{ name: 'input', description: 'Read a JSON object from @file or - (stdin)' }] : []),
			...(action.cas ? [{ name: 'cas', description: 'Expected current KV v2 version' }] : []),
			...(action.versions ? [{ name: 'version', repeatable: true, description: 'Version to affect (repeatable)' }] : []),
		],
		async run({ args, options }, context) {
			const selection = selectVault(options, context);
			serviceCliConfirmWrite(risk, options, selection.config.readOnly !== false, `Vault KV ${action.name}`);
			const expected = optionString(options, 'cas');
			const cas = expected !== undefined || action.cas === 'required' ? positiveVersion(expected, '--cas') : undefined;
			const versions = action.versions ? optionStrings(options, 'version').map((value) => positiveVersion(value, '--version')) : undefined;
			const target = location(args);
			const request = {
				...target,
				...(cas !== undefined ? { cas } : {}),
				...(versions !== undefined ? { versions } : {}),
				...(action.body ? { [action.body]: {} } : {}),
			};
			const source = action.body ? requireSecretInput(options) : undefined;
			preflightVaultOperation(selection.config, action.operation, request);
			const output = requireSummaryStream(context);
			const service = await openVault(context, selection);
			const json = source === undefined ? {} : await readSecretJson(source, context);
			const result = await action.invoke(service, { ...target, cas, versions, json }, { signal: context.signal });
			await writeVaultSummary(output, result, options, context);
		},
	};
}

const mutations: readonly Mutation[] = [
	{ name: 'create', operation: 'kvCreate', description: 'Create a KV v2 key with no existing version', body: 'data',
		invoke: (svc, { mount, path, json }, o) => svc.kvCreate({ mount, path, data: json }, o) },
	{ name: 'put', operation: 'kvPut', description: 'Replace the entire key; KV v2 requires CAS', body: 'data', cas: 'optional',
		invoke: (svc, { mount, path, json, cas }, o) => svc.kvPut({ mount, path, data: json, ...(cas !== undefined ? { cas } : {}) }, o) },
	{ name: 'patch', operation: 'kvPatch', description: 'Apply a JSON Merge Patch to KV v2 with CAS', body: 'patch', cas: 'required',
		invoke: (svc, { mount, path, json, cas }, o) => svc.kvPatch({ mount, path, patch: json, cas: cas! }, o) },
	{ name: 'delete', operation: 'kvDeleteLatest', description: 'Soft-delete the latest KV v2 version',
		invoke: (svc, { mount, path }, o) => svc.kvDeleteLatest({ mount, path }, o) },
	{ name: 'delete-versions', operation: 'kvDeleteVersions', description: 'Soft-delete specified KV v2 versions', versions: true,
		invoke: (svc, { mount, path, versions }, o) => svc.kvDeleteVersions({ mount, path, versions: versions! }, o) },
	{ name: 'undelete', operation: 'kvUndeleteVersions', description: 'Restore soft-deleted KV v2 versions', versions: true,
		invoke: (svc, { mount, path, versions }, o) => svc.kvUndeleteVersions({ mount, path, versions: versions! }, o) },
	{ name: 'destroy', operation: 'kvDestroyVersions', description: 'Permanently destroy specified KV v2 versions', versions: true,
		invoke: (svc, { mount, path, versions }, o) => svc.kvDestroyVersions({ mount, path, versions: versions! }, o) },
	{ name: 'purge', operation: 'kvPurgeMetadata', description: 'Permanently delete the KV v2 key and all its versions',
		invoke: (svc, { mount, path }, o) => svc.kvPurgeMetadata({ mount, path }, o) },
	{ name: 'delete-v1', operation: 'kvDeleteV1', description: 'Permanently delete a KV v1 key',
		invoke: (svc, { mount, path }, o) => svc.kvDeleteV1({ mount, path }, o) },
];

async function prepareSecretOutput(options: CliOptions, context: CliExecution, allowReveal = true) {
	const path = optionString(options, 'secret-out');
	const reveal = options.reveal === true;
	if (!allowReveal && (reveal || path === undefined || !path.trim() || path === '-'))
		throw new CliUsageError('Vault database credentials require --secret-out FILE');
	if ((path !== undefined) === reveal || (path !== undefined && (!path.trim() || path === '-')))
		throw new CliUsageError('Choose one of --secret-out FILE or --reveal');
	if (['json', 'output', 'format', 'compact'].some((key) => options[key] !== undefined))
		throw new CliUsageError('Vault secret output does not support presentation flags');
	const host = context.host.vault;
	if (context.host.runtime || !host) throw new CliUsageError('Vault requires an authorized local host');
	if (path !== undefined) {
		if (!host.prepareSecretFile) throw new CliUsageError('Host does not provide protected Vault file output');
		return { reveal, sink: await host.prepareSecretFile(path, { signal: context.signal }) };
	}
	const stream = context.stdoutStream ?? context.writeStream;
	if (!host.allowSecretStdout?.(context) || !stream || stream.locked)
		throw new CliUsageError('Host does not allow Vault secrets on stdout; use --secret-out FILE');
	return {
		reveal,
		sink: {
			write: (content: Uint8Array, { signal }: Call) => writeVaultBytes(stream, content, signal),
		},
	};
}

function secretBytes(value: unknown, asRawString: boolean, reveal: boolean): Uint8Array {
	const encoder = new TextEncoder();
	if (asRawString && typeof value === 'string') {
		const bytes = encoder.encode(value);
		if (new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes) !== value)
			throw new CliUsageError('Vault field cannot be written as exact UTF-8; request the full JSON object');
		return bytes;
	}
	const json = JSON.stringify(value);
	// An opted-in terminal must not interpret control sequences inside values as terminal control commands.
	const output = reveal ? json.replace(/[\p{Cc}\p{Cf}]/gu, (character) =>
		character.split('').map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`).join('')) : json;
	return encoder.encode(`${output}\n`);
}

function readSecretCommand(): WoctlCommand {
	return {
		name: 'get',
		description: 'Read a secret into an explicit, protected output',
		arguments: '<mount> <path>',
		output: 'custom',
		options: [
			{ name: 'version', description: 'Read a historical KV v2 version' },
			{ name: 'field', description: 'Select one top-level key' },
			{ name: 'secret-out', description: 'Create a new private file with the secret' },
			{ name: 'reveal', type: 'boolean', description: 'Write secret JSON to stdout if permitted by the local host' },
		],
		async run({ args, options }, context) {
			const selection = selectVault(options, context);
			const requested = optionString(options, 'version');
			const field = optionString(options, 'field');
			const input = { ...location(args), ...(requested === undefined ? {} : { version: positiveVersion(requested, '--version') }) };
			preflightVaultOperation(selection.config, 'kvRead', input);
			const { reveal, sink } = await prepareSecretOutput(options, context);
			const service = await openVault(context, selection);
			const { data } = await service.kvRead(input, { signal: context.signal });
			if (field !== undefined && !Object.hasOwn(data, field)) throw new CliUsageError('Selected Vault field does not exist');
			const bytes = secretBytes(field === undefined ? data : data[field], field !== undefined && !reveal, reveal);
			try { await sink.write(bytes, { signal: context.signal }); }
			catch { throw new Error('Vault secret output was not delivered'); }
		},
	};
}

function databaseCredentialsCommand(dynamic: boolean): WoctlCommand {
	const operation = dynamic ? 'databaseIssue' : 'databaseStaticCredentials';
	const risk = dynamic ? requireWriteRisk(operation) : undefined;
	return {
		name: dynamic ? 'issue' : 'static-creds',
		description: dynamic ? 'Create a leased database account and write its credentials to a private file' : 'Read current credentials for a static database role into a private file',
		arguments: '<mount> <role>',
		output: 'custom',
		options: [
			...(risk ? serviceCliConfirmOptions(risk) : []),
			{ name: 'secret-out', description: 'Create a new private file for credentials and any lease' },
		],
		async run({ args, options }, context) {
			const selection = selectVault(options, context);
			if (risk) serviceCliConfirmWrite(risk, options, selection.config.readOnly !== false, 'Vault database issue');
			const input = { mount: args[0], role: args[1] };
			preflightVaultOperation(selection.config, operation, input);
			const { sink } = await prepareSecretOutput(options, context, false);
			const service = await openVault(context, selection);
			const call = { signal: context.signal };
			const result = await service[operation](input, call);
			try { await sink.write(secretBytes(result, false, false), call); }
			catch {
				throw new Error(dynamic
					? 'Vault issued a database lease, but the credentials were not delivered. The lease may remain active until it expires.'
					: 'Vault secret output was not delivered');
			}
		},
	};
}

function databaseRevokeCommand(): WoctlCommand {
	const operation = 'databaseRevoke';
	const risk = requireWriteRisk(operation);
	return {
		name: 'revoke',
		description: 'Synchronously revoke one lease from a database issue receipt',
		arguments: '<mount> <role>',
		options: [
			...serviceCliConfirmOptions(risk),
			{ name: 'input', description: 'Read the protected issue receipt from @file or - (stdin)' },
		],
		async run({ args, options }, context) {
			const selection = selectVault(options, context);
			serviceCliConfirmWrite(risk, options, selection.config.readOnly !== false, 'Vault database revoke');
			const role = { mount: args[0], role: args[1] };
			preflightVaultDatabaseRole(selection.config, operation, role);
			const source = requireSecretInput(options);
			const output = requireSummaryStream(context);
			const service = await openVault(context, selection);
			const { lease } = await readSecretJson(source, context);
			if (!lease || typeof lease !== 'object' || Array.isArray(lease) || !Object.hasOwn(lease, 'id') || typeof lease.id !== 'string')
				throw new CliUsageError('Vault database revoke requires a database issue receipt');
			const input = { ...role, leaseId: lease.id };
			preflightVaultOperation(selection.config, operation, input);
			const result = await service.databaseRevoke(input, { signal: context.signal });
			await writeVaultSummary(output, result, options, context);
		},
	};
}

export function createVaultCommand(): WoctlCommand {
	return {
		name: 'vault',
		serviceCapability: 'vault',
		description: 'Read and manage secrets through configured Vault or OpenBao services',
		options: [
			{ name: 'service', description: 'Select a configured Vault service' },
			{ name: 'list-services', type: 'boolean', description: 'List configured Vault services without connecting' },
		],
		run({ help, options }: CliInput, context) {
			if (options['list-services'] === true) listCapabilityServices(context, options, 'vault', userVaultContext(context, options));
			else context.stdout(help);
		},
		commands: [
			metadataCommand({ name: 'status', operation: 'status', description: 'Check Vault health without using credentials',
				input: () => ({}), invoke: (svc, input, o) => svc.status(input, o) }),
			metadataCommand({ name: 'whoami', operation: 'whoami', description: 'Inspect current Vault token metadata without printing the token',
				input: () => ({}), invoke: (svc, input, o) => svc.whoami(input, o) }),
			{
				name: 'mounts', description: 'List locally declared mount aliases without connecting',
				run({ options }, context) {
					const { config } = selectVault(options, context);
					const { mounts } = parseVaultServiceOptions(config);
					writeCommandOutput(Object.entries(mounts ?? {}).map(([alias, mount]) => ({ alias, ...mount })), options, context);
				},
			},
			{
				name: 'kv', description: 'Read and change key-value secrets',
				commands: [
					metadataCommand({ name: 'list', operation: 'kvList', arguments: '<mount> [path]', description: 'List keys in one directory without reading values',
						input: (args) => ({ mount: args[0], ...(args[1] === undefined ? {} : { path: args[1] }) }),
						invoke: (svc, input, o) => svc.kvList(input, o) }),
					metadataCommand({ name: 'metadata', operation: 'kvMetadata', arguments: '<mount> <path>', description: 'Read KV v2 version metadata without reading values',
						input: location, invoke: (svc, input, o) => svc.kvMetadata(input, o) }),
					readSecretCommand(),
					...mutations.map(mutationCommand),
				],
			},
			{
				name: 'database', description: 'Read and lease credentials for configured database roles',
				commands: [databaseCredentialsCommand(false), databaseCredentialsCommand(true), databaseRevokeCommand()],
			},
		],
	};
}
