export type FeishuDomain = 'feishu' | 'lark';

const domains = Object.freeze({
	feishu: Object.freeze({
		apiBaseUrl: 'https://open.feishu.cn/open-apis/',
		accountsOrigin: 'https://accounts.feishu.cn',
		openOrigin: 'https://open.feishu.cn',
	}),
	lark: Object.freeze({
		apiBaseUrl: 'https://open.larksuite.com/open-apis/',
		accountsOrigin: 'https://accounts.larksuite.com',
		openOrigin: 'https://open.larksuite.com',
	}),
});

export function getFeishuEndpoints(domain: FeishuDomain = 'feishu') {
	if (domain !== 'feishu' && domain !== 'lark') throw new Error('Invalid Feishu domain');
	return domains[domain];
}

/**
 * The developer-console page that applies for scopes, as lark-cli `ConsoleURL` builds it:
 * `<open origin>/page/scope-apply?clientID=<app id>&scopes=<comma-separated>`. Only a well-formed app ID and
 * validated scope names go in; otherwise there is no link.
 */
export function feishuScopeApplyUrl(
	domain: FeishuDomain,
	appId: string,
	scopes: readonly string[],
): string | undefined {
	if (!/^[A-Za-z0-9_-]{1,64}$/u.test(appId) || !scopes.length) return undefined;
	const url = new URL('/page/scope-apply', getFeishuEndpoints(domain).openOrigin);
	url.searchParams.set('clientID', appId);
	url.searchParams.set('scopes', scopes.join(','));
	return url.toString();
}
