import type { FeishuDomain } from '@wener/client/feishu/server';
import {
	type FeishuRefExtra,
	type FeishuRefKind,
	feishuBrandMismatch,
	isFeishuLink,
	parseFeishuRef,
} from '@wener/client/feishu/resolve';
import type { ServiceCliInputContext } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { FeishuCliCommand } from '../IFeishuService';
import { feishuArg, feishuRequired } from './input';

type RefContext = Pick<ServiceCliInputContext, 'serviceConfig'>;

/**
 * A link names one brand; it must match the selected service's `domain` (Feishu by default). Hosts that pass no
 * service configuration skip the check, and hosts that do not tell a brand (`larkoffice.com`) are accepted.
 */
export function feishuAssertBrand(context: RefContext, brand: FeishuDomain | undefined): void {
	if (!context.serviceConfig) return;
	const message = feishuBrandMismatch(brand, context.serviceConfig.domain === 'lark' ? 'lark' : 'feishu');
	if (message) throw new ServiceCliInputError(message);
}

/**
 * An argument that takes an ID or token also takes a link to it: the link is classified offline (no credentials,
 * no request) and reduced to its token, with the kind it names and the sub-object hints it carries (`extra`: a Base
 * link's `table` and `view` …). Bare values pass through unchanged, without a kind,
 * for the usual validation. A link must be whole and unambiguous; one that is not, of another kind, or of the other
 * brand is refused. A wiki link is refused with a pointer to `resolve`, because the object behind a node is only
 * known online and may not be of the kind the command needs. Messages name the argument, never the value.
 */
export function feishuRefToken<K extends FeishuRefKind>(
	context: RefContext,
	value: string,
	label: string,
	kinds: readonly K[],
): { token: string; kind?: K; extra?: FeishuRefExtra } {
	const trimmed = value.trim();
	if (!isFeishuLink(trimmed)) return { token: trimmed };
	const ref = parseFeishuRef(trimmed);
	if (ref.kind === 'wiki')
		throw new ServiceCliInputError(
			`${label} is a wiki link; find the object behind it first with: ${FeishuCliCommand} resolve <link>`,
		);
	const kind = kinds.find((entry) => entry === ref.kind);
	if (!ref.supported || !ref.token || !kind)
		throw new ServiceCliInputError(`${label} must be a ${kinds.join(' or ')} link or ID`);
	feishuAssertBrand(context, ref.brand);
	return { token: ref.token, kind, ...(ref.extra ? { extra: ref.extra } : {}) };
}

/** A positional ID or token argument that also takes a link. */
export function feishuRefArg(
	context: Pick<ServiceCliInputContext, 'args' | 'serviceConfig'>,
	index: number,
	label: string,
	kinds: readonly FeishuRefKind[],
): string {
	return feishuRefToken(context, feishuArg(context.args, index, label), label, kinds).token;
}

/** A required option that takes an ID, token or link. */
export function feishuRefOption(
	context: Pick<ServiceCliInputContext, 'options' | 'serviceConfig'>,
	name: string,
	kinds: readonly FeishuRefKind[],
): string {
	return feishuRefToken(context, feishuRequired(context.options, name), `--${name}`, kinds).token;
}
