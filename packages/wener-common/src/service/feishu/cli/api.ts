import {
	type ServiceCliInputContext,
	type ServiceCliOperation,
	type ServiceCliOptions,
	serviceCliString,
	serviceCliStrings,
} from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuUndeclaredBodyFields, loadFeishuApiCatalog } from '../api';
import type { FeishuRisk } from '../contract/meta';
import * as apiSchema from '../schema/api';
import type { IFeishuService } from '../IFeishuService';
import { assertFeishuBusinessRoute } from '../request-boundary';
import { feishuCommand, feishuGateRisk, feishuHighRiskOption, feishuYesOption } from './command';
import { type FeishuCallOptions, feishuCallTool } from '../flows/bind';
import { feishuLocalPreviewInvoke } from './command/preview';
import { withFeishuScopeHint } from './command/scope';
import { feishuEnum, feishuParseInput, feishuReadJson } from './input';
import type { CliTable } from '../../../cli/render/CliTable';

type FeishuCommand = ServiceCliOperation<IFeishuService>;
const RISKS = ['read', 'write', 'high-risk-write'] as const;
const METHODS = ['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'];

function requestMethod(args: readonly string[]): string {
	const method = args[0]?.trim().toUpperCase();
	if (!method || !METHODS.includes(method)) throw new ServiceCliInputError(`Method must be ${METHODS.join(', ')}`);
	return method;
}
/**
 * Pure pre-dispatch check of a raw request input: credential and token routes are refused for both
 * brands, so even a runtime that does not classify paths never receives them.
 */
export function feishuRequestPreflight(input: unknown): void {
	const path = input !== null && typeof input === 'object' && 'path' in input ? input.path : undefined;
	if (typeof path !== 'string') throw new ServiceCliInputError('Invalid Feishu OpenAPI path');
	assertFeishuBusinessRoute(path);
}

/** Parse repeatable `k=v` options; a repeated key becomes an array (query) or is rejected (path). */
function keyValues(
	options: ServiceCliOptions,
	name: string,
	allowRepeat: boolean,
): Record<string, string | string[]> | undefined {
	const values = serviceCliStrings(options, name);
	if (!values?.length) return undefined;
	const result: Record<string, string | string[]> = {};
	for (const entry of values) {
		const index = entry.indexOf('=');
		const key = index > 0 ? entry.slice(0, index).trim() : '';
		if (!key) throw new ServiceCliInputError(`--${name} must be key=value`);
		const value = entry.slice(index + 1);
		const existing = result[key];
		if (existing === undefined) result[key] = value;
		else if (!allowRepeat) throw new ServiceCliInputError(`--${name} ${key} is given more than once`);
		else result[key] = Array.isArray(existing) ? [...existing, value] : [existing, value];
	}
	return result;
}

const readData = (context: ServiceCliInputContext) => {
	const value = serviceCliString(context.options, 'data');
	return value === undefined ? undefined : feishuReadJson(context, value, 'data');
};

function apiListTable(value: unknown): CliTable {
	const items = (value as { items?: Array<Record<string, unknown>> })?.items ?? [];
	return {
		kind: 'list',
		headers: ['id', 'risk', 'method', 'path', 'available', 'summary'],
		rows: items.map((item) => [item.id, item.risk, item.httpMethod, item.path, item.available, item.summary]),
		emptyMessage: 'No matching Feishu API',
	};
}

/**
 * `woctl feishu api ...`: generic catalog layer plus the raw passthrough.
 * - `api list|describe` are catalog lookups (no credentials or HTTP).
 * - `api call <id>` routes read APIs to `callReadApi` and others to `callWriteApi`.
 * - `api request <METHOD> <PATH>` is the unchecked raw passthrough.
 */
export const feishuApiCommands: FeishuCommand[] = [
	feishuCommand('listApi', {
		group: 'api',
		name: 'list',
		aliases: ['ls'],
		description: 'List generic Feishu OpenAPI catalog entries callable with a tenant token',
		examples: [
			{ command: 'woctl feishu api list --api-service im --risk read' },
			{ command: 'woctl feishu api list --search pin --all' },
		],
		options: [
			{
				name: 'api-service',
				description: 'Catalog service, such as im, calendar or drive (--service selects the configured woctl service)',
			},
			{ name: 'risk', description: 'read, write or high-risk-write' },
			{ name: 'search', description: 'Case-insensitive text filter over id, path and summary' },
			{ name: 'all', description: 'Include APIs this service cannot call (user token or multipart)', type: 'boolean' },
		],
		table: apiListTable,
		input({ options }) {
			const risk = feishuEnum(options, 'risk', RISKS);
			return {
				service: serviceCliString(options, 'api-service'),
				risk,
				query: serviceCliString(options, 'search'),
				includeUnavailable: options.all === true || undefined,
			};
		},
	}),
	feishuCommand('describeApi', {
		group: 'api',
		name: 'describe',
		argument: 'id',
		description: 'Describe a catalog API with JSON Schemas of its path parameters, query, body and response',
		examples: [{ command: 'woctl feishu api describe im.chats.get --json' }],
		input: ({ args }) => ({ id: args[0]?.trim() }),
	}),
	{
		group: 'api',
		name: 'call',
		argument: 'id',
		supportsDryRun: true,
		// The catalog loads lazily in this process; a preview validates against it here and never leaves.
		localOptions: ['dry-run'],
		description: 'Call a catalog API by id; writes require --yes, high-risk writes also --confirm-high-risk',
		examples: [
			{ command: 'woctl feishu api call im.chats.get --path chat_id=oc_xxx' },
			{ command: 'woctl feishu api call im.pins.create --data \'{"message_id":"om_xxx"}\' --yes' },
			{ command: 'woctl feishu api call im.chats.update --path chat_id=oc_xxx --data @chat.json --dry-run' },
		],
		options: [
			{ name: 'path', description: 'Path parameter key=value', repeatable: true },
			{ name: 'query', description: 'Query parameter key=value; repeat a key for a list', repeatable: true },
			{ name: 'data', description: 'JSON body, @file or - for stdin' },
			{
				name: 'dry-run',
				description:
					'Validate against the catalog and print the request in this process, without the runtime, credentials or HTTP',
				type: 'boolean',
			},
			feishuYesOption,
			feishuHighRiskOption,
		],
		async prepare(context) {
			const { args, options } = context;
			const id = feishuParseInput(apiSchema.FeishuDescribeApiInputSchema, { id: args[0]?.trim() }).id;
			const dryRun = options['dry-run'] === true;
			// The local catalog index classifies the API without credentials or HTTP.
			const summary = (await loadFeishuApiCatalog()).getFeishuApiSummary(id);
			if (!summary) throw new ServiceCliInputError(`Unknown Feishu API: ${id}`);
			const write = summary.risk !== 'read';
			// Writable service, confirmation and identity all precede reading --data; dry runs have no effect,
			// so they skip the write admission but keep the identity check.
			feishuGateRisk(
				context,
				{ risk: dryRun ? 'read' : (summary.risk as FeishuRisk), identities: summary.accessTokens },
				`API ${id}`,
			);
			const path = keyValues(options, 'path', false);
			const query = keyValues(options, 'query', true);
			const body = await readData(context);
			const base = { id, path, query, ...(body === undefined ? {} : { body }), ...(dryRun ? { dryRun: true } : {}) };
			// A preview runs the same call against the local preview service, never the runtime's client.
			const prepared = (call: (service: IFeishuService, options: FeishuCallOptions) => Promise<unknown>) =>
				dryRun
					? feishuLocalPreviewInvoke(context.identity, call, context.serviceConfig?.domain)
					: withFeishuScopeHint(call, context, { ids: [id] });
			// The catalog body schemas are loose: fields they do not declare are sent as given. A preview counts them
			// in its output; a real call warns on stderr before dispatch. Neither names them, and neither refuses.
			const undeclared =
				!dryRun && body !== undefined
					? feishuUndeclaredBodyFields(await (await loadFeishuApiCatalog()).loadFeishuApi(id), body)
					: 0;
			const warn = () => {
				if (undeclared)
					context.progress?.(
						`Feishu API ${id}: ${undeclared} body field(s) are not in the catalog schema and are sent as given`,
					);
			};
			if (!write) {
				const input = feishuParseInput(apiSchema.FeishuCallReadApiInputSchema, base);
				return prepared((service, options) => {
					warn();
					return feishuCallTool(service, 'callReadApi', input, options);
				});
			}
			const input = feishuParseInput(apiSchema.FeishuCallWriteApiInputSchema, {
				...base,
				...(options['confirm-high-risk'] === true ? { confirmHighRisk: true } : {}),
			});
			return prepared((service, options) => {
				warn();
				return feishuCallTool(service, 'callWriteApi', input, options);
			});
		},
	},
	feishuCommand('request', {
		group: 'api',
		name: 'request',
		arguments: '<method> <path>',
		description: 'Raw Feishu OpenAPI request without catalog validation',
		examples: [
			{ command: 'woctl feishu api request GET im/v1/chats --query page_size=20 --yes' },
			{ command: 'woctl feishu api request POST im/v1/pins --data @pin.json --yes --confirm-high-risk' },
		],
		// Reads through the raw passthrough are still writes to the gate, but need no high-risk confirmation.
		adjustRisk: {
			risk: ({ args }) => (['GET', 'HEAD'].includes(requestMethod(args)) ? 'write' : 'high-risk-write'),
			confirmText:
				'a write tool that needs a writable service; GET and HEAD require --yes, other methods also --confirm-high-risk',
		},
		options: [
			{ name: 'query', description: 'Query parameter key=value', repeatable: true },
			{ name: 'data', description: 'JSON body, @file or - for stdin' },
		],
		async input(context) {
			const { args, options } = context;
			const method = requestMethod(args);
			const path = args[1]?.trim();
			if (!path) throw new ServiceCliInputError('Feishu API path is required');
			// The same preflight as `service call <feishu> request`, so no runtime receives a credential route.
			feishuRequestPreflight({ path });
			const query = keyValues(options, 'query', false) as Record<string, string> | undefined;
			const body = await readData(context);
			return { path, method, ...(query ? { params: query } : {}), ...(body === undefined ? {} : { body }) };
		},
	}),
];
