import type { ServiceWriteRisk } from '../runtime/types';
import type { ServiceCliOptions } from './ServiceCliDefinition';
import { ServiceCliInputError } from './ServiceCliInputError';
import { ServiceCliYesOption, serviceCliRequireYes } from './options';

export const ServiceCliHighRiskOption = {
	name: 'confirm-high-risk', type: 'boolean', description: 'Confirm a high-risk write in addition to --yes',
} as const;

export function serviceCliConfirmOptions(risk: ServiceWriteRisk, mayEscalate = false) {
	return risk === 'high-risk-write' || mayEscalate
		? [ServiceCliYesOption, ServiceCliHighRiskOption]
		: [ServiceCliYesOption];
}

/** Reusable CLI policy; direct SDK callers use their own authorization. The label must be application-defined. */
export function serviceCliConfirmWrite(risk: ServiceWriteRisk, options: ServiceCliOptions, readOnly: boolean | undefined, label: string): void {
	if (readOnly === true) throw new ServiceCliInputError('Selected service is read-only');
	if (risk === 'high-risk-write' && (options.yes !== true || options['confirm-high-risk'] !== true))
		throw new ServiceCliInputError(`${label} requires --yes and --confirm-high-risk`);
	serviceCliRequireYes(options, label);
}
