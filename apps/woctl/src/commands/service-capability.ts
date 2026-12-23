import { applyCliOutputDefaults, type CliOption, type CliOptions, CliUsageError, renderCliOutput, resolveCliOutputSelection } from '@wener/common/cli';
import type { CliOutputMode } from '@wener/common/cli/format/types';
import type { CliServiceConfig, ResolvedCliContext } from 'common/context';
import { optionString, writeCommandOutput } from '../command-utils';
import type { CliExecution } from '../createCli';

export const capabilityOptions: readonly CliOption[] = [
	{ name: 'service', description: 'Select a configured service instance' },
	{ name: 'provider', description: 'Filter configured services by provider type' },
	{ name: 'api', description: 'Filter configured services by provider type (alias of --provider)' },
	{ name: 'list-services', type: 'boolean', description: 'List enabled services supporting this capability' },
	{ name: 'output', aliases: ['o'], description: 'Output: md, json, yaml, table, wide, csv, name, value' },
	{ name: 'json', type: 'boolean', description: 'Output JSON' },
	{ name: 'raw', type: 'boolean', description: 'Emit the raw provider response in JSON or YAML' },
];

type ServiceSelectors = Pick<CliExecution, 'resolveServiceProvider' | 'matchesServiceType' | 'getServiceCapabilities'>;

function canonical(context: ServiceSelectors, type: string): string {
	return context.resolveServiceProvider?.(type) ?? type;
}

function matchesType(context: ServiceSelectors, service: Readonly<CliServiceConfig>, type: string): boolean {
	return context.matchesServiceType?.(service, type) ?? canonical(context, service.provider) === canonical(context, type);
}

/** Context defaults can name an exact provider/alias or a portable capability. */
export function matchesDefaultService(context: ServiceSelectors, service: Readonly<CliServiceConfig>, key: string): boolean {
	return (context.getServiceCapabilities?.(service.provider) ?? []).includes(key) || matchesType(context, service, key);
}

export function capabilityCandidates(
	context: CliExecution,
	resolved: ResolvedCliContext,
	capability: string,
	type?: string,
) {
	return Object.entries(resolved.services)
		.filter(([, config]) => (context.getServiceCapabilities?.(config.provider) ?? []).includes(capability))
		.filter(([, config]) => !type || matchesType(context, config, type))
		.map(([name, config]) => ({ name, provider: canonical(context, config.provider), readOnly: config.readOnly !== false }));
}

export function capabilityType(options: CliOptions, context: CliExecution): string | undefined {
	const provider = optionString(options, 'provider');
	const api = optionString(options, 'api');
	const key = (type: string) => context.getServiceSelectionKey?.(type) ?? canonical(context, type);
	if (provider && api && key(provider) !== key(api))
		throw new CliUsageError('Conflicting --provider and --api');
	return provider ?? api;
}

export function selectCapabilityService(
	context: CliExecution,
	resolved: ResolvedCliContext,
	capability: string,
	options: CliOptions,
): string {
	const type = capabilityType(options, context);
	const candidates = capabilityCandidates(context, resolved, capability, type);
	const explicit = optionString(options, 'service');
	if (explicit) {
		if (!candidates.some((item) => item.name === explicit))
			throw new CliUsageError(`Selected service does not support ${capability} or is disabled`);
		return explicit;
	}
	const configuredDefault = Object.hasOwn(resolved.defaults, capability) ? resolved.defaults[capability] : undefined;
	if (configuredDefault) {
		if (candidates.some((item) => item.name === configuredDefault)) return configuredDefault;
		// A valid default outside an explicit provider filter must never override that filter.
		if (!type || !capabilityCandidates(context, resolved, capability).some((item) => item.name === configuredDefault))
			throw new CliUsageError(`Default ${capability} service is unavailable or does not match the provider filter`);
	}
	// Provider defaults remain useful for existing single-provider contexts.
	const providerDefaults = [
		...new Set(
			Object.entries(resolved.defaults)
				.filter(([key, value]) => candidates.some((item) => item.name === value && matchesType(context, resolved.services[value], key)))
				.map(([, value]) => value),
		),
	];
	if (providerDefaults.length === 1) return providerDefaults[0];
	if (providerDefaults.length > 1)
		throw new CliUsageError(`Conflicting default ${capability} services; select one with --service`);
	if (candidates.length === 1) return candidates[0].name;
	throw new CliUsageError(
		`Select one ${capability} service with --service; available: ${candidates.map((item) => `${item.name} (${item.provider})`).join(', ') || '(none)'}`,
	);
}

export function getCapabilityServiceRows(context: CliExecution, options: CliOptions, capability: string,
	resolved = context.getConfigContext(options)) {
	const candidates = capabilityCandidates(context, resolved, capability, capabilityType(options, context));
	let selected: string | undefined;
	try {
		selected = selectCapabilityService(context, resolved, capability, options);
	} catch {
		/* Listing also works for ambiguous contexts. */
	}
	return candidates.map((item) => ({ ...item, default: item.name === selected }));
}

export function listCapabilityServices(context: CliExecution, options: CliOptions, capability: string,
	resolved?: ResolvedCliContext): void {
	writeCommandOutput(
		getCapabilityServiceRows(context, options, capability, resolved),
		applyCliOutputDefaults(options, context.outputDefaults),
		context,
	);
}

export function capabilityOutputMode(options: CliOptions): CliOutputMode {
	const { format: mode } = resolveCliOutputSelection(options, 'md');
	if (!['md', 'markdown', 'json', 'yaml', 'yml', 'table', 'wide', 'csv', 'name', 'value', 'jsonl'].includes(mode))
		throw new CliUsageError('Output must be md, json, yaml, table, wide, csv, name, value or jsonl');
	if (options.raw && !['json', 'yaml', 'yml'].includes(mode))
		throw new CliUsageError('--raw requires JSON or YAML output');
	return mode as CliOutputMode;
}

export function capabilityDataOutput(value: unknown, mode: CliOutputMode, context: CliExecution, options: CliOptions): void {
	context.signal.throwIfAborted();
	context.stdout(renderCliOutput(value, { ...resolveCliOutputSelection(options, mode), columns: context.columns, compact: options.compact === true }));
}

export function booleanOption(options: CliOptions, key: string, fallback?: boolean): boolean | undefined {
	const value = options[key];
	if (value !== undefined && typeof value !== 'boolean') throw new CliUsageError(`--${key} requires a boolean`);
	return value ?? fallback;
}
