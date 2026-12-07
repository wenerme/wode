import { type FeishuDomain, getFeishuEndpoints } from '@wener/client/feishu/server';
import { FeishuServiceError, FeishuServiceErrorCodes } from './errors';

const authNamespace = /^(?:auth|authen|oauth2?|credentials?)$/iu;
const credentialRoute = new RegExp(
	`^(?:${[
		'(?:(?:tenant|user|app)[_-])?access[_-]tokens?',
		'refresh[_-]tokens?',
		'app[_-]tickets?',
		'(?:app|client)[_-]secrets?',
		'api[_-]keys?',
		'credentials?',
		'(?:rotate|reset)[_-]secrets?',
	].join('|')})$`,
	'iu',
);

/** Classify the route, not response field names. Never disclose the rejected URL. */
export function assertFeishuBusinessPath(path: string, domain?: FeishuDomain): void {
	const base = new URL(getFeishuEndpoints(domain).apiBaseUrl);
	let url: URL;
	try {
		url = new URL(path, base);
	} catch {
		throw invalidPath();
	}
	if (url.origin !== base.origin || url.username || url.password || !url.pathname.startsWith(base.pathname)) {
		throw invalidPath();
	}
	// Also classify encoded ASCII route characters conservatively, without rewriting the actual request.
	let route = url.pathname;
	for (let rounds = 0; /%[0-7][\da-f]/iu.test(route); rounds++) {
		if (rounds === 4) throw invalidPath();
		route = route.replace(/%([0-7][\da-f])/giu, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
	}
	const baseSegments = base.pathname.split('/').filter(Boolean);
	const segments: string[] = [];
	for (const part of route.replaceAll('\\', '/').split('/')) {
		const segment = part.split(';')[0];
		if (segment === '..') {
			if (segments.length <= baseSegments.length) throw invalidPath();
			segments.pop();
		} else if (segment && segment !== '.') segments.push(segment);
	}
	if (segments.length < baseSegments.length || baseSegments.some((segment, index) => segments[index] !== segment))
		throw invalidPath();
	if (
		segments.some(
			(segment, index) =>
				credentialRoute.test(segment) ||
				(segments[index - 1]?.toLowerCase() === 'open-apis' && authNamespace.test(segment)),
		)
	) {
		throw new FeishuServiceError(
			FeishuServiceErrorCodes.InvalidInput,
			'Feishu credential endpoints are not available through this operation',
		);
	}
}

/**
 * Classify a path before the service domain is known (CLI preparation): relative paths and absolute
 * URLs of either brand are accepted; credential routes are rejected for both.
 */
export function assertFeishuBusinessRoute(path: string): void {
	try {
		assertFeishuBusinessPath(path, 'feishu');
	} catch (error) {
		if (!(error instanceof FeishuServiceError) || error.message !== invalidPath().message) throw error;
		assertFeishuBusinessPath(path, 'lark');
	}
}

function invalidPath(): FeishuServiceError {
	return new FeishuServiceError(FeishuServiceErrorCodes.InvalidInput, 'Invalid Feishu OpenAPI path');
}
