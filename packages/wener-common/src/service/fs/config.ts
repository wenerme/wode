import { z } from 'zod';
import { type CliServiceConfig, isWholeConfigEnvReference, normalizeLegacyServiceEnvOptions, previewConfigUrl } from '../config';
import type { ServiceProviderAliasSelection, SelectServiceProviderAlias } from '../runtime/types';
import { type FsUrlKind, parseFsUrl } from './parseFsUrl';

function urlKind(value: unknown): FsUrlKind | undefined {
	if (typeof value !== 'string') return;
	try {
		const preview = previewConfigUrl(value);
		return preview === undefined ? undefined : parseFsUrl(preview).kind;
	} catch { return undefined; }
}

const credentials = {
	username: z.string().min(1).optional(),
	password: z.string().min(1).meta({ 'x-sensitive': true }).optional(),
	token: z.string().min(1).meta({ 'x-sensitive': true }).optional(),
};

const url = z.string().min(1);
const webDavShape = z.strictObject({
	...credentials,
	url: url.refine((value) => isWholeConfigEnvReference(value) || urlKind(value) === 'webdav', 'Expected a WebDAV or HTTP(S) URL')
		.describe('WebDAV or HTTP(S) URL.'),
});
const fsShape = webDavShape.extend({
	url: url.refine((value) => isWholeConfigEnvReference(value) || urlKind(value) !== undefined, 'Unsupported or invalid filesystem URL')
		.describe('Local path or file, S3 or WebDAV URL.'),
	region: z.string().min(1).optional(),
});

function validateCredentials(value: z.infer<typeof webDavShape>, context: z.RefinementCtx) {
	if (value.token && (value.username || value.password))
		context.addIssue({ code: 'custom', message: 'Use either token or username/password' });
	if (Boolean(value.username) !== Boolean(value.password))
		context.addIssue({ code: 'custom', message: 'username and password must be set together' });
}

/** Canonical URL-based filesystem options, also used by the ordinary `file` alias. */
export const FsServiceOptionsSchema = fsShape.superRefine(validateCredentials);
const webDavOptions = webDavShape.superRefine(validateCredentials);

export type FsServiceOptions = z.infer<typeof FsServiceOptionsSchema>;

function isWebDavAlias(identifier: string): boolean {
	return identifier === 'webdav' || identifier === 'dav';
}

function configuredFsOptionsSchema(provider: string) {
	return isWebDavAlias(provider) ? webDavOptions : FsServiceOptionsSchema;
}

const webDavSelection: ServiceProviderAliasSelection = {
	key: 'webdav',
	optionsSchema: webDavOptions,
	matches(config) {
		// Validate the original configuration type, not the spelling of the filter.
		let candidate: unknown;
		try { candidate = normalizeLegacyServiceEnvOptions('fs', config.options); } catch { return false; }
		const options = configuredFsOptionsSchema(config.provider).safeParse(candidate);
		if (!options.success) return false;
		const { url } = options.data;
		// An explicitly typed alias pins the backend even when the target is resolved later. Unknown canonical URLs do not match.
		return isWholeConfigEnvReference(url) ? isWebDavAlias(config.provider) : urlKind(url) === 'webdav';
	},
};

export const selectFsProviderAlias: SelectServiceProviderAlias = (alias) => isWebDavAlias(alias) ? webDavSelection : undefined;

/** Called after lazy env resolution; a remaining reference is not a usable filesystem target. */
export function parseConfiguredFsOptions(config: Pick<CliServiceConfig, 'provider' | 'options'>): FsServiceOptions {
	const result = configuredFsOptionsSchema(config.provider).safeParse(config.options);
	if (!result.success || isWholeConfigEnvReference(result.data.url)) throw new Error('Invalid filesystem service configuration');
	return result.data;
}
