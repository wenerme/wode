import { WebRequestError } from '@wener/client/api/tools/adapter';
import type { WebFieldDiagnostic } from '@wener/client/api/tools/schema';
import { type FetchRequest, parseFetchRequest } from './index';

/** Preserve original transport/extraction policy; do not silently accept new constraints. */
export function prepareLegacyFetch(input: unknown, supportsContentOptions = false) {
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
		diagnostics: legacyFetchDiagnostics(request, supportsContentOptions),
	};
}

function legacyFetchDiagnostics(
	request: FetchRequest,
	supportsContentOptions: boolean,
): { diagnostics?: WebFieldDiagnostic[] } {
	const fields = [];
	if (!supportsContentOptions) {
		if (request.text === false) fields.push('text');
		if (request.summary === true) fields.push('summary');
		if (request.highlights === true) fields.push('highlights');
	}
	if (request.includeImages !== undefined) fields.push('includeImages');
	if (request.includeLinks !== undefined) fields.push('includeLinks');
	const diagnostics: WebFieldDiagnostic[] = fields.map((field) => ({
		field,
		code: 'unsupported-preference',
		reason: 'This fetch provider does not control this preference',
	}));
	return diagnostics.length ? { diagnostics } : {};
}
