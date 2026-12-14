import type { ServiceCliInvoke } from '../../../cli/ServiceCliDefinition';
import { FeishuServiceError, FeishuServiceErrorCodes } from '../../errors';
import { FeishuServiceProvider } from '../../FeishuServiceProvider';
import type { IFeishuService } from '../../IFeishuService';
import { type FeishuCallOptions } from '../../flows/bind';

/** Placeholder credential names: a preview resolves no credential, so their values are never read. */
const PREVIEW_OPTIONS = { appIdEnv: 'FEISHU_PREVIEW_APP_ID', appSecretEnv: 'FEISHU_PREVIEW_APP_SECRET' };

const refusal = (what: string) =>
	new FeishuServiceError(FeishuServiceErrorCodes.InvalidConfig, `A Feishu preview must not ${what}`);
const refuse = (what: string) => () => {
	throw refusal(what);
};
const refusedFetch: typeof globalThis.fetch = async () => {
	throw refusal('send a request');
};

/**
 * The in-process preview behind every typed command's `--dry-run`: the provider's own contract validation,
 * handlers and preview client, on a read-only service with no runtime, credential, grant store or network. Any
 * attempt to read the environment, a grant or to fetch fails instead. The real input is validated exactly as
 * for the write, and only the masked request preview comes out.
 */
export function feishuLocalPreview(domain: 'feishu' | 'lark' = 'feishu'): IFeishuService {
	const config = { provider: 'feishu', readOnly: true, options: { ...PREVIEW_OPTIONS, domain } };
	const store = {
		load: refuse('read a user grant'),
		save: refuse('save a user grant'),
		remove: refuse('remove a user grant'),
		withRefreshLock: refuse('refresh a user grant'),
	};
	const { feishu } = FeishuServiceProvider.create({
		name: 'preview',
		config,
		context: { services: { preview: config } },
		fetch: refusedFetch,
		getEnv: refuse('read the environment'),
		hostPorts: { auth: { store } },
	});
	return feishu;
}

/** Run a preview against a fresh local preview service, closing it afterwards. */
export async function withFeishuLocalPreview<T>(
	run: (service: IFeishuService) => Promise<T>,
	domain?: 'feishu' | 'lark',
): Promise<T> {
	const service = feishuLocalPreview(domain);
	try {
		return await run(service);
	} finally {
		await service.close();
	}
}

/**
 * The prepared form of a local preview: `local` is the entry hosts use, taking no client; calling it directly
 * with a client (as tests and programmatic callers do) runs the same preview and ignores that client.
 */
export function feishuLocalPreviewInvoke(
	identity: string | undefined,
	run: (service: IFeishuService, options: FeishuCallOptions) => Promise<unknown>,
	domain: unknown,
): ServiceCliInvoke<IFeishuService> {
	// A requested `--as` identity rides with every call, so the provider resolves and checks it as for the write.
	const local = (options: { signal?: AbortSignal }) =>
		withFeishuLocalPreview(
			(service) => run(service, { ...options, ...(identity === undefined ? {} : { identity }) }),
			domain === 'lark' ? 'lark' : 'feishu',
		);
	return Object.assign((_client: IFeishuService, options: { signal?: AbortSignal }) => local(options), { local });
}
