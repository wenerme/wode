import type { ServiceCliInputContext, ServiceCliOption } from '../../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../../cli/ServiceCliInputError';
import { type LinearOperationName, type LinearRisk, linearOperationMeta } from '../../LinearServiceContract';

export const linearYesOption = { name: 'yes', description: 'Confirm mutation', type: 'boolean' } as const;
export const linearHighRiskOption = {
	name: 'confirm-high-risk',
	description: 'Confirm a high-risk write in addition to --yes',
	type: 'boolean',
} as const;
export const linearDryRunOption = {
	name: 'dry-run',
	description:
		'Preview the GraphQL request locally without credentials or network access; needs neither --yes nor a writable service',
	type: 'boolean',
} as const;

export type LinearGateContext = Pick<ServiceCliInputContext, 'options' | 'readOnly'>;

/**
 * Pre-input 3-tier risk gate:
 * - `read`: allowed on read-only services
 * - `write`: requires a writable service and `--yes`
 * - `high-risk-write`: also requires `--confirm-high-risk`
 * Always called before reading local files, stdin, or credentials.
 */
export function linearGateRisk(context: LinearGateContext, meta: { risk: LinearRisk }, label: string): void {
	if (meta.risk === 'read') return;
	if (context.readOnly === true) throw new ServiceCliInputError('Selected service is read-only');
	if (context.options.yes !== true) throw new ServiceCliInputError(`Linear ${label} requires --yes`);
	if (meta.risk === 'high-risk-write' && context.options['confirm-high-risk'] !== true) {
		throw new ServiceCliInputError(`Linear ${label} is a high-risk write and requires --confirm-high-risk`);
	}
}

/** Enforce the gate for a single declared contract operation. */
export function linearGate(context: LinearGateContext, tool: LinearOperationName, label: string): void {
	linearGateRisk(context, linearOperationMeta(tool), label);
}

const RISK_ORDER: readonly LinearRisk[] = ['read', 'write', 'high-risk-write'];

export function linearHighestRisk(risks: readonly LinearRisk[]): LinearRisk {
	return risks.reduce((top, value) => (RISK_ORDER.indexOf(value) > RISK_ORDER.indexOf(top) ? value : top), 'read');
}

export function linearConfirmOptions(risk: LinearRisk): ServiceCliOption[] {
	return risk === 'read' ? [] : risk === 'write' ? [linearYesOption] : [linearYesOption, linearHighRiskOption];
}

export function linearConfirmText(risk: LinearRisk): string {
	if (risk === 'write') return 'requires --yes and a writable service';
	if (risk === 'high-risk-write')
		return 'a high-risk write that requires --yes, --confirm-high-risk and a writable service';
	return '';
}
