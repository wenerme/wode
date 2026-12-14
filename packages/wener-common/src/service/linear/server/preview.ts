import type { LinearDryRunPreview, LinearRisk } from '@wener/client/linear';

const REDACTED = '<redacted>';

/**
 * Redact variable values for dry-run previews so user text, identifiers, and credentials are never echoed.
 * Preserves key structure, `null` (to show explicit field clears), and booleans.
 */
export function redactLinearPreviewValue(value: unknown): unknown {
	if (value === null) return null;
	if (typeof value === 'boolean') return value;
	if (typeof value === 'string' || typeof value === 'number') return REDACTED;
	if (Array.isArray(value)) return REDACTED;
	if (typeof value === 'object') {
		const out: Record<string, unknown> = {};
		for (const [key, entry] of Object.entries(value)) {
			if (entry !== undefined) out[key] = redactLinearPreviewValue(entry);
		}
		return out;
	}
	return REDACTED;
}

export function buildLinearDryRunPreview(params: {
	operation: string;
	kind: 'query' | 'mutation';
	risk: LinearRisk;
	endpoint: string;
	query: string;
	variables: Record<string, unknown>;
}): LinearDryRunPreview {
	return {
		dryRun: true,
		operation: params.operation,
		kind: params.kind,
		risk: params.risk,
		endpoint: params.endpoint,
		query: params.query,
		variables: redactLinearPreviewValue(params.variables) as Record<string, unknown>,
	};
}
