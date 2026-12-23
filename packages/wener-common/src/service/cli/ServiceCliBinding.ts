import type { CliExample, CliOption } from '../../cli/CliCommand';
import type { ServiceCallOptions, ServiceRuntimeClient } from '../runtime/types';
import type { ServiceCliDefinition, ServiceCliIdentityDeclaration, ServiceCliOperation } from './ServiceCliDefinition';

export interface ServiceCliClientOptions extends ServiceCallOptions {
	readOnly: boolean;
}

export type ServiceCliClientFactory<S> = (
	runtime: ServiceRuntimeClient,
	service: string,
	options: ServiceCliClientOptions,
) => Promise<S>;

/** A provider's static identity, without its factory, schema or configuration. */
export interface ServiceCliProviderMetadata {
	name: string;
	aliases?: readonly string[];
	provides: readonly string[];
}

export type ServiceCliOperationMetadata = Omit<
	ServiceCliOperation<never>,
	'prepare' | 'table' | 'exitCode' | 'moreResults'
>;
export type ServiceCliDefinitionMetadata = Omit<ServiceCliDefinition<never>, 'commands' | 'adHoc' | 'preflight'> & {
	commands: readonly ServiceCliOperationMetadata[];
};

export interface ServiceCliBindingMetadata {
	definition: ServiceCliDefinitionMetadata;
	provider: ServiceCliProviderMetadata;
	/** When set, the command selects any configured service whose provider provides this capability. */
	capability?: string;
}

export interface ServiceCliRegistrationOptions {
	capability?: string;
}

/** The visitor keeps each definition paired with the client type captured by its binding. */
export type ServiceCliRegistrar<T> = <S>(
	definition: ServiceCliDefinition<S>,
	provider: string,
	createClient?: ServiceCliClientFactory<S>,
	options?: ServiceCliRegistrationOptions,
) => T;

export interface ServiceCliBinding {
	readonly metadata: ServiceCliBindingMetadata;
	register<T>(registrar: ServiceCliRegistrar<T>): T;
}

/** Defining or describing a binding never resolves configuration or creates a client. */
export function defineServiceCliBinding<S>(input: {
	provider: ServiceCliProviderMetadata;
	definition: ServiceCliDefinition<S>;
	createClient?: ServiceCliClientFactory<NoInfer<S>>;
	/** Select services by capability instead of by this provider; the provider must provide it. */
	capability?: string;
}): ServiceCliBinding {
	const { createClient } = input;
	const description = describeDefinition(input.definition);
	const definition: ServiceCliDefinition<S> = Object.freeze({
		...description,
		...(input.definition.preflight ? { preflight: Object.freeze({ ...input.definition.preflight }) } : {}),
		...(input.definition.adHoc
			? {
					adHoc: Object.freeze({
						options: Object.freeze([...input.definition.adHoc.options]),
						create: input.definition.adHoc.create,
					}),
				}
			: {}),
		commands: Object.freeze(
			input.definition.commands.map((operation, index) =>
				Object.freeze({
					...description.commands[index]!,
					prepare: operation.prepare,
					...(operation.table ? { table: operation.table } : {}),
					...(operation.exitCode ? { exitCode: operation.exitCode } : {}),
					...(operation.moreResults ? { moreResults: operation.moreResults } : {}),
				}),
			),
		),
	});
	const provider = Object.freeze({
		name: input.provider.name,
		aliases: Object.freeze([...(input.provider.aliases ?? [])]),
		provides: Object.freeze([...input.provider.provides]),
	});
	const { capability } = input;
	if (capability !== undefined && !provider.provides.includes(capability))
		throw new Error(`Provider ${provider.name} does not provide capability ${capability}`);
	const metadata = Object.freeze({ provider, definition: description, ...(capability ? { capability } : {}) });
	return Object.freeze({
		metadata,
		register<T>(registrar: ServiceCliRegistrar<T>): T {
			return registrar(definition, provider.name, createClient, capability ? { capability } : undefined);
		},
	});
}

function describeDefinition<S>(definition: ServiceCliDefinition<S>): ServiceCliDefinitionMetadata {
	return Object.freeze({
		name: definition.name,
		description: definition.description,
		...(definition.aliases ? { aliases: Object.freeze([...definition.aliases]) } : {}),
		...(definition.examples ? { examples: snapshotExamples(definition.examples) } : {}),
		...(definition.options ? { options: snapshotOptions(definition.options) } : {}),
		...(definition.identity ? { identity: snapshotIdentity(definition.identity) } : {}),
		...(definition.helpText !== undefined ? { helpText: definition.helpText } : {}),
		...(definition.exposedConfig ? { exposedConfig: Object.freeze([...definition.exposedConfig]) } : {}),
		commands: Object.freeze(definition.commands.map(snapshotOperation)),
	});
}

type OperationField<K extends keyof ServiceCliOperationMetadata> = (
	value: NonNullable<ServiceCliOperationMetadata[K]>,
) => ServiceCliOperationMetadata[K];
const same = <T>(value: T) => value;
const frozenList = <T>(value: readonly T[]) => Object.freeze([...value]);

type OperationFields = { [K in keyof Required<ServiceCliOperationMetadata>]: OperationField<K> };

/**
 * How each metadata field is copied into the snapshot. Every key of `ServiceCliOperationMetadata` must be listed,
 * so a new host-facing declaration fails to compile until it is registered here instead of being silently lost.
 */
const OPERATION_FIELDS: OperationFields = {
	name: same,
	tool: same,
	description: same,
	output: same,
	group: same,
	variadic: same,
	mutating: same,
	supportsDryRun: same,
	dryRunTools: frozenList,
	localOptions: frozenList,
	optionTools: (value) =>
		Object.freeze(Object.fromEntries(Object.entries(value).map(([name, tools]) => [name, frozenList(tools)]))),
	listItems: same,
	requires: (value) =>
		frozenList(
			value.map((entry) =>
				Object.freeze({
					...(entry.when ? { when: frozenList(entry.when) } : {}),
					...(entry.ports ? { ports: frozenList(entry.ports) } : {}),
					...(entry.writePolicies ? { writePolicies: frozenList(entry.writePolicies) } : {}),
				}),
			),
		),
	aliases: frozenList,
	examples: (value) => snapshotExamples(value),
	argument: same,
	arguments: same,
	options: (value) => snapshotOptions(value),
};

/** Copy one field when present; the correlated key keeps the value and its copier in step. */
function copyField<K extends keyof ServiceCliOperationMetadata>(
	target: Partial<ServiceCliOperationMetadata>,
	source: ServiceCliOperationMetadata,
	key: K,
): void {
	const value = source[key];
	if (value !== undefined && value !== null) target[key] = OPERATION_FIELDS[key](value);
}

/** The static metadata of one operation: registered fields only, without `prepare`, `table` or extras. */
export function snapshotOperation(operation: ServiceCliOperationMetadata): ServiceCliOperationMetadata {
	const snapshot: ServiceCliOperationMetadata = { name: operation.name, description: operation.description };
	for (const key of Object.keys(OPERATION_FIELDS) as (keyof ServiceCliOperationMetadata)[])
		copyField(snapshot, operation, key);
	return Object.freeze(snapshot);
}

/** The registered metadata field names, for tests that compare a snapshot with the full metadata. */
export const SERVICE_CLI_OPERATION_FIELDS = Object.freeze(Object.keys(OPERATION_FIELDS));

function snapshotIdentity(identity: ServiceCliIdentityDeclaration): ServiceCliIdentityDeclaration {
	return Object.freeze({
		option: identity.option,
		description: identity.description,
		values: Object.freeze([...identity.values]),
		...(identity.aliases ? { aliases: Object.freeze({ ...identity.aliases }) } : {}),
		...(identity.omitted !== undefined ? { omitted: identity.omitted } : {}),
	});
}

function snapshotExamples(examples: readonly CliExample[]): readonly CliExample[] {
	return Object.freeze(
		examples.map((example) =>
			Object.freeze({
				command: example.command,
				...(example.description !== undefined ? { description: example.description } : {}),
			}),
		),
	);
}

function snapshotOptions(options: readonly CliOption[]): readonly CliOption[] {
	return Object.freeze(
		options.map((option) =>
			Object.freeze({
				name: option.name,
				description: option.description,
				...(option.aliases ? { aliases: Object.freeze([...option.aliases]) } : {}),
				...(option.type !== undefined ? { type: option.type } : {}),
				...(option.helpScope !== undefined ? { helpScope: option.helpScope } : {}),
				...(option.repeatable !== undefined ? { repeatable: option.repeatable } : {}),
				...(option.variadic !== undefined ? { variadic: option.variadic } : {}),
				...(option.default !== undefined ? { default: option.default } : {}),
				...(option.negatable !== undefined ? { negatable: option.negatable } : {}),
			}),
		),
	);
}
