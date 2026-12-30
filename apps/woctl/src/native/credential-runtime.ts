declare const __WOCTL_COMPILED__: boolean;
declare const __WOCTL_COMPILED_NO_DOTENV__: boolean;

export function isCompiledBun(): boolean {
	return typeof __WOCTL_COMPILED__ !== 'undefined' && __WOCTL_COMPILED__ === true;
}

export function hasTrustedNativeCredentialRuntime(): boolean {
	if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') return false;
	const bun = (globalThis as { Bun?: unknown }).Bun;
	if (!bun) return true;
	if (process.execArgv.some((arg) => /^--env-file(?:=|$)/u.test(arg))) return false;
	if (/(?:^|\s)--env-file(?:=|\s|$)/u.test(process.env.BUN_OPTIONS ?? '')) return false;
	// Compiled binaries can autoload dotenv even with --no-env-file in execArgv.
	// Require the build-time no-dotenv marker and never fall back to the JS runtime check.
	if (isCompiledBun())
		return typeof __WOCTL_COMPILED_NO_DOTENV__ !== 'undefined' && __WOCTL_COMPILED_NO_DOTENV__ === true;
	// Bun may have loaded project dotenv before the CLI can apply its own trust boundary.
	return process.execArgv.includes('--no-env-file');
}

export function assertTrustedNativeCredentialRuntime(signal?: AbortSignal): void {
	signal?.throwIfAborted();
	if (!hasTrustedNativeCredentialRuntime()) throw new Error('Local secrets require a trusted credential runtime');
}
