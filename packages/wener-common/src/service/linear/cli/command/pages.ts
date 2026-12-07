import type { ServiceCliInputContext } from '../../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../../cli/ServiceCliInputError';
import { LINEAR_PAGE_LIMIT_DEFAULT, LINEAR_PAGE_LIMIT_MAX } from '../../flows/pages';
import { linearInteger } from '../input';

export const linearPageAllOptions = [
	{
		name: 'page-all',
		description: 'Follow Relay cursors from --after (or the start) until the end or --page-limit; merges nodes',
		type: 'boolean',
	},
	{
		name: 'page-limit',
		description: `Maximum pages for --page-all, 1..${LINEAR_PAGE_LIMIT_MAX} (default ${LINEAR_PAGE_LIMIT_DEFAULT})`,
	},
] as const;

/** `--page-all` / `--page-limit`: returns the page budget, or `undefined` for a single page. */
export function linearPageBudget(context: Pick<ServiceCliInputContext, 'options'>): number | undefined {
	const all = context.options['page-all'] === true;
	const limit = linearInteger(context.options, 'page-limit', 1, LINEAR_PAGE_LIMIT_MAX);
	if (limit !== undefined && !all) throw new ServiceCliInputError('--page-limit requires --page-all');
	return all ? (limit ?? LINEAR_PAGE_LIMIT_DEFAULT) : undefined;
}

/** Cursor characters safe to echo on stderr without terminal escape injection. */
const SHOWN_CURSOR = /^[A-Za-z0-9_\-+/=.:]{1,512}$/u;

function asRecord(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/**
 * Hint line printed on stderr (with exit code 3) when a non-JSON/YAML list output drops its cursor
 * while `pageInfo.hasNextPage` (or `hasMore`) reports remaining results.
 */
export function linearMoreResults(label: string, value: unknown): string | undefined {
	const result = asRecord(value);
	const pageInfo = asRecord(result.pageInfo);
	const hasMore = pageInfo.hasNextPage === true || result.hasMore === true;
	if (!hasMore) return undefined;
	const raw =
		typeof pageInfo.endCursor === 'string'
			? pageInfo.endCursor
			: typeof result.endCursor === 'string'
				? result.endCursor
				: '';
	const token = SHOWN_CURSOR.test(raw) ? raw : undefined;
	const cursor = token ? `--after ${token}` : raw ? '--after <endCursor from --json>' : undefined;
	if (typeof result.pages === 'number') {
		return (
			`Linear ${label} stopped at --page-limit after ${result.pages} page(s) and more results remain; read on with ` +
			`${cursor ? `${cursor} --page-all, or ` : ''}a higher --page-limit`
		);
	}
	return (
		`Linear ${label} printed one page and more results remain; read on with ` +
		`${cursor ? `${cursor}, or ` : ''}--page-all`
	);
}
