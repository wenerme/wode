import type {
	ServiceCliIdentityDeclaration,
	ServiceCliInputContext,
	ServiceCliOption,
} from '../../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../../cli/ServiceCliInputError';
import { type FeishuRequestedIdentity, selectFeishuIdentity } from '../../auth';
import type { FeishuRisk } from '../../contract/meta';
import { type FeishuOperationName, feishuOperationMeta } from '../../FeishuServiceContract';

/** `--as` is declared once for the whole command tree; hosts parse and forward the canonical value. */
export const FeishuCliIdentity: ServiceCliIdentityDeclaration = {
	option: 'as',
	description: 'OpenAPI identity: auto, user (me), or tenant (bot)',
	values: ['auto', 'user', 'tenant'],
	aliases: { me: 'user', bot: 'tenant' },
	omitted: 'auto',
};

export const feishuYesOption = { name: 'yes', description: 'Confirm the write operation', type: 'boolean' } as const;
export const feishuHighRiskOption = {
	name: 'confirm-high-risk',
	description: 'Confirm a high-risk write in addition to --yes',
	type: 'boolean',
} as const;
export const feishuDryRunOption = {
	name: 'dry-run',
	description:
		'Preview the request in this process, without the runtime, credentials or HTTP; needs neither confirmation nor a writable service',
	type: 'boolean',
} as const;

type GateContext = Pick<ServiceCliInputContext, 'options' | 'readOnly' | 'identity'>;

/**
 * The pre-input gate for a risk and identity list: a write needs a writable service and --yes, a
 * high-risk write also --confirm-high-risk, and an explicit identity must be accepted.
 */
export function feishuGateRisk(
	context: GateContext,
	meta: { risk: FeishuRisk; identities: readonly string[] },
	label: string,
): void {
	if (meta.risk !== 'read') {
		if (context.readOnly === true) throw new ServiceCliInputError('Selected service is read-only');
		if (context.options.yes !== true) throw new ServiceCliInputError(`Feishu ${label} requires --yes`);
		if (meta.risk === 'high-risk-write' && context.options['confirm-high-risk'] !== true)
			throw new ServiceCliInputError(`Feishu ${label} is a high-risk write and requires --confirm-high-risk`);
	}
	const requested = context.identity as FeishuRequestedIdentity | undefined;
	if (requested === undefined) return;
	if (meta.identities.length === 0) throw new ServiceCliInputError(`Feishu ${label} does not accept --as`);
	if (!selectFeishuIdentity(requested, meta.identities as readonly ('tenant' | 'user')[]))
		throw new ServiceCliInputError(`Requested Feishu identity is not supported by ${label}`);
}

/** The gate for one contract operation, derived from its metadata. Call it before reading any input. */
export function feishuGate(context: GateContext, tool: FeishuOperationName, label: string): void {
	feishuGateRisk(context, feishuOperationMeta(tool), label);
}

const RISK_ORDER: readonly FeishuRisk[] = ['read', 'write', 'high-risk-write'];
export const feishuHighestRisk = (risks: readonly FeishuRisk[]) =>
	risks.reduce((top, value) => (RISK_ORDER.indexOf(value) > RISK_ORDER.indexOf(top) ? value : top), 'read');

/** Confirmation options for a risk; commands that may dispatch several tools take the highest. */
export function feishuConfirmOptions(risk: FeishuRisk): ServiceCliOption[] {
	return risk === 'read' ? [] : risk === 'write' ? [feishuYesOption] : [feishuYesOption, feishuHighRiskOption];
}

/** The gate text appended to every write command description, derived from the risk. */
export function feishuConfirmText(risk: FeishuRisk): string {
	if (risk === 'write') return 'requires --yes and a writable service';
	if (risk === 'high-risk-write')
		return 'a high-risk write that requires --yes, --confirm-high-risk and a writable service';
	return '';
}

/** A write stays a write: a command may only choose between the two write levels. */
export type FeishuWriteRisk = Exclude<FeishuRisk, 'read'>;
export function feishuWriteRisk(risk: unknown, label: string): FeishuWriteRisk {
	if (risk !== 'write' && risk !== 'high-risk-write') throw new Error(`Feishu ${label} may only choose a write risk`);
	return risk;
}
