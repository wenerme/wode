import type { ServiceCliInputContext } from '../../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../../cli/ServiceCliInputError';
import { FEISHU_PAGE_LIMIT_DEFAULT, FEISHU_PAGE_LIMIT_MAX } from '../../flows/pages';
import { feishuInteger } from '../input';

export const feishuPageAllOptions = [
	{
		name: 'page-all',
		description: 'Follow pages from --page-token (or the first) until the end or --page-limit; merges items',
		type: 'boolean',
	},
	{
		name: 'page-limit',
		description: `Maximum pages for --page-all, 1..${FEISHU_PAGE_LIMIT_MAX} (default ${FEISHU_PAGE_LIMIT_DEFAULT})`,
	},
] as const;

/** `--page-all` / `--page-limit`: the page budget, or `undefined` for a single page. */
export function feishuPageBudget(context: ServiceCliInputContext): number | undefined {
	const all = context.options['page-all'] === true;
	const limit = feishuInteger(context.options, 'page-limit', 1, FEISHU_PAGE_LIMIT_MAX);
	if (limit !== undefined && !all) throw new ServiceCliInputError('--page-limit requires --page-all');
	return all ? (limit ?? FEISHU_PAGE_LIMIT_DEFAULT) : undefined;
}
