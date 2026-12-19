import { SQLITE_PROCESS_SOURCE } from './sqlite-process-source';

// Only the opt-in executable build defines this. A compiled Bun executable
// cannot run an arbitrary -e script as its own runtime. Use Bun from PATH so
// the worker and parent keep the same advanced IPC serialization format.
declare const __WOCTL_COMPILED__: boolean;

export function getSqliteWorkerCommand(): { executable: string; args: string[] } {
	const compiled = typeof __WOCTL_COMPILED__ !== 'undefined' && __WOCTL_COMPILED__;
	const flags =
		compiled || process.versions.bun
			? [...(process.platform === 'win32' ? [] : ['--config=/dev/null']), '--no-env-file', '--no-install']
			: [];
	return { executable: compiled ? 'bun' : process.execPath, args: [...flags, '-e', SQLITE_PROCESS_SOURCE] };
}
