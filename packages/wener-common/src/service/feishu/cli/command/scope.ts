import { FEISHU_APP_SCOPE_MISSING } from '@wener/client/feishu/server';
import type { ServiceCliInputContext, ServiceCliInvoke } from '../../../cli/ServiceCliDefinition';
import { FeishuServiceError } from '../../errors';
import type { FeishuOperationName } from '../../FeishuServiceContract';
import { type FeishuScopeRemedy, feishuScopeRemedy } from '../../flows/scope';
import { FeishuCliCommand, type IFeishuService } from '../../IFeishuService';
import { feishuSelectionFlags } from './follow';

/**
 * The fixed remedy for a missing scope. An app scope is applied for in the developer console (with the locally built
 * link when known) and needs a new app version; a user scope needs a new sign-in. Only validated scope names, the
 * console link and the user's own selection flags appear; no upstream text.
 */
export function feishuScopeHint(
	facts: Pick<FeishuScopeRemedy, 'code' | 'scopes' | 'source' | 'consoleUrl'>,
	context: Pick<ServiceCliInputContext, 'options'>,
): string {
	const listed = facts.scopes.length
		? ` (any one of: ${facts.scopes.join(', ')}${facts.source === 'catalog' ? '; from the API catalog' : ''})`
		: '';
	if (facts.code === FEISHU_APP_SCOPE_MISSING) {
		const where = facts.consoleUrl ? `at ${facts.consoleUrl}` : "in the app's developer console";
		return `the app has not been granted a required API scope${listed}; apply for it ${where} and release a new app version`;
	}
	const scope = facts.scopes[0] ?? '<scope>';
	const selection = feishuSelectionFlags({ options: context.options });
	return `the signed-in user has not granted a required scope${listed}; sign in again with it: ${FeishuCliCommand} auth login --scope ${scope}${selection}`;
}

/**
 * Append the scope remedy to a missing-scope failure of a prepared invocation, keeping the code and facts. The
 * catalog entries of `tools` (or explicit catalog ids) back the scopes when the failure carries none.
 */
export function withFeishuScopeHint(
	invoke: ServiceCliInvoke<IFeishuService>,
	context: Pick<ServiceCliInputContext, 'options'>,
	catalog: { tools?: readonly FeishuOperationName[]; ids?: readonly string[] },
): ServiceCliInvoke<IFeishuService> {
	const hinted = async (client: IFeishuService, options: { signal?: AbortSignal }) => {
		try {
			return await invoke(client, options);
		} catch (error) {
			if (!(error instanceof FeishuServiceError)) throw error;
			const facts = await feishuScopeRemedy(error, catalog);
			if (!facts) throw error;
			throw new FeishuServiceError(error.code, `${error.message}; ${feishuScopeHint(facts, context)}`, {
				...error.detail,
				...(facts.scopes.length ? { scopes: facts.scopes } : {}),
				...(facts.source ? { scopeSource: facts.source } : {}),
			});
		}
	};
	return Object.assign(hinted, invoke.local ? { local: invoke.local } : {});
}
