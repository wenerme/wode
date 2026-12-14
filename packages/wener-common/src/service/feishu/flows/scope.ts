import {
	FEISHU_APP_SCOPE_MISSING,
	FEISHU_USER_SCOPE_MISSING,
	feishuScopes,
	parseFeishuFailureDetail,
} from '@wener/client/feishu/server';
import { loadFeishuApiCatalog } from '../api';
import { FeishuServiceError } from '../errors';
import { type FeishuOperationName, feishuOperationMeta } from '../FeishuServiceContract';

/**
 * What to do about a missing-scope failure: which grant lacks a scope (`app`: apply for it in the developer console
 * and release a new app version; `user`: sign in again with it), the scopes (any one of them would do) and where they
 * came from, and the console link when it is known. Only validated scope names and a locally built link; no upstream
 * text.
 */
export interface FeishuScopeRemedy {
	kind: 'app' | 'user';
	/** The platform code that said so. */
	code: number;
	scopes: readonly string[];
	/** The upstream `permission_violations`, or the catalog entries of the operations when the upstream gave none. */
	source?: 'upstream' | 'catalog';
	/** Where an app scope is applied for. */
	consoleUrl?: string;
	/** For a user scope: the scope to sign in again with (the first listed). */
	loginScope?: string;
}

/**
 * The remedy for a missing-scope failure, or `undefined` for any other failure: structured fields first, then the
 * message suffix (a transport that kept only the message), then the catalog entries of the operations that failed
 * (`tools`, or explicit catalog `ids`).
 */
export async function feishuScopeRemedy(
	error: unknown,
	catalog: { tools?: readonly FeishuOperationName[]; ids?: readonly string[] } = {},
): Promise<FeishuScopeRemedy | undefined> {
	if (!(error instanceof FeishuServiceError)) return undefined;
	const parsed = parseFeishuFailureDetail(error.message);
	const code = error.platformCode ?? parsed.code;
	if (code !== FEISHU_APP_SCOPE_MISSING && code !== FEISHU_USER_SCOPE_MISSING) return undefined;
	const kind = code === FEISHU_APP_SCOPE_MISSING ? 'app' : 'user';
	const remedy = (facts: Omit<FeishuScopeRemedy, 'kind' | 'code' | 'loginScope'>): FeishuScopeRemedy => ({
		kind,
		code,
		...facts,
		...(kind === 'user' && facts.scopes[0] ? { loginScope: facts.scopes[0] } : {}),
	});
	if (error.scopes?.length)
		return remedy({
			scopes: error.scopes,
			...(error.scopeSource ? { source: error.scopeSource } : {}),
			...(error.consoleUrl ? { consoleUrl: error.consoleUrl } : {}),
		});
	if (parsed.scopes?.length) return remedy({ scopes: parsed.scopes, source: 'upstream' });
	const ids = [
		...(catalog.ids ?? []),
		...(catalog.tools ?? []).flatMap((tool) => {
			const id = feishuOperationMeta(tool).catalog;
			return id ? [id] : [];
		}),
	];
	if (ids.length) {
		const loaded = await loadFeishuApiCatalog().catch(() => undefined);
		const scopes = feishuScopes(ids.flatMap((id) => loaded?.getFeishuApiSummary(id)?.scopes ?? []));
		if (scopes.length) return remedy({ scopes, source: 'catalog' });
	}
	return remedy({ scopes: [] });
}
