import type { CliTable } from '../../../cli/render/CliTable';
import {
	type ServiceCliOperation,
	type ServiceCliOptions,
	serviceCliString,
	serviceCliStrings,
} from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import type { LinearServiceClient } from '../client';
import { classifyGraphqlDocument, executeGraphqlWithPagination } from '../flows/graphql';
import { LINEAR_PAGE_LIMIT_DEFAULT, LINEAR_PAGE_LIMIT_MAX } from '../flows/pages';
import { LinearGraphqlMethodInputs } from '../schema/graphql';
import {
	linearCommand,
	linearDryRunOption,
	linearGateRisk,
	linearHighRiskOption,
	linearLocalPreviewInvoke,
	linearYesOption,
} from './command';
import { linearInteger, linearParseInput, linearReadText } from './input';
import { linearCliJsonObject } from './spec-runtime';

const MAX_GRAPHQL_BYTES = 100_000;
const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/u;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SHOWN_CURSOR = /^[A-Za-z0-9_\-+/=.:]{1,512}$/u;

/** Pure pre-dispatch check for `service call <linear> executeReadGraphql`. */
export function linearReadGraphqlPreflight(input: unknown): void {
	const query = input !== null && typeof input === 'object' && 'query' in input ? input.query : undefined;
	const operationName =
		input !== null && typeof input === 'object' && 'operationName' in input && typeof input.operationName === 'string'
			? input.operationName
			: undefined;
	if (typeof query !== 'string') throw new ServiceCliInputError('Invalid GraphQL query');
	const classification = classifyGraphqlDocument(query, operationName);
	if (classification.kind !== 'query') {
		throw new ServiceCliInputError(
			classification.kind === 'mutation'
				? 'GraphQL mutations are not allowed on executeReadGraphql; use executeWriteGraphql'
				: (classification.reason ?? 'GraphQL document is not a valid read-only query'),
		);
	}
}

/** Pure pre-dispatch check for `service call <linear> executeWriteGraphql`. */
export function linearWriteGraphqlPreflight(input: unknown): void {
	const query = input !== null && typeof input === 'object' && 'query' in input ? input.query : undefined;
	const operationName =
		input !== null && typeof input === 'object' && 'operationName' in input && typeof input.operationName === 'string'
			? input.operationName
			: undefined;
	if (typeof query !== 'string') throw new ServiceCliInputError('Invalid GraphQL query');
	const classification = classifyGraphqlDocument(query, operationName);
	if (classification.kind === 'forbidden') {
		throw new ServiceCliInputError(classification.reason ?? 'GraphQL document is invalid or forbidden');
	}
	if (classification.kind !== 'mutation') {
		throw new ServiceCliInputError(
			'executeWriteGraphql requires a GraphQL mutation document; use executeReadGraphql for queries',
		);
	}
}

function parseVariableFlags(options: ServiceCliOptions): Record<string, unknown> {
	const typed = serviceCliStrings(options, 'variable') ?? [];
	const rawFields = serviceCliStrings(options, 'raw-field') ?? [];
	const result: Record<string, unknown> = {};

	const assign = (entry: string, optionLabel: string, parseJson: boolean) => {
		const sep = entry.indexOf('=');
		if (sep <= 0) throw new ServiceCliInputError(`--${optionLabel} requires key=value`);
		const key = entry.slice(0, sep).trim();
		const raw = entry.slice(sep + 1);
		if (!VARIABLE_NAME.test(key) || FORBIDDEN_KEYS.has(key)) {
			throw new ServiceCliInputError(`--${optionLabel} requires a valid GraphQL variable name`);
		}
		if (Object.hasOwn(result, key)) {
			throw new ServiceCliInputError(`Duplicate GraphQL variable: ${key}`);
		}
		if (!parseJson) {
			result[key] = raw;
			return;
		}
		try {
			result[key] = JSON.parse(raw);
		} catch {
			result[key] = raw;
		}
	};

	for (const entry of typed) assign(entry, 'variable', true);
	for (const entry of rawFields) assign(entry, 'raw-field', false);
	return result;
}

function asRecord(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function linearApiMoreResults(value: unknown): string | undefined {
	const result = asRecord(value);
	if (result.hasMore !== true) return undefined;
	const pageInfo = asRecord(result.pageInfo);
	const raw =
		typeof pageInfo.endCursor === 'string'
			? pageInfo.endCursor
			: typeof result.endCursor === 'string'
				? result.endCursor
				: '';
	const token = SHOWN_CURSOR.test(raw) ? raw : undefined;
	const cursor = token ? `--variable after=${token}` : raw ? '--variable after=<endCursor from --json>' : undefined;
	const pages = typeof result.pages === 'number' ? result.pages : 1;
	return (
		`Linear api stopped at --page-limit after ${pages} page(s) and more results remain; read on with ` +
		`${cursor ? `${cursor} --paginate, or ` : ''}a higher --page-limit`
	);
}

function formatGraphqlTypeRef(typeRef: unknown): string {
	if (!typeRef || typeof typeRef !== 'object') return '';
	const ref = typeRef as { kind?: unknown; name?: unknown; ofType?: unknown };
	if (ref.kind === 'NON_NULL') return `${formatGraphqlTypeRef(ref.ofType)}!`;
	if (ref.kind === 'LIST') return `[${formatGraphqlTypeRef(ref.ofType)}]`;
	return typeof ref.name === 'string' ? ref.name : '';
}

function formatArgsSummary(args: unknown): string {
	if (!Array.isArray(args) || args.length === 0) return '';
	return args
		.filter((item): item is Record<string, unknown> => item !== null && typeof item === 'object')
		.map((arg) => `${String(arg.name ?? '')}: ${formatGraphqlTypeRef(arg.type)}`)
		.join(', ');
}

function schemaTable(value: unknown): CliTable {
	const result = asRecord(value);
	if (result.type && typeof result.type === 'object') {
		const typeObj = asRecord(result.type);
		const name = String(typeObj.name ?? '');
		const kind = String(typeObj.kind ?? '');
		const fields = Array.isArray(typeObj.fields) ? typeObj.fields : undefined;
		if (fields && fields.length > 0) {
			return {
				headers: ['field', 'type', 'args', 'description'],
				rows: fields.map((item) => {
					const field = asRecord(item);
					return [field.name, formatGraphqlTypeRef(field.type), formatArgsSummary(field.args), field.description ?? ''];
				}),
				emptyMessage: 'No fields.',
				footer: `${kind} ${name} (${fields.length} field(s))`,
			};
		}
		const inputFields = Array.isArray(typeObj.inputFields) ? typeObj.inputFields : undefined;
		if (inputFields && inputFields.length > 0) {
			return {
				headers: ['field', 'type', 'default', 'description'],
				rows: inputFields.map((item) => {
					const field = asRecord(item);
					return [field.name, formatGraphqlTypeRef(field.type), field.defaultValue ?? '', field.description ?? ''];
				}),
				emptyMessage: 'No input fields.',
				footer: `${kind} ${name} (${inputFields.length} input field(s))`,
			};
		}
		const enumValues = Array.isArray(typeObj.enumValues) ? typeObj.enumValues : undefined;
		if (enumValues && enumValues.length > 0) {
			return {
				headers: ['value', 'deprecated', 'description'],
				rows: enumValues.map((item) => {
					const entry = asRecord(item);
					return [entry.name, entry.isDeprecated === true, entry.description ?? ''];
				}),
				emptyMessage: 'No enum values.',
				footer: `${kind} ${name} (${enumValues.length} value(s))`,
			};
		}
		const possibleTypes = Array.isArray(typeObj.possibleTypes) ? typeObj.possibleTypes : undefined;
		if (possibleTypes && possibleTypes.length > 0) {
			return {
				headers: ['member', 'kind'],
				rows: possibleTypes.map((item) => {
					const entry = asRecord(item);
					return [entry.name, entry.kind];
				}),
				emptyMessage: 'No union members.',
				footer: `${kind} ${name} (${possibleTypes.length} member(s))`,
			};
		}
		return {
			headers: ['name', 'kind', 'description'],
			rows: [[name, kind, typeObj.description ?? '']],
			emptyMessage: 'No type found.',
		};
	}

	const schema = asRecord(result.schema);
	const types = (Array.isArray(schema.types) ? schema.types : [])
		.map((item) => asRecord(item))
		.filter((item) => typeof item.name === 'string' && !item.name.startsWith('__'));
	const queryName = asRecord(schema.queryType).name;
	const mutationName = asRecord(schema.mutationType).name;
	return {
		headers: ['name', 'kind', 'fields', 'description'],
		rows: types.map((entry) => {
			const count = Array.isArray(entry.fields)
				? entry.fields.length
				: Array.isArray(entry.inputFields)
					? entry.inputFields.length
					: Array.isArray(entry.enumValues)
						? entry.enumValues.length
						: 0;
			return [entry.name, entry.kind, count, entry.description ?? ''];
		}),
		emptyMessage: 'No GraphQL types.',
		footer: `${types.length} type(s) (query=${String(queryName ?? '-')}, mutation=${String(mutationName ?? '-')})`,
	};
}

export const linearApiCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	{
		name: 'api',
		aliases: ['graphql'],
		arguments: '[query]',
		supportsDryRun: true,
		localOptions: ['dry-run'],
		description:
			'Execute a raw Linear GraphQL query or mutation; mutations require a writable service, --yes and --confirm-high-risk',
		examples: [
			{ command: "woctl linear api '{ viewer { id name } }'", description: 'Run a read-only GraphQL query.' },
			{
				command:
					"woctl linear api 'query($after: String) { teams(first: 20, after: $after) { nodes { id key } pageInfo { hasNextPage endCursor } } }' --paginate",
				description: 'Auto-paginate a single-connection Relay query.',
			},
			{
				command:
					"woctl linear api 'mutation($id: String!) { issueArchive(id: $id) { success } }' -F id=LIN-1 --dry-run",
				description: 'Preview a mutation locally without credentials or network access.',
			},
		],
		options: [
			{ name: 'query', description: 'GraphQL document string, @file, or - for stdin' },
			{ name: 'operation-name', description: 'GraphQL operation name to execute' },
			{
				name: 'variable',
				aliases: ['F'],
				description: 'Typed GraphQL variable key=value (JSON value or string fallback); repeatable',
				repeatable: true,
			},
			{
				name: 'raw-field',
				aliases: ['r'],
				description: 'String GraphQL variable key=value (always string); repeatable',
				repeatable: true,
			},
			{ name: 'variables-json', description: 'JSON object of GraphQL variables, @file, or - for stdin' },
			{ name: 'paginate', description: 'Follow Relay cursor pages for a single-connection query', type: 'boolean' },
			{
				name: 'page-limit',
				description: `Maximum pages for --paginate, 1..${LINEAR_PAGE_LIMIT_MAX} (default ${LINEAR_PAGE_LIMIT_DEFAULT})`,
			},
			linearDryRunOption,
			linearYesOption,
			linearHighRiskOption,
		],
		moreResults: linearApiMoreResults,
		async prepare(context) {
			const { args, options } = context;
			const dryRun = options['dry-run'] === true;
			const paginate = options.paginate === true;
			const pageLimit = linearInteger(options, 'page-limit', 1, LINEAR_PAGE_LIMIT_MAX);
			if (pageLimit !== undefined && !paginate) {
				throw new ServiceCliInputError('--page-limit requires --paginate');
			}
			if (dryRun && paginate) {
				throw new ServiceCliInputError('--dry-run cannot be combined with --paginate');
			}

			const posQuery = args[0];
			const optQuery = serviceCliString(options, 'query');
			if (posQuery !== undefined && optQuery !== undefined) {
				throw new ServiceCliInputError('Pass the GraphQL query either as a positional argument or --query, not both');
			}
			const rawQuery = posQuery ?? optQuery;
			if (!rawQuery || !rawQuery.trim()) {
				throw new ServiceCliInputError('GraphQL query is required (inline string, @file, or -)');
			}

			const rawOpName = serviceCliString(options, 'operation-name');
			const operationName = rawOpName?.trim();
			if (rawOpName !== undefined && !operationName) {
				throw new ServiceCliInputError('--operation-name must not be empty');
			}

			// Validate synchronous variable flags before any file/stdin read.
			const fieldVars = parseVariableFlags(options);
			const rawVariablesJson = serviceCliString(options, 'variables-json');
			const isDeferred = rawQuery === '-' || rawQuery.startsWith('@');
			if (rawQuery === '-' && rawVariablesJson === '-') {
				throw new ServiceCliInputError('Cannot read both GraphQL query and --variables-json from stdin (-)');
			}

			let queryText: string;
			if (!isDeferred) {
				if (new TextEncoder().encode(rawQuery).byteLength > MAX_GRAPHQL_BYTES) {
					throw new ServiceCliInputError(`Linear GraphQL query exceeds ${MAX_GRAPHQL_BYTES} bytes`);
				}
				queryText = rawQuery.trim();
			} else {
				queryText = await linearReadText(context, rawQuery, 'Linear GraphQL query');
			}

			// Classify immediately and enforce the 3-tier gate BEFORE reading `--variables-json` or creating any client.
			const classification = classifyGraphqlDocument(queryText, operationName);
			if (classification.kind === 'forbidden') {
				throw new ServiceCliInputError(classification.reason ?? 'GraphQL document is invalid or forbidden');
			}
			if (classification.kind === 'mutation') {
				if (paginate) {
					throw new ServiceCliInputError('--paginate is only supported for GraphQL query documents, not mutations');
				}
				if (!dryRun) {
					linearGateRisk(context, { risk: 'high-risk-write' }, 'api mutation');
				}
			}

			const jsonVars =
				rawVariablesJson === undefined
					? undefined
					: await linearCliJsonObject(context, rawVariablesJson, 'Linear GraphQL variables');
			const mergedVariables = { ...(jsonVars ?? {}), ...fieldVars };
			const variables = Object.keys(mergedVariables).length > 0 ? mergedVariables : undefined;

			if (classification.kind === 'query') {
				const input = linearParseInput(LinearGraphqlMethodInputs.executeReadGraphql, {
					query: queryText,
					...(variables ? { variables } : {}),
					...(operationName ? { operationName } : {}),
					...(dryRun ? { dryRun: true } : {}),
				});
				if (dryRun) {
					return linearLocalPreviewInvoke((service, callOptions) => service.executeReadGraphql(input, callOptions));
				}
				if (paginate) {
					const maxPages = pageLimit ?? LINEAR_PAGE_LIMIT_DEFAULT;
					return (client, { signal }) => executeGraphqlWithPagination(client, input, { maxPages, signal });
				}
				return (client, { signal }) => client.executeReadGraphql(input, { signal });
			}

			const input = linearParseInput(LinearGraphqlMethodInputs.executeWriteGraphql, {
				query: queryText,
				...(variables ? { variables } : {}),
				...(operationName ? { operationName } : {}),
				...(dryRun ? { dryRun: true } : {}),
			});
			if (dryRun) {
				return linearLocalPreviewInvoke((service, callOptions) => service.executeWriteGraphql(input, callOptions));
			}
			return (client, { signal }) => client.executeWriteGraphql(input, { signal });
		},
	},
	linearCommand('introspectSchema', {
		name: 'schema',
		description: 'Introspect the Linear GraphQL schema (read-only)',
		examples: [
			{ command: 'woctl linear schema --json', description: 'Export the full Linear GraphQL introspection JSON.' },
			{ command: 'woctl linear schema --type Issue', description: 'Inspect fields of a single GraphQL type.' },
		],
		options: [{ name: 'type', description: 'Inspect a single GraphQL type by name (e.g. Issue, Team)' }],
		table: schemaTable,
		input({ options }) {
			const rawType = serviceCliString(options, 'type');
			const typeName = rawType?.trim();
			if (rawType !== undefined && !typeName) {
				throw new ServiceCliInputError('--type must not be empty');
			}
			return { ...(typeName ? { typeName } : {}) };
		},
	}),
];
