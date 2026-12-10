import { type CliOptions, CliUsageError } from '@wener/common/cli';
import { parseServiceCliIdentity } from '@wener/common/service/cli';
import type { FeishuIdentity } from '@wener/common/service/feishu';
import { FeishuCliIdentity } from '@wener/common/service/feishu/cli';

/**
 * The one `--as` reading for every local Feishu command, from the same declaration the service
 * commands use: aliases map to canonical identities and `auto` means "not specified".
 */
export function parseFeishuHostIdentity(options: CliOptions): FeishuIdentity | undefined {
	const identity = parseServiceCliIdentity(FeishuCliIdentity, options);
	if (identity === undefined) return undefined;
	if (identity !== 'tenant' && identity !== 'user')
		throw new CliUsageError('--as must be auto, user, me, bot, or tenant');
	return identity;
}
