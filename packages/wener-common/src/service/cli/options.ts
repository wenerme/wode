import { type ServiceCliOption, type ServiceCliOptions, serviceCliString } from './ServiceCliDefinition';
import { ServiceCliInputError } from './ServiceCliInputError';

export const ServiceCliYesOption = { name: 'yes', description: 'Confirm the write operation', type: 'boolean' } as const satisfies ServiceCliOption;

/** Run before reading input or resolving credentials. The action is a fixed command label, not user input. */
export function serviceCliRequireYes(options: ServiceCliOptions, action: string): void {
	if (options.yes !== true) throw new ServiceCliInputError(`${action} requires --yes`);
}

/** A base-10 safe integer, with an inclusive range and no coercion of boolean or repeated flags. */
export function serviceCliInteger(
	options: ServiceCliOptions,
	name: string,
	{ min = 1, max = Number.MAX_SAFE_INTEGER }: { min?: number; max?: number } = {},
): number | undefined {
	const value = serviceCliString(options, name);
	if (value === undefined) return undefined;
	const number = Number(value);
	if (!/^-?\d+$/u.test(value) || !Number.isSafeInteger(number) || number < min || number > max)
		throw new ServiceCliInputError(`--${name} must be an integer between ${min} and ${max}`);
	return number;
}
