import { isAgent } from 'std-env';
import type { CliOutputDefaults } from './CliCommand';

/** Opt-in adapter for process-based hosts; the CLI/formatter themselves never detect agents. */
export function getAgentCliOutputDefaults(): CliOutputDefaults | undefined {
	return isAgent ? { format: 'json', compact: true } : undefined;
}
