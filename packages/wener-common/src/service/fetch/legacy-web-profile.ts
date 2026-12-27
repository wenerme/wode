import { WebRequestError } from '@wener/client/api/tools/adapter';
import type { WebFieldDiagnostic } from '@wener/client/api/tools/schema';
import { type FetchRequest, parseFetchRequest } from './index';

/** Preserve original transport/extraction policy; do not silently accept new constraints. */
export function prepareLegacyFetch(input: unknown) {
	const request = parseFetchRequest(input);
	for (const field of ['format', 'retainImages', 'maxAgeSeconds'] as const) {
		if (request[field] === undefined) continue;
		if (field === 'maxAgeSeconds' && request.maxAgeSeconds === 0 && request.live !== false) continue;
		throw new WebRequestError({
			field,
			code: 'unsupported-constraint',
			reason: 'This fetch provider does not implement the requested constraint',
		});
	}
	return {
		request: request.maxAgeSeconds === 0 ? { ...request, live: true } : request,
		diagnostics: legacyFetchDiagnostics(request),
	};
}

function legacyFetchDiagnostics(request: FetchRequest): { diagnostics?: WebFieldDiagnostic[] } {
	const diagnostics = (['includeImages', 'includeLinks'] as const).flatMap((field) =>
		request[field] === undefined
			? []
			: [{ field, code: 'unsupported-preference' as const, reason: 'This fetch provider does not control this preference' }],
	);
	return diagnostics.length ? { diagnostics } : {};
}
