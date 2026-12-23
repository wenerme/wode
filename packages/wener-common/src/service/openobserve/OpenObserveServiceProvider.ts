import {
	OpenObserveClient,
	type OpenObserveClientOptions,
	type OpenObserveRequestOptions,
} from '@wener/client/openobserve';
import { z } from 'zod';
import type { ServiceProviderDefinition } from '../registry';
import type { ServiceProviderContext } from '../runtime/types';
import type { IOpenObserveService } from './IOpenObserveService';
import { OpenObserveOperations } from './operations';
import { OpenObserveServiceCapability } from './IOpenObserveService';
import type { OpenObserveServiceCallOptions } from './OpenObserveServiceContract';

export const OpenObserveServiceOptionsSchema = Object.assign(z.strictObject({
	organization: z.string().min(1).max(255).optional(),
	accessToken: z.string().min(1).optional(),
	username: z.string().min(1).optional(),
	password: z.string().optional(),
	timeoutMs: z.number().int().min(1).max(3_600_000).optional(),
	maxResponseBytes: z
		.number()
		.int()
		.min(1)
		.max(64 * 1024 * 1024)
		.optional(),
}), {
	jsonSchema: {
		type: 'object',
		properties: {
			organization: { type: 'string' }, accessToken: { type: 'string' },
			username: { type: 'string' }, password: { type: 'string' },
			timeoutMs: { type: 'integer', minimum: 1 }, maxResponseBytes: { type: 'integer', minimum: 1 },
		},
		additionalProperties: false,
	},
});
const configOptions = OpenObserveServiceOptionsSchema;
function options({ config }: ServiceProviderContext): OpenObserveClientOptions {
	if (!config.baseUrl) throw new Error('OpenObserve service requires baseUrl');
	const parsed = configOptions.safeParse(config.options ?? {});
	if (!parsed.success) throw new Error('Invalid OpenObserve service configuration');
	const value = parsed.data;
	return {
		baseUrl: config.baseUrl,
		organization: value.organization,
		accessToken: value.accessToken,
		username: value.username,
		password: value.password,
		timeoutMs: value.timeoutMs,
		maxResponseBytes: value.maxResponseBytes,
		headers: config.headers,
	};
}

function requestOptions(callOptions?: OpenObserveServiceCallOptions): OpenObserveRequestOptions {
	return { signal: callOptions?.signal, timeoutMs: callOptions?.context?.timeoutMs };
}

export const OpenObserveServiceProvider: ServiceProviderDefinition<IOpenObserveService> = {
	name: 'openobserve',
	aliases: ['oo'],
	provides: [OpenObserveServiceCapability],
	optionsSchema: OpenObserveServiceOptionsSchema,
	operations: OpenObserveOperations,
	create(context) {
		const client = new OpenObserveClient({ ...options(context), fetch: context.fetch });
		const writable = () => {
			if (context.config.readOnly !== false) throw new Error('Selected service is read-only');
		};
		const service: IOpenObserveService = {
			type: 'openobserve', readOnly: context.config.readOnly !== false,
			health: (_input, callOptions) => client.health(requestOptions(callOptions)),
			status: (input, callOptions) => client.status(input, requestOptions(callOptions)),
			listStreams: (input, callOptions) => client.listStreams(input, requestOptions(callOptions)),
			getStreamSchema: (input, callOptions) => client.getStreamSchema(input, requestOptions(callOptions)),
			search: (input, callOptions) => client.search(input, requestOptions(callOptions)),
			listTraces: (input, callOptions) => client.listTraces(input, requestOptions(callOptions)),
			getStreamSettings: (input, callOptions) => client.getStreamSettings(input, requestOptions(callOptions)),
			getValues: (input, callOptions) => client.getValues(input, requestOptions(callOptions)),
			searchAround: (input, callOptions) => client.searchAround(input, requestOptions(callOptions)),
			async updateStreamSettings(input, callOptions) { writable(); return client.updateStreamSettings(input, requestOptions(callOptions)); },
			async deleteStream(input, callOptions) { writable(); return client.deleteStream(input, requestOptions(callOptions)); },
			async ingestJson(input, callOptions) { writable(); return client.ingestJson(input, requestOptions(callOptions)); },
			async ingestMulti(input, callOptions) { writable(); return client.ingestMulti(input, requestOptions(callOptions)); },
			close: () => client.close(),
			[Symbol.asyncDispose]() {
				return this.close();
			},
		};
		return { openobserve: service };
	},
};
