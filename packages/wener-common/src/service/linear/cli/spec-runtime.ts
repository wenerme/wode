import {
	type ServiceCliInputContext,
	type ServiceCliOptions,
	serviceCliString,
	serviceCliStrings,
} from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { linearInteger, linearPageInput, linearReadText, linearRequiredOption } from './input';

/**
 * CLI-layer option/argument parsers shared by JSON-generated Linear CLI commands.
 * Kept under `cli/` so `spec-runtime.ts`, schemas, contracts, handlers, and flows stay CLI-independent.
 */

export const LINEAR_SPEC_CLI_PARSERS = [
	'string',
	'requiredString',
	'teamWithDefault',
	'integer',
	'number',
	'boolean',
	'optionalBoolean',
	'stringArray',
	'textOrFile',
	'jsonObject',
] as const;

export type LinearSpecCliParser = (typeof LINEAR_SPEC_CLI_PARSERS)[number];

/** Resolve `--team`, falling back to exposed `defaultTeam` service config when omitted. */
export function linearCliTeamWithDefault(context: ServiceCliInputContext, optionName = 'team'): string {
	const explicit = serviceCliString(context.options, optionName);
	if (explicit !== undefined) return linearRequiredOption(context.options, optionName);
	const fallback =
		typeof context.serviceConfig?.defaultTeam === 'string' ? context.serviceConfig.defaultTeam.trim() : '';
	if (fallback) return fallback;
	return linearRequiredOption(context.options, optionName);
}

/** Parse a JSON object from inline JSON, `@file`, or `-` stdin; rejects primitives and arrays. */
export async function linearCliJsonObject(
	context: ServiceCliInputContext,
	raw: string,
	label: string,
): Promise<Record<string, unknown>> {
	const text = await linearReadText(context, raw, label);
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new ServiceCliInputError(`${label} must contain valid JSON`);
	}
	if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
		throw new ServiceCliInputError(`${label} must be a JSON object`);
	}
	return parsed as Record<string, unknown>;
}

/** Reject conflicting `--clear-<name>` and `--<name>` pairs before reading local files. */
export function linearCliAssertNoClearConflict(options: ServiceCliOptions, clearOption: string, targetOption: string) {
	if (options[clearOption] && options[targetOption] !== undefined) {
		throw new ServiceCliInputError(`--${clearOption} cannot be combined with --${targetOption}`);
	}
}

export function linearCliReadOptionalString(options: ServiceCliOptions, name: string): string | undefined {
	return serviceCliString(options, name);
}

export function linearCliReadRequiredString(options: ServiceCliOptions, name: string): string {
	return linearRequiredOption(options, name);
}

export function linearCliReadInteger(
	options: ServiceCliOptions,
	name: string,
	min: number,
	max: number,
): number | undefined {
	return linearInteger(options, name, min, max);
}

export function linearCliReadNumber(options: ServiceCliOptions, name: string): number | undefined {
	const value = serviceCliString(options, name);
	if (value === undefined) return undefined;
	const parsed = Number(value.trim());
	if (!value.trim() || !Number.isFinite(parsed)) {
		throw new ServiceCliInputError(`--${name} must be a finite number`);
	}
	return parsed;
}

export function linearCliReadOptionalBoolean(options: ServiceCliOptions, name: string): boolean | undefined {
	const raw = options[name];
	if (raw === undefined) return undefined;
	if (typeof raw === 'boolean') return raw;
	if (typeof raw === 'string') {
		const normalized = raw.trim().toLowerCase();
		if (normalized === 'true') return true;
		if (normalized === 'false') return false;
	}
	throw new ServiceCliInputError(`--${name} must be true or false`);
}

export function linearCliReadStringArray(options: ServiceCliOptions, name: string): string[] | undefined {
	return serviceCliStrings(options, name);
}

export function linearCliPageInput(options: ServiceCliOptions, includeArchived: boolean) {
	const base = linearPageInput(options);
	return includeArchived ? base : { first: base.first, after: base.after };
}
