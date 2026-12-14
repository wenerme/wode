import { oc } from '@orpc/contract';
import { LinearDryRunPreviewSchema, type LinearRisk } from '@wener/client/linear';
import { z } from 'zod/v4';
import type { ServiceToolMeta } from '../../runtime/contract';

export type { LinearRisk };

export interface LinearToolMeta extends ServiceToolMeta {
	risk: LinearRisk;
}

/** Fail-closed default: any procedure missing `.meta(linearOp(...))` defaults to a high-risk write. */
export const linear = oc.$meta<LinearToolMeta>({
	risk: 'high-risk-write',
	readOnlyHint: false,
	destructiveHint: true,
});

/** Single metadata helper: tool hints are derived from the declared risk level. */
export function linearOp(meta: {
	risk: LinearRisk;
	description: string;
	supportsDryRun?: true;
	destructiveHint?: boolean;
}): LinearToolMeta {
	return {
		description: meta.description,
		risk: meta.risk,
		readOnlyHint: meta.risk === 'read',
		destructiveHint: meta.destructiveHint ?? meta.risk === 'high-risk-write',
		...(meta.supportsDryRun ? { supportsDryRun: true } : {}),
	};
}

export const linearRead = (description: string) => linearOp({ risk: 'read', description });

export const linearWrite = (description: string, extras: { destructiveHint?: boolean } = {}) =>
	linearOp({ risk: 'write', description, supportsDryRun: true, ...extras });

export const linearHighRisk = (description: string) =>
	linearOp({ risk: 'high-risk-write', description, supportsDryRun: true });

/**
 * A write's output: either the GraphQL DTO or a redacted dry-run preview when `dryRun: true`.
 * Preserves top-level `type: 'object'` in exported JSON Schema for tool consumers.
 */
export function previewable<T extends z.ZodType>(output: T) {
	return z.union([LinearDryRunPreviewSchema, output]).meta({ type: 'object' });
}

/**
 * The shared bridge exports schemas in output mode and rewrites optional fields as nullable.
 * Carry the native input JSON Schema as metadata so discovery retains the DTO's input rules.
 */
export function linearInputSchema<T extends z.ZodType>(schema: T): T {
	const jsonSchema = z.toJSONSchema(schema, { io: 'input' });
	return schema.meta({ ...jsonSchema, required: jsonSchema.required ?? [] });
}
