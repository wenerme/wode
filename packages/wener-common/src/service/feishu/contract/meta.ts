import { oc } from '@orpc/contract';
import type { ServiceToolMeta } from '../../runtime/contract';
import type { FeishuIdentity } from '../auth';

/** Matches the catalog risk levels; `high-risk-write` also needs explicit high-risk confirmation. */
export type FeishuRisk = 'read' | 'write' | 'high-risk-write';
export interface FeishuToolMeta extends ServiceToolMeta {
	risk: FeishuRisk;
	/** Token kinds the upstream API accepts; an empty list means the operation takes no OpenAPI identity. */
	identities: readonly FeishuIdentity[];
	/**
	 * Field names a dry run may show for request parts whose keys the caller chose (a pass-through settings
	 * object); every other caller key is only counted. Declared next to the operation, never in the provider.
	 */
	previewFields?: {
		json?: readonly string[];
		query?: readonly string[];
		/** Fields whose value a preview shows: only non-sensitive enums of the input (checked by tests). */
		values?: readonly string[];
	};
	/**
	 * The generated catalog API id this operation calls, when the catalog lists it. Tests check the declared risk
	 * and identities against that entry; nothing reads it at run time.
	 */
	catalog?: string;
}

type ReadExtras = Pick<FeishuToolMeta, 'catalog'>;
type WriteExtras = Pick<FeishuToolMeta, 'previewFields' | 'catalog'>;

/** A procedure without `.meta(op(...))` stays a high-risk write with no identity, which the provider refuses. */
export const feishu = oc.$meta<FeishuToolMeta>({
	risk: 'high-risk-write',
	identities: [],
	readOnlyHint: false,
	destructiveHint: true,
});
export const both = ['tenant', 'user'] as const;
export const bot = ['tenant'] as const;

/** The single metadata helper: tool hints are derived from the declared risk. */
export function op(
	meta: {
		risk: FeishuRisk;
		identities: readonly FeishuIdentity[];
		description: string;
		supportsDryRun?: true;
	} & WriteExtras,
): FeishuToolMeta {
	return {
		description: meta.description,
		risk: meta.risk,
		identities: meta.identities,
		readOnlyHint: meta.risk === 'read',
		destructiveHint: meta.risk === 'high-risk-write',
		...(meta.supportsDryRun ? { supportsDryRun: true } : {}),
		...(meta.previewFields ? { previewFields: meta.previewFields } : {}),
		...(meta.catalog ? { catalog: meta.catalog } : {}),
	};
}
export const read = (identities: readonly FeishuIdentity[], description: string, extras: ReadExtras = {}) =>
	op({ risk: 'read', identities, description, ...extras });
/** Every typed write accepts `dryRun: true` and then returns a request preview instead of sending. */
export const write = (identities: readonly FeishuIdentity[], description: string, extras: WriteExtras = {}) =>
	op({ risk: 'write', identities, description, supportsDryRun: true, ...extras });
export const highRisk = (identities: readonly FeishuIdentity[], description: string, extras: WriteExtras = {}) =>
	op({ risk: 'high-risk-write', identities, description, supportsDryRun: true, ...extras });
