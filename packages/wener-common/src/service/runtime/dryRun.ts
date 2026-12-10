/**
 * Narrow, opt-in bypass for the read-only guard: only applies when the tool/operation itself
 * declares `supportsDryRun: true` *and* the caller's input is a plain object with `dryRun: true`.
 * This never bypasses read-only for tools that don't explicitly support it (e.g. Grafana's
 * generic `request`, whose body may carry an arbitrary `dryRun` field that must not grant it
 * write access).
 */
/** Fixed message when a preview is requested from a tool the selected runtime does not declare as previewable. */
export const SERVICE_DRY_RUN_UNSUPPORTED = 'Selected service operation does not support --dry-run';

/** The input asks for a preview (`dryRun: true` on a plain object). */
export function hasDryRunFlag(input: unknown): boolean {
	return input !== null && typeof input === 'object' && !Array.isArray(input) && (input as Record<string, unknown>).dryRun === true;
}

/**
 * Refuse a preview the selected runtime has not declared, regardless of the service's read-only
 * setting: an older runtime that ignores `dryRun` would otherwise perform the write.
 */
export function assertDryRunSupported(supportsDryRun: boolean | undefined, input: unknown): void {
	if (hasDryRunFlag(input) && supportsDryRun !== true) throw new Error(SERVICE_DRY_RUN_UNSUPPORTED);
}

export function isDryRunBypass(supportsDryRun: boolean | undefined, input: unknown): boolean {
	if (supportsDryRun !== true) return false;
	if (input === null || typeof input !== 'object' || Array.isArray(input)) return false;
	return (input as Record<string, unknown>).dryRun === true;
}
