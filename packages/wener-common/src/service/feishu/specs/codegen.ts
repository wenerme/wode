import { z } from 'zod';
import { FeishuCliOutputColumns } from '../cli/output';
import {
	FEISHU_SPEC_CLI_PARSERS,
	FEISHU_SPEC_SCHEMA_CHECK_MESSAGES,
	FEISHU_SPEC_SCHEMA_REFS,
	FEISHU_SPEC_TRANSFORM_NAMES,
} from '../spec-runtime';

/**
 * Pure, browser-safe meta-schema, semantic validator and code emitter for JSON-driven Feishu domain specs.
 * Consumed by the Node CLI `packages/wener-common/scripts/generate-feishu-spec.ts` and unit tests.
 */

export class FeishuSpecError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'FeishuSpecError';
	}
}

const RISK_LEVELS = ['read', 'write', 'high-risk-write'] as const;
export type FeishuSpecRisk = (typeof RISK_LEVELS)[number];
const RISK_ORDER: Record<FeishuSpecRisk, number> = { read: 0, write: 1, 'high-risk-write': 2 };

const IDENTITIES = ['tenant', 'user'] as const;
export type FeishuSpecIdentity = (typeof IDENTITIES)[number];

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
export type FeishuSpecHttpMethod = (typeof HTTP_METHODS)[number];

const KNOWN_SCHEMA_REFS = new Set<string>(FEISHU_SPEC_SCHEMA_REFS);
const KNOWN_TRANSFORMS = new Set<string>(FEISHU_SPEC_TRANSFORM_NAMES);
const KNOWN_CLI_PARSERS = new Set<string>(FEISHU_SPEC_CLI_PARSERS);
const KNOWN_CLI_TABLES = new Set<string>(Object.keys(FeishuCliOutputColumns));
const KNOWN_NAMED_SCHEMA_CHECKS = new Set<string>(Object.keys(FEISHU_SPEC_SCHEMA_CHECK_MESSAGES));

const IdentifierSchema = z.string().regex(/^[a-zA-Z][a-zA-Z0-9]*$/u);
const DomainNameSchema = z.string().regex(/^[a-z][a-z0-9-]*$/u);
const KebabSchema = z.string().regex(/^[a-z][a-z0-9-]*$/u);
const ScopeSchema = z.string().regex(/^[a-z][\w.-]*(?::[\w.-]+)+$/iu);

/** Output field definition: always emitted into a loose schema so upstream changes never break parsing. */
const OutputFieldSchema = z.union([
	z.enum(['string', 'number', 'integer', 'timestamp', 'count', 'boolean', 'object', 'array', 'unknown']),
	z.strictObject({
		ref: IdentifierSchema,
		optional: z.boolean().optional(),
	}),
]);

const OutputDefSchema = z.union([
	z.strictObject({
		description: z.string().min(1).optional(),
		fields: z.record(z.string().min(1), OutputFieldSchema),
	}),
	z.strictObject({
		description: z.string().min(1).optional(),
		pageOf: IdentifierSchema,
	}),
]);

/** Input field definition: strict Zod schema emitted for contract & runtime validation. */
const InputFieldSchema = z.union([
	z.strictObject({
		ref: z.string().min(1),
		required: z.boolean().optional(),
		description: z.string().min(1).optional(),
	}),
	z.strictObject({
		type: z.literal('string'),
		trim: z.boolean().optional(),
		min: z.number().int().min(0).optional(),
		max: z.number().int().min(1).optional(),
		regex: z.string().min(1).optional(),
		regexMessage: z.string().min(1).optional(),
		required: z.boolean().optional(),
		description: z.string().min(1).optional(),
	}),
	z.strictObject({
		type: z.enum(['integer', 'number']),
		min: z.number().optional(),
		max: z.number().optional(),
		required: z.boolean().optional(),
		description: z.string().min(1).optional(),
	}),
	z.strictObject({
		type: z.literal('boolean'),
		required: z.boolean().optional(),
		description: z.string().min(1).optional(),
	}),
	z.strictObject({
		type: z.literal('enum'),
		values: z.array(z.string().min(1)).min(1),
		required: z.boolean().optional(),
		description: z.string().min(1).optional(),
	}),
	z.strictObject({
		type: z.literal('stringArray'),
		itemRef: z.string().min(1).optional(),
		itemEnum: z.array(z.string().min(1)).min(1).optional(),
		min: z.number().int().min(0).optional(),
		max: z.number().int().min(1).optional(),
		required: z.boolean().optional(),
		description: z.string().min(1).optional(),
	}),
	z.strictObject({
		type: z.literal('pageSize'),
		max: z.number().int().min(1),
		description: z.string().min(1).optional(),
	}),
]);

const InputCheckSchema = z.union([
	z.strictObject({
		ref: z.literal('requireWhen'),
		field: IdentifierSchema,
		needs: IdentifierSchema,
		message: z.string().min(1),
	}),
	z.strictObject({
		ref: z.literal('requireAny'),
		fields: z.array(IdentifierSchema).min(1),
		message: z.string().min(1),
	}),
	z.strictObject({
		ref: z.literal('noConflictWithArray'),
		arrayField: IdentifierSchema,
		message: z.string().min(1),
	}),
	z.strictObject({
		ref: z.string().min(1),
		message: z.string().min(1).optional(),
	}),
]);

const QueryValueSchema = z.union([
	IdentifierSchema,
	z.strictObject({ const: z.union([z.string(), z.number(), z.boolean()]) }),
	z.strictObject({
		from: IdentifierSchema,
		default: z.union([z.string(), z.number(), z.boolean()]).optional(),
	}),
]);

type BodyFieldSpec =
	| string
	| { const: string | number | boolean }
	| { from: string; default?: string | number | boolean; transform?: string; omitEmpty?: boolean }
	| { fromFields: string[]; transform: string; omitEmpty?: boolean }
	| { args: Record<string, string>; transform: string; omitEmpty?: boolean }
	| { object: Record<string, BodyFieldSpec>; omitEmpty?: boolean };

const BodyFieldSchema: z.ZodType<BodyFieldSpec> = z.lazy(() =>
	z.union([
		IdentifierSchema,
		z.strictObject({ const: z.union([z.string(), z.number(), z.boolean()]) }),
		z.strictObject({
			from: IdentifierSchema,
			default: z.union([z.string(), z.number(), z.boolean()]).optional(),
			transform: z.string().min(1).optional(),
			omitEmpty: z.boolean().optional(),
		}),
		z.strictObject({
			fromFields: z.array(IdentifierSchema).min(1),
			transform: z.string().min(1),
			omitEmpty: z.boolean().optional(),
		}),
		z.strictObject({
			args: z.record(IdentifierSchema, IdentifierSchema),
			transform: z.string().min(1),
			omitEmpty: z.boolean().optional(),
		}),
		z.strictObject({
			object: z.record(z.string().min(1), BodyFieldSchema),
			omitEmpty: z.boolean().optional(),
		}),
	]),
);

const ResponseSpecSchema = z.union([
	z.strictObject({ kind: z.literal('raw') }),
	z.strictObject({ kind: z.enum(['record', 'records']), key: z.string().min(1) }),
	z.strictObject({ kind: z.literal('page'), key: z.string().min(1).optional() }),
]);

const RequestSpecSchema = z.strictObject({
	path: z.record(z.string().min(1), IdentifierSchema).optional(),
	query: z.record(z.string().min(1), QueryValueSchema).optional(),
	includeDefaultQuery: z.boolean().optional(),
	idempotent: z.boolean().optional(),
	body: z.union([z.literal('raw'), z.record(z.string().min(1), BodyFieldSchema)]).optional(),
	response: ResponseSpecSchema,
});

const InlineEndpointPathSchema = z
	.string()
	.min(1)
	.refine((raw) => {
		const normalized = normalizeRouteTemplate(raw);
		if (!normalized || !/^[a-z0-9_/{}.-]+$/u.test(normalized)) return false;
		const segments = normalized.split('/');
		if (segments.some((seg) => !seg || seg === '.' || seg === '..')) return false;
		const stripped = normalized.replace(/\{[a-z_]+\}/gu, '');
		return !stripped.includes('{') && !stripped.includes('}');
	}, 'endpoint.path must contain only [a-z0-9_/{}.-] with valid {snake_case} placeholders and no dot/empty segments');

const InlineEndpointSchema = z.strictObject({
	method: z.enum(HTTP_METHODS),
	path: InlineEndpointPathSchema,
	risk: z.enum(RISK_LEVELS),
	identities: z.array(z.enum(IDENTITIES)).min(1),
	scopes: z.array(z.array(ScopeSchema).min(1)).optional(),
	noUserScopeReason: z.string().min(10).optional(),
});

const RiskOverrideSchema = z.strictObject({
	risk: z.enum(RISK_LEVELS),
	reason: z.string().trim().min(10, 'riskOverride.reason must explain why the risk is tightened (at least 10 chars)'),
});

const IdentitiesOverrideSchema = z.strictObject({
	identities: z.array(z.enum(IDENTITIES)).min(1),
	reason: z
		.string()
		.trim()
		.min(10, 'identitiesOverride.reason must explain why catalog identities are narrowed (at least 10 chars)'),
});

const CliArgSchema = z.strictObject({
	field: IdentifierSchema,
	label: z.string().min(1),
	required: z.boolean().optional(),
	parser: z.enum(['string', 'taskGuid', 'baseRef', 'sheetRef']).optional(),
});

const CliOptionSchema = z.strictObject({
	name: KebabSchema,
	field: IdentifierSchema,
	description: z.string().min(1),
	type: z.literal('boolean').optional(),
	repeatable: z.boolean().optional(),
	required: z.boolean().optional(),
	missingMessage: z.string().min(1).optional(),
	parser: z.string().min(1).optional(),
	label: z.string().min(1).optional(),
	maxBytes: z.number().int().min(1).optional(),
	values: z.array(z.string().min(1)).min(1).optional(),
	invalidMessage: z.string().min(1).optional(),
	min: z.number().int().optional(),
	max: z.number().int().optional(),
});

const CliCheckSchema = z.union([
	z.strictObject({
		ref: z.literal('requireWhen'),
		option: KebabSchema,
		needs: KebabSchema,
		message: z.string().min(1).optional(),
	}),
	z.strictObject({
		ref: z.literal('requireAny'),
		options: z.array(KebabSchema).min(1),
		includeArgs: z.array(IdentifierSchema).optional(),
		message: z.string().min(1).optional(),
	}),
	z.strictObject({
		ref: z.literal('noConflictWithArray'),
		arrayOption: KebabSchema,
	}),
]);

const CliCommandSpecSchema = z.strictObject({
	group: z.string().min(1),
	name: KebabSchema,
	argument: z.string().min(1).optional(),
	arguments: z.string().min(1).optional(),
	description: z.string().min(1),
	examples: z
		.array(
			z.strictObject({
				command: z.string().min(1),
				description: z.string().min(1).optional(),
			}),
		)
		.optional(),
	table: z.string().min(1).optional(),
	pagination: z
		.strictObject({
			maxPageSize: z.number().int().min(1),
			itemsKey: z.string().min(1).optional(),
		})
		.optional(),
	userIdType: z.boolean().optional(),
	maxArgs: z
		.strictObject({
			max: z.number().int().min(0),
			message: z.string().min(1),
		})
		.optional(),
	args: z.array(CliArgSchema).optional(),
	options: z.array(CliOptionSchema).optional(),
	checks: z.array(CliCheckSchema).optional(),
});

const OperationSpecSchema = z.strictObject({
	name: IdentifierSchema,
	clientMethod: IdentifierSchema.optional(),
	description: z.string().min(1),
	catalog: z.string().min(1).optional(),
	riskOverride: RiskOverrideSchema.optional(),
	identitiesOverride: IdentitiesOverrideSchema.optional(),
	endpoint: InlineEndpointSchema.optional(),
	request: RequestSpecSchema,
	input: z.strictObject({
		schemaName: IdentifierSchema.optional(),
		defaultEmpty: z.boolean().optional(),
		fields: z.record(IdentifierSchema, InputFieldSchema),
		checks: z.array(InputCheckSchema).optional(),
	}),
	output: IdentifierSchema,
	handler: z.enum(['generated', 'custom']).optional(),
	cli: z.union([z.literal('custom'), CliCommandSpecSchema]).optional(),
});

export const FeishuDomainSpecSchema = z.strictObject({
	domain: DomainNameSchema,
	className: IdentifierSchema.optional(),
	clientProperty: IdentifierSchema.optional(),
	description: z.string().min(1),
	defaultQuery: z.record(z.string().min(1), QueryValueSchema).optional(),
	userScopes: z
		.array(
			z.strictObject({
				scope: ScopeSchema,
				reason: z.string().min(1),
			}),
		)
		.optional(),
	outputs: z.record(IdentifierSchema, OutputDefSchema),
	customCommands: z.array(IdentifierSchema).optional(),
	cliOrder: z.array(z.string().min(1)).optional(),
	operations: z.array(OperationSpecSchema).min(1),
});

export type FeishuDomainSpec = z.infer<typeof FeishuDomainSpecSchema>;
type OperationSpec = z.infer<typeof OperationSpecSchema>;
type InputFieldSpec = z.infer<typeof InputFieldSchema>;
type QueryValueSpec = z.infer<typeof QueryValueSchema>;
type CliCommandSpec = z.infer<typeof CliCommandSpecSchema>;
type CliOptionSpec = z.infer<typeof CliOptionSchema>;

export interface CatalogMethodFact {
	id: string;
	httpMethod: FeishuSpecHttpMethod;
	path: string;
	routeTemplate: string;
	risk: FeishuSpecRisk;
	accessTokens: readonly FeishuSpecIdentity[];
	scopes: readonly string[];
}

export interface ResolvedOperation {
	spec: OperationSpec;
	name: string;
	clientMethod: string;
	schemaName: string;
	httpMethod: FeishuSpecHttpMethod;
	routeTemplate: string;
	risk: FeishuSpecRisk;
	catalogRisk?: FeishuSpecRisk;
	riskOverrideReason?: string;
	identities: readonly FeishuSpecIdentity[];
	catalog?: string;
	uncataloguedScopes?: readonly (readonly string[])[];
	effectiveQuery: Record<string, QueryValueSpec>;
}

export interface ResolvedDomainSpec {
	spec: FeishuDomainSpec;
	domain: string;
	pascalDomain: string;
	className: string;
	clientProperty: string;
	operations: ResolvedOperation[];
	orderedOutputNames: string[];
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const pascal = (s: string) =>
	s
		.split(/[^A-Za-z0-9]+/u)
		.filter(Boolean)
		.map((part) => part[0]!.toUpperCase() + part.slice(1))
		.join('');
const sq = (s: string) =>
	`'${s
		.replace(/\\/gu, '\\\\')
		.replace(/'/gu, "\\'")
		.replace(/\n/gu, '\\n')
		.replace(/\r/gu, '\\r')
		.replace(/\u2028/gu, '\\u2028')
		.replace(/\u2029/gu, '\\u2029')}'`;
const lit = (v: unknown): string =>
	typeof v === 'string' ? sq(v) : Array.isArray(v) ? `[${v.map(lit).join(', ')}]` : JSON.stringify(v);
const propKey = (k: string) => (/^[A-Za-z_$][\w$]*$/u.test(k) ? k : sq(k));

export function normalizeRouteTemplate(rawPath: string): string {
	return rawPath
		.replace(/^\/?open-apis\//u, '')
		.replace(/^\/+/u, '')
		.replace(/\/+$/u, '');
}

/** Normalize `(method, routeTemplate)` with all `{param}` collapsed to `{}` to detect catalog route collisions. */
export function routeSignature(method: string, routeTemplate: string): string {
	const normalized = normalizeRouteTemplate(routeTemplate).replace(/\{[^}]+\}/gu, '{}');
	return `${method.toUpperCase()} ${normalized}`;
}

const escapeJsDoc = (s: string) => s.replace(/\*\//gu, '*\\/');

function extractRoutePlaceholders(template: string): string[] {
	return [...template.matchAll(/\{([a-z_]+)\}/gu)].map((match) => match[1]!);
}

function resolveOutputOrder(domain: string, outputs: FeishuDomainSpec['outputs']): string[] {
	const names = Object.keys(outputs);
	const visiting = new Set<string>();
	const visited = new Set<string>();
	const order: string[] = [];

	const visit = (name: string) => {
		if (visited.has(name)) return;
		if (visiting.has(name)) throw new FeishuSpecError(`${domain}: circular output schema reference at "${name}"`);
		const def = outputs[name];
		if (!def) throw new FeishuSpecError(`${domain}: unknown output schema "${name}"`);
		visiting.add(name);
		if ('pageOf' in def) {
			if (!outputs[def.pageOf])
				throw new FeishuSpecError(`${domain}: output "${name}" references unknown pageOf "${def.pageOf}"`);
			visit(def.pageOf);
		} else {
			for (const [fieldName, field] of Object.entries(def.fields)) {
				if (typeof field === 'object' && 'ref' in field) {
					if (!outputs[field.ref]) {
						throw new FeishuSpecError(
							`${domain}: output "${name}.${fieldName}" references unknown output "${field.ref}"`,
						);
					}
					visit(field.ref);
				}
			}
		}
		visiting.delete(name);
		visited.add(name);
		order.push(name);
	};

	for (const name of names) visit(name);
	return order;
}

function validateBodyFields(
	ctx: string,
	fields: Record<string, BodyFieldSpec>,
	inputFields: ReadonlySet<string>,
): void {
	for (const [wireKey, spec] of Object.entries(fields)) {
		if (typeof spec === 'string') {
			if (!inputFields.has(spec))
				throw new FeishuSpecError(`${ctx}: body.${wireKey} references unknown input "${spec}"`);
			continue;
		}
		if ('const' in spec) continue;
		if ('object' in spec) {
			validateBodyFields(`${ctx}.body.${wireKey}`, spec.object, inputFields);
			continue;
		}
		if ('from' in spec) {
			if (!inputFields.has(spec.from))
				throw new FeishuSpecError(`${ctx}: body.${wireKey} references unknown input "${spec.from}"`);
			if (spec.transform && !KNOWN_TRANSFORMS.has(spec.transform))
				throw new FeishuSpecError(`${ctx}: body.${wireKey} references unknown transform "${spec.transform}"`);
			continue;
		}
		if ('fromFields' in spec) {
			if (!KNOWN_TRANSFORMS.has(spec.transform))
				throw new FeishuSpecError(`${ctx}: body.${wireKey} references unknown transform "${spec.transform}"`);
			for (const f of spec.fromFields) {
				if (!inputFields.has(f)) throw new FeishuSpecError(`${ctx}: body.${wireKey} references unknown input "${f}"`);
			}
			continue;
		}
		if ('args' in spec) {
			if (!KNOWN_TRANSFORMS.has(spec.transform))
				throw new FeishuSpecError(`${ctx}: body.${wireKey} references unknown transform "${spec.transform}"`);
			for (const [argName, fieldName] of Object.entries(spec.args)) {
				if (!inputFields.has(fieldName)) {
					throw new FeishuSpecError(`${ctx}: body.${wireKey}.args.${argName} references unknown input "${fieldName}"`);
				}
			}
		}
	}
}

/** Validate a raw JSON spec object against the meta-schema, catalog snapshot and TS helper registries. */
export function validateDomainSpec(raw: unknown, catalog: ReadonlyMap<string, CatalogMethodFact>): ResolvedDomainSpec {
	const parsed = FeishuDomainSpecSchema.safeParse(raw);
	if (!parsed.success) {
		const issue = parsed.error.issues[0];
		throw new FeishuSpecError(`Invalid domain spec at ${issue?.path.join('.') || '<root>'}: ${issue?.message}`);
	}
	const spec = parsed.data;
	const domain = spec.domain;
	const pascalDomain = pascal(domain);
	const orderedOutputNames = resolveOutputOrder(domain, spec.outputs);
	const catalogByRoute = new Map<string, string>();
	for (const fact of [...catalog.values()].sort((a, b) => cmp(a.id, b.id))) {
		const sig = routeSignature(fact.httpMethod, fact.routeTemplate);
		if (!catalogByRoute.has(sig)) catalogByRoute.set(sig, fact.id);
	}
	const seenOps = new Set<string>();
	const seenCatalogIds = new Set<string>();
	const operations: ResolvedOperation[] = [];

	for (const op of spec.operations) {
		const ctx = `${domain}.${op.name}`;
		if (seenOps.has(op.name)) throw new FeishuSpecError(`${ctx}: duplicate operation name`);
		seenOps.add(op.name);

		const hasCatalog = op.catalog !== undefined;
		const hasEndpoint = op.endpoint !== undefined;
		if (hasCatalog === hasEndpoint) {
			throw new FeishuSpecError(`${ctx}: must declare exactly one of "catalog" or "endpoint"`);
		}

		let httpMethod: FeishuSpecHttpMethod;
		let routeTemplate: string;
		let risk: FeishuSpecRisk;
		let catalogRisk: FeishuSpecRisk | undefined;
		let riskOverrideReason: string | undefined;
		let identities: readonly FeishuSpecIdentity[];
		let uncataloguedScopes: readonly (readonly string[])[] | undefined;

		if (hasCatalog) {
			const fact = catalog.get(op.catalog!);
			if (!fact) throw new FeishuSpecError(`${ctx}: unknown catalog id "${op.catalog}"`);
			if (seenCatalogIds.has(op.catalog!))
				throw new FeishuSpecError(`${ctx}: duplicate catalog id "${op.catalog}" within domain`);
			seenCatalogIds.add(op.catalog!);

			httpMethod = fact.httpMethod;
			routeTemplate = fact.routeTemplate;
			risk = fact.risk;
			identities = fact.accessTokens;

			if (op.riskOverride) {
				if (RISK_ORDER[op.riskOverride.risk] <= RISK_ORDER[fact.risk]) {
					throw new FeishuSpecError(
						`${ctx}: riskOverride "${op.riskOverride.risk}" must be strictly stricter than catalog risk "${fact.risk}" (never relax or repeat)`,
					);
				}
				risk = op.riskOverride.risk;
				catalogRisk = fact.risk;
				riskOverrideReason = op.riskOverride.reason;
			}

			if (op.identitiesOverride) {
				const allowed = new Set(fact.accessTokens);
				const requested = [...new Set(op.identitiesOverride.identities)].sort(cmp);
				if (requested.some((id) => !allowed.has(id))) {
					throw new FeishuSpecError(
						`${ctx}: identitiesOverride [${requested.join(', ')}] cannot widen catalog identities [${fact.accessTokens.join(', ')}]`,
					);
				}
				if (requested.join(',') === [...fact.accessTokens].sort(cmp).join(',')) {
					throw new FeishuSpecError(`${ctx}: identitiesOverride repeats catalog identities; remove it`);
				}
				identities = requested;
			}
		} else {
			if (op.riskOverride) throw new FeishuSpecError(`${ctx}: riskOverride is only valid on catalogued operations`);
			if (op.identitiesOverride)
				throw new FeishuSpecError(`${ctx}: identitiesOverride is only valid on catalogued operations`);
			const ep = op.endpoint!;
			httpMethod = ep.method;
			routeTemplate = normalizeRouteTemplate(ep.path);
			const existingCatalogId = catalogByRoute.get(routeSignature(httpMethod, routeTemplate));
			if (existingCatalogId) {
				throw new FeishuSpecError(
					`${ctx}: endpoint "${httpMethod} ${routeTemplate}" is already in the upstream catalog as "${existingCatalogId}"; use "catalog": "${existingCatalogId}" instead`,
				);
			}
			risk = ep.risk;
			identities = [...new Set(ep.identities)].sort(cmp);
			if (identities.includes('user')) {
				if (!ep.scopes?.length && !ep.noUserScopeReason) {
					throw new FeishuSpecError(
						`${ctx}: uncatalogued user operation must declare endpoint.scopes or endpoint.noUserScopeReason`,
					);
				}
				if (ep.scopes?.length) uncataloguedScopes = ep.scopes;
			}
		}

		if (!spec.outputs[op.output]) {
			throw new FeishuSpecError(`${ctx}: unknown output schema "${op.output}"`);
		}

		const inputFieldNames = new Set(Object.keys(op.input.fields));
		for (const [fieldName, fieldSpec] of Object.entries(op.input.fields)) {
			if ('ref' in fieldSpec) {
				if (!KNOWN_SCHEMA_REFS.has(fieldSpec.ref)) {
					throw new FeishuSpecError(`${ctx}: input.${fieldName} references unknown schema ref "${fieldSpec.ref}"`);
				}
			} else if (fieldSpec.type === 'stringArray' && fieldSpec.itemRef) {
				if (!KNOWN_SCHEMA_REFS.has(fieldSpec.itemRef)) {
					throw new FeishuSpecError(`${ctx}: input.${fieldName} references unknown itemRef "${fieldSpec.itemRef}"`);
				}
			}
		}

		for (const check of op.input.checks ?? []) {
			if (check.ref === 'requireWhen') {
				const c = check as { field: string; needs: string };
				if (!inputFieldNames.has(c.field) || !inputFieldNames.has(c.needs)) {
					throw new FeishuSpecError(`${ctx}: input check requireWhen references unknown field`);
				}
			} else if (check.ref === 'requireAny') {
				const c = check as { fields: string[] };
				for (const f of c.fields) {
					if (!inputFieldNames.has(f))
						throw new FeishuSpecError(`${ctx}: input check requireAny references unknown field "${f}"`);
				}
			} else if (check.ref === 'noConflictWithArray') {
				const c = check as { arrayField: string };
				if (!inputFieldNames.has(c.arrayField)) {
					throw new FeishuSpecError(
						`${ctx}: input check noConflictWithArray references unknown field "${c.arrayField}"`,
					);
				}
			} else if (!KNOWN_NAMED_SCHEMA_CHECKS.has(check.ref)) {
				throw new FeishuSpecError(`${ctx}: unknown input check ref "${check.ref}"`);
			}
		}

		const placeholders = new Set(extractRoutePlaceholders(routeTemplate));
		const declaredPath = op.request.path ?? {};
		for (const placeholder of placeholders) {
			if (!Object.hasOwn(declaredPath, placeholder)) {
				throw new FeishuSpecError(`${ctx}: route placeholder "{${placeholder}}" is missing from request.path`);
			}
		}
		for (const [paramName, inputField] of Object.entries(declaredPath)) {
			if (!placeholders.has(paramName)) {
				throw new FeishuSpecError(`${ctx}: request.path.${paramName} is not present in route "${routeTemplate}"`);
			}
			if (!inputFieldNames.has(inputField)) {
				throw new FeishuSpecError(`${ctx}: request.path.${paramName} references unknown input "${inputField}"`);
			}
		}

		const effectiveQuery: Record<string, QueryValueSpec> = {};
		if (op.request.includeDefaultQuery !== false && spec.defaultQuery) {
			for (const [qk, qv] of Object.entries(spec.defaultQuery)) {
				effectiveQuery[qk] = qv;
			}
		}
		if (op.request.query) {
			for (const [qk, qv] of Object.entries(op.request.query)) {
				effectiveQuery[qk] = qv;
			}
		}
		for (const [qk, qv] of Object.entries(effectiveQuery)) {
			if (typeof qv === 'string') {
				if (!inputFieldNames.has(qv))
					throw new FeishuSpecError(`${ctx}: request.query.${qk} references unknown input "${qv}"`);
			} else if ('from' in qv) {
				if (!inputFieldNames.has(qv.from))
					throw new FeishuSpecError(`${ctx}: request.query.${qk} references unknown input "${qv.from}"`);
			}
		}

		if (op.request.body && op.request.body !== 'raw') {
			validateBodyFields(ctx, op.request.body, inputFieldNames);
		}
		if (op.request.body === 'raw' && op.handler !== 'custom') {
			throw new FeishuSpecError(`${ctx}: request.body "raw" requires handler: "custom"`);
		}

		if (op.cli && op.cli !== 'custom') {
			if (op.cli.table && !KNOWN_CLI_TABLES.has(op.cli.table)) {
				throw new FeishuSpecError(`${ctx}: cli.table "${op.cli.table}" is not in FeishuCliOutputColumns`);
			}
			if (op.cli.pagination) {
				if (risk !== 'read') throw new FeishuSpecError(`${ctx}: cli.pagination is only valid on read operations`);
				if (!inputFieldNames.has('pageSize') || !inputFieldNames.has('pageToken')) {
					throw new FeishuSpecError(`${ctx}: cli.pagination requires pageSize and pageToken input fields`);
				}
			}
			if (op.cli.userIdType && !inputFieldNames.has('userIdType')) {
				throw new FeishuSpecError(`${ctx}: cli.userIdType requires userIdType input field`);
			}
			const optionNames = new Set<string>();
			for (const arg of op.cli.args ?? []) {
				if (!inputFieldNames.has(arg.field)) {
					throw new FeishuSpecError(`${ctx}: cli.args references unknown input "${arg.field}"`);
				}
			}
			for (const opt of op.cli.options ?? []) {
				if (optionNames.has(opt.name)) throw new FeishuSpecError(`${ctx}: duplicate cli option "--${opt.name}"`);
				optionNames.add(opt.name);
				if (!inputFieldNames.has(opt.field)) {
					throw new FeishuSpecError(`${ctx}: cli option "--${opt.name}" references unknown input "${opt.field}"`);
				}
				const parser = opt.parser ?? (opt.repeatable ? 'strings' : opt.type === 'boolean' ? 'flag' : 'string');
				if (!KNOWN_CLI_PARSERS.has(parser)) {
					throw new FeishuSpecError(`${ctx}: cli option "--${opt.name}" references unknown parser "${parser}"`);
				}
				if ((parser === 'enum' || parser === 'enumArray') && !opt.values?.length) {
					throw new FeishuSpecError(`${ctx}: cli option "--${opt.name}" with parser "${parser}" requires values`);
				}
			}
			for (const check of op.cli.checks ?? []) {
				if (check.ref === 'requireWhen') {
					if (!optionNames.has(check.option) || !optionNames.has(check.needs)) {
						throw new FeishuSpecError(`${ctx}: cli check requireWhen references undeclared option`);
					}
				} else if (check.ref === 'requireAny') {
					for (const optName of check.options) {
						if (!optionNames.has(optName))
							throw new FeishuSpecError(`${ctx}: cli check requireAny references undeclared option "--${optName}"`);
					}
					for (const argField of check.includeArgs ?? []) {
						if (!(op.cli.args ?? []).some((a) => a.field === argField)) {
							throw new FeishuSpecError(
								`${ctx}: cli check requireAny.includeArgs references undeclared arg "${argField}"`,
							);
						}
					}
				} else if (check.ref === 'noConflictWithArray') {
					if (!optionNames.has(check.arrayOption)) {
						throw new FeishuSpecError(
							`${ctx}: cli check noConflictWithArray references undeclared option "--${check.arrayOption}"`,
						);
					}
				}
			}
		}

		operations.push({
			spec: op,
			name: op.name,
			clientMethod: op.clientMethod ?? op.name,
			schemaName: op.input.schemaName ?? `Feishu${pascal(op.name)}InputSchema`,
			httpMethod,
			routeTemplate,
			risk,
			catalogRisk,
			riskOverrideReason,
			identities,
			catalog: op.catalog,
			uncataloguedScopes,
			effectiveQuery,
		});
	}

	const generatedCliOps = new Set(
		operations.filter((op) => op.spec.cli && op.spec.cli !== 'custom').map((op) => op.name),
	);
	const customCmdSet = new Set(spec.customCommands ?? []);
	if (spec.cliOrder) {
		const seenOrder = new Set<string>();
		for (const entry of spec.cliOrder) {
			if (seenOrder.has(entry)) throw new FeishuSpecError(`${domain}: duplicate cliOrder entry "${entry}"`);
			seenOrder.add(entry);
			if (entry.startsWith('custom:')) {
				const customName = entry.slice('custom:'.length);
				if (!customCmdSet.has(customName)) {
					throw new FeishuSpecError(`${domain}: cliOrder references undeclared custom command "${customName}"`);
				}
			} else if (!generatedCliOps.has(entry)) {
				throw new FeishuSpecError(`${domain}: cliOrder references operation "${entry}" which has no generated cli`);
			}
		}
		for (const opName of generatedCliOps) {
			if (!seenOrder.has(opName)) {
				throw new FeishuSpecError(`${domain}: cliOrder is missing generated cli operation "${opName}"`);
			}
		}
		for (const customName of customCmdSet) {
			if (!seenOrder.has(`custom:${customName}`)) {
				throw new FeishuSpecError(`${domain}: cliOrder is missing custom command "custom:${customName}"`);
			}
		}
	}

	return {
		spec,
		domain,
		pascalDomain,
		className: spec.className ?? `Feishu${pascalDomain}Api`,
		clientProperty: spec.clientProperty ?? domain,
		operations,
		orderedOutputNames,
	};
}

export const FEISHU_SPEC_GEN_MARKER =
	'// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.';

export const FEISHU_SPEC_TARGET_DIRS = [
	'packages/wener-client/src/feishu/server',
	'packages/wener-common/src/service/feishu/schema',
	'packages/wener-common/src/service/feishu/contract',
	'packages/wener-common/src/service/feishu/handlers',
	'packages/wener-common/src/service/feishu/cli',
] as const;

/** Identify stale `.gen.ts` files emitted by this generator that no longer belong to any spec. */
export function findOrphanSpecFiles(
	existing: readonly { relPath: string; content: string }[],
	expectedFiles: ReadonlySet<string>,
): string[] {
	const orphans: string[] = [];
	for (const { relPath, content } of existing) {
		if (!relPath.endsWith('.gen.ts')) continue;
		if (!content.startsWith(FEISHU_SPEC_GEN_MARKER)) continue;
		if (!expectedFiles.has(relPath)) orphans.push(relPath);
	}
	return orphans.sort(cmp);
}

const GEN_HEADER = [
	FEISHU_SPEC_GEN_MARKER,
	'// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write',
	'',
].join('\n');

function tsInputType(field: InputFieldSpec): string {
	if ('ref' in field) {
		switch (field.ref) {
			case 'userIdType':
				return 'FeishuUserIdType';
			case 'taskMemberIds':
				return 'string[]';
			case 'jsonObject':
				return 'FeishuRecord';
			case 'epochSeconds':
			case 'epochMs':
			case 'taskTime':
				return 'string | number';
			default:
				return 'string';
		}
	}
	switch (field.type) {
		case 'string':
			return 'string';
		case 'integer':
		case 'number':
		case 'pageSize':
			return 'number';
		case 'boolean':
			return 'boolean';
		case 'enum':
			return field.values.map(sq).join(' | ');
		case 'stringArray':
			return field.itemEnum ? `(${field.itemEnum.map(sq).join(' | ')})[]` : 'string[]';
	}
}

function generateClientFile(resolved: ResolvedDomainSpec): string {
	const responseHelpers = new Set<string>();
	let usesUserIdType = false;
	for (const op of resolved.operations) {
		const kind = op.spec.request.response.kind;
		if (kind === 'record') responseHelpers.add('withRecord');
		else if (kind === 'records') responseHelpers.add('withRecords');
		else if (kind === 'page') responseHelpers.add('recordPage');
		for (const qv of Object.values(op.effectiveQuery)) {
			const inputName = typeof qv === 'string' ? qv : 'from' in qv ? qv.from : undefined;
			if (inputName) {
				const field = op.spec.input.fields[inputName];
				if (field && 'ref' in field && field.ref === 'userIdType') usesUserIdType = true;
			}
		}
	}

	const imports: string[] = ["import { FeishuApiBase } from './core';", "import { feishuRoute } from './path';"];
	if (responseHelpers.size) {
		imports.push(`import { ${[...responseHelpers].sort(cmp).join(', ')} } from './response';`);
	}
	const typeImports = ['type FeishuCallOptions', 'type FeishuRecord'];
	if (usesUserIdType) typeImports.push('type FeishuUserIdType');
	imports.push(`import { ${typeImports.sort(cmp).join(', ')} } from './types';`);

	const usesIdempotent = resolved.operations.some((op) => op.spec.request.idempotent);
	const methods: string[] = [];
	for (const op of resolved.operations) {
		const pathMap = op.spec.request.path ?? {};
		const queryMap = op.effectiveQuery;
		const hasBody = op.spec.request.body !== undefined;
		const paramProps: string[] = [];
		let allOptional = true;

		const seenParamProps = new Set<string>();
		for (const inputField of Object.values(pathMap)) {
			if (seenParamProps.has(inputField)) continue;
			seenParamProps.add(inputField);
			paramProps.push(`${inputField}: string`);
			allOptional = false;
		}
		for (const qv of Object.values(queryMap)) {
			const inputField = typeof qv === 'string' ? qv : 'from' in qv ? qv.from : undefined;
			if (!inputField || seenParamProps.has(inputField)) continue;
			seenParamProps.add(inputField);
			const fieldSpec = op.spec.input.fields[inputField]!;
			const hasDefault = typeof qv === 'object' && 'default' in qv && qv.default !== undefined;
			const isReq = 'required' in fieldSpec && fieldSpec.required === true && !hasDefault;
			if (isReq) allOptional = false;
			paramProps.push(`${inputField}${isReq ? '' : '?'}: ${tsInputType(fieldSpec)}`);
		}
		if (hasBody) {
			paramProps.push('body: FeishuRecord');
			allOptional = false;
		}

		const paramSig = paramProps.length
			? `params: { ${paramProps.join('; ')} }${allOptional ? ' = {}' : ''}`
			: 'params: Record<string, never> = {}';

		const pathEntries = Object.entries(pathMap).map(([k, v]) => `${propKey(k)}: params.${v}`);
		const pathExpr = pathEntries.length ? `{ ${pathEntries.join(', ')} }` : '{}';

		const queryEntries = Object.entries(queryMap).map(([k, qv]) => {
			if (typeof qv === 'string') return `${propKey(k)}: params.${qv}`;
			if ('const' in qv) return `${propKey(k)}: ${lit(qv.const)}`;
			return `${propKey(k)}: params.${qv.from}${qv.default !== undefined ? ` ?? ${lit(qv.default)}` : ''}`;
		});
		const queryExpr = queryEntries.length ? `{ ${queryEntries.join(', ')} }` : '{}';
		const jsonExpr = hasBody ? 'params.body' : 'undefined';
		const idempotentArg = op.spec.request.idempotent ? ', true' : '';

		const resp = op.spec.request.response;
		let bodyLines: string[];
		if (resp.kind === 'raw') {
			bodyLines = [
				`\t\treturn this.#json(${lit(op.httpMethod)}, ${lit(op.routeTemplate)}, ${pathExpr}, ${queryExpr}, ${jsonExpr}, options${idempotentArg});`,
			];
		} else {
			const call = `const data = await this.#json(${lit(op.httpMethod)}, ${lit(op.routeTemplate)}, ${pathExpr}, ${queryExpr}, ${jsonExpr}, options${idempotentArg});`;
			const ret =
				resp.kind === 'record'
					? `return withRecord(data, ${lit(resp.key)});`
					: resp.kind === 'records'
						? `return withRecords(data, ${lit(resp.key)});`
						: `return recordPage(data, ${lit(resp.key ?? 'items')});`;
			bodyLines = [`\t\t${call}`, `\t\t${ret}`];
		}

		const asyncKw = resp.kind === 'raw' ? '' : 'async ';
		methods.push(
			[
				`\t/** \`${escapeJsDoc(op.httpMethod)} ${escapeJsDoc(op.routeTemplate)}\`. */`,
				`\t${asyncKw}${op.clientMethod}(${paramSig}, options: FeishuCallOptions = {}) {`,
				...bodyLines,
				'\t}',
			].join('\n'),
		);
	}

	return [
		GEN_HEADER + imports.join('\n'),
		'',
		`export class ${resolved.className} extends FeishuApiBase {`,
		'\t#json(',
		'\t\tmethod: string,',
		'\t\ttemplate: string,',
		'\t\tparams: Record<string, string>,',
		'\t\tquery: Record<string, string | number | boolean | undefined>,',
		'\t\tjson: unknown,',
		'\t\toptions: FeishuCallOptions,',
		...(usesIdempotent ? ['\t\tidempotent?: boolean,'] : []),
		'\t) {',
		'\t\treturn this.transport.json(',
		'\t\t\t{',
		'\t\t\t\tmethod,',
		'\t\t\t\t...feishuRoute(template, params),',
		...(usesIdempotent ? ['\t\t\t\t...(idempotent ? { idempotent: true } : {}),'] : []),
		'\t\t\t\tquery,',
		'\t\t\t\t...(json === undefined ? {} : { json }),',
		'\t\t\t},',
		'\t\t\toptions,',
		'\t\t);',
		'\t}',
		'',
		methods.join('\n\n'),
		'}',
		'',
	].join('\n');
}

function generateSchemaFile(resolved: ResolvedDomainSpec): string {
	const commonImports = new Set<string>();
	const runtimeImports = new Set<string>();

	const emitOutputField = (field: z.infer<typeof OutputFieldSchema>): string => {
		if (typeof field === 'object' && 'ref' in field) {
			return field.optional ? `${field.ref}.optional()` : field.ref;
		}
		switch (field) {
			case 'string':
				return 'z.string().optional()';
			case 'number':
			case 'integer':
			case 'timestamp':
			case 'count':
				runtimeImports.add('FeishuLooseScalarSchema');
				return 'FeishuLooseScalarSchema.optional()';
			case 'boolean':
				return 'z.boolean().optional()';
			case 'object':
				return 'z.looseObject({}).optional()';
			case 'array':
				return 'z.array(z.unknown()).optional()';
			case 'unknown':
				commonImports.add('optionalDynamicValue');
				return 'optionalDynamicValue';
		}
	};

	const emitInputField = (field: InputFieldSpec): string => {
		let expr: string;
		if ('ref' in field) {
			runtimeImports.add('feishuSpecSchemas');
			expr = `feishuSpecSchemas.${field.ref}`;
		} else {
			switch (field.type) {
				case 'string': {
					expr = 'z.string()';
					if (field.trim) expr += '.trim()';
					if (field.min !== undefined) expr += `.min(${field.min})`;
					if (field.max !== undefined) expr += `.max(${field.max})`;
					if (field.regex) {
						expr += `.regex(new RegExp(${lit(field.regex)}, 'u')${field.regexMessage ? `, ${lit(field.regexMessage)}` : ''})`;
					}
					break;
				}
				case 'integer':
				case 'number': {
					expr = field.type === 'integer' ? 'z.number().int()' : 'z.number()';
					if (field.min !== undefined) expr += `.min(${field.min})`;
					if (field.max !== undefined) expr += `.max(${field.max})`;
					break;
				}
				case 'boolean':
					expr = 'z.boolean()';
					break;
				case 'enum':
					expr = `z.enum(${lit(field.values)})`;
					break;
				case 'stringArray': {
					let item = 'z.string()';
					if (field.itemRef) {
						runtimeImports.add('feishuSpecSchemas');
						item = `feishuSpecSchemas.${field.itemRef}`;
					} else if (field.itemEnum) {
						item = `z.enum(${lit(field.itemEnum)})`;
					}
					expr = `z.array(${item})`;
					if (field.min !== undefined) expr += `.min(${field.min})`;
					if (field.max !== undefined) expr += `.max(${field.max})`;
					break;
				}
				case 'pageSize':
					commonImports.add('pageSize');
					return `pageSize(${field.max})`;
			}
		}
		if (!('required' in field && field.required)) expr += '.optional()';
		return expr;
	};

	const outputDecls: string[] = [];
	for (const outName of resolved.orderedOutputNames) {
		const def = resolved.spec.outputs[outName]!;
		if ('pageOf' in def) {
			commonImports.add('pageOf');
			outputDecls.push(`export const ${outName} = pageOf(${def.pageOf});`);
		} else {
			const entries = Object.entries(def.fields).map(([k, f]) => `\t${propKey(k)}: ${emitOutputField(f)},`);
			outputDecls.push(
				entries.length
					? `export const ${outName} = z.looseObject({\n${entries.join('\n')}\n});`
					: `export const ${outName} = z.looseObject({});`,
			);
		}
	}

	const inputDecls: string[] = [];
	for (const op of resolved.operations) {
		const isWrite = op.risk !== 'read';
		const fieldLines: string[] = [];
		if (isWrite) {
			commonImports.add('dryRun');
			fieldLines.push('\tdryRun,');
		}
		for (const [k, f] of Object.entries(op.spec.input.fields)) {
			fieldLines.push(`\t${propKey(k)}: ${emitInputField(f)},`);
		}
		let expr = `z.strictObject({\n${fieldLines.join('\n')}\n})`;
		for (const check of op.spec.input.checks ?? []) {
			if (check.ref === 'requireWhen') {
				const c = check as { field: string; needs: string; message: string };
				expr += `\n\t.refine((value) => value.${c.field} === undefined || value.${c.needs} !== undefined, {\n\t\tpath: [${lit(c.field)}],\n\t\tmessage: ${lit(c.message)},\n\t})`;
			} else if (check.ref === 'requireAny') {
				const c = check as { fields: string[]; message: string };
				expr += `\n\t.refine(\n\t\t(value) => (${lit(c.fields)} as const).some((key) => value[key] !== undefined),\n\t\t${lit(c.message)},\n\t)`;
			} else if (check.ref === 'noConflictWithArray') {
				const c = check as { arrayField: string; message: string };
				expr += `\n\t.refine(\n\t\t(value) => !value.${c.arrayField}?.some((key) => value[key as keyof typeof value] !== undefined),\n\t\t{ path: [${lit(c.arrayField)}], message: ${lit(c.message)} },\n\t)`;
			} else {
				runtimeImports.add('feishuSpecSchemaChecks');
				const msg =
					check.message ??
					FEISHU_SPEC_SCHEMA_CHECK_MESSAGES[check.ref as keyof typeof FEISHU_SPEC_SCHEMA_CHECK_MESSAGES];
				expr += `\n\t.refine(feishuSpecSchemaChecks.${check.ref}, ${lit(msg)})`;
			}
		}
		if (op.spec.input.defaultEmpty) expr += '\n\t.default({})';
		inputDecls.push(`export const ${op.schemaName} = ${expr};`);
	}

	const imports: string[] = ["import { z } from 'zod';"];
	if (runtimeImports.size) {
		imports.push(`import { ${[...runtimeImports].sort(cmp).join(', ')} } from '../spec-runtime';`);
	}
	if (commonImports.size) {
		imports.push(`import { ${[...commonImports].sort(cmp).join(', ')} } from './common';`);
	}

	return [GEN_HEADER + imports.join('\n'), '', outputDecls.join('\n'), '', inputDecls.join('\n\n'), ''].join('\n');
}

function generateContractFile(resolved: ResolvedDomainSpec): string {
	const metaFns = new Set<string>(['feishu']);
	let needsPreviewable = false;
	let needsUser = false;

	const entries: string[] = [];
	for (const op of resolved.operations) {
		const isWrite = op.risk !== 'read';
		if (isWrite) needsPreviewable = true;
		const riskFn = op.risk === 'read' ? 'read' : op.risk === 'write' ? 'write' : 'highRisk';
		metaFns.add(riskFn);

		let idExpr: string;
		const sortedIds = [...op.identities].sort(cmp).join(',');
		if (sortedIds === 'tenant,user') {
			metaFns.add('both');
			idExpr = 'both';
		} else if (sortedIds === 'tenant') {
			metaFns.add('bot');
			idExpr = 'bot';
		} else {
			needsUser = true;
			idExpr = 'user';
		}

		const outputExpr = isWrite ? `previewable(s.${op.spec.output})` : `s.${op.spec.output}`;
		const extras = op.catalog ? `, { catalog: ${lit(op.catalog)} }` : '';
		entries.push(
			[
				`\t${op.name}: feishu`,
				`\t\t.input(s.${op.schemaName})`,
				`\t\t.output(${outputExpr})`,
				`\t\t.meta(${riskFn}(${idExpr}, ${lit(op.spec.description)}${extras})),`,
			].join('\n'),
		);
	}

	const imports: string[] = [];
	if (needsPreviewable) imports.push("import { previewable } from '../schema/common';");
	imports.push(`import * as s from '../schema/${resolved.domain}.gen';`);
	imports.push(`import { ${[...metaFns].sort(cmp).join(', ')} } from './meta';`);

	const lines = [GEN_HEADER + imports.join('\n'), ''];
	if (needsUser) lines.push("const user = ['user'] as const;", '');
	lines.push(`export const Feishu${resolved.pascalDomain}Contract = {`, ...entries, '};', '');
	return lines.join('\n');
}

function emitBodyBuilder(
	fields: Record<string, BodyFieldSpec>,
	indent: string,
	usesTransforms: { value: boolean },
	tempCounter: { value: number },
): { preamble: string[]; expr: string } {
	const preamble: string[] = [];
	const props: string[] = [];
	const inner = `${indent}\t`;

	for (const [wireKey, spec] of Object.entries(fields)) {
		const k = propKey(wireKey);
		if (typeof spec === 'string') {
			props.push(`${inner}...(input.${spec} === undefined ? {} : { ${k}: input.${spec} }),`);
			continue;
		}
		if ('const' in spec) {
			props.push(`${inner}${k}: ${lit(spec.const)},`);
			continue;
		}
		if ('object' in spec) {
			const nested = emitBodyBuilder(spec.object, indent, usesTransforms, tempCounter);
			preamble.push(...nested.preamble);
			const varName = `_obj${tempCounter.value++}`;
			preamble.push(`${indent}const ${varName} = ${nested.expr};`);
			if (spec.omitEmpty) {
				props.push(`${inner}...(Object.keys(${varName}).length ? { ${k}: ${varName} } : {}),`);
			} else {
				props.push(`${inner}${k}: ${varName},`);
			}
			continue;
		}
		if ('from' in spec) {
			if (spec.transform) {
				usesTransforms.value = true;
				const call = `feishuSpecTransforms.${spec.transform}(input.${spec.from})`;
				if (spec.default !== undefined) {
					props.push(`${inner}${k}: input.${spec.from} === undefined ? ${lit(spec.default)} : ${call},`);
				} else {
					props.push(`${inner}...(input.${spec.from} === undefined ? {} : { ${k}: ${call} }),`);
				}
			} else if (spec.default !== undefined) {
				props.push(`${inner}${k}: input.${spec.from} ?? ${lit(spec.default)},`);
			} else if (spec.omitEmpty) {
				props.push(
					`${inner}...(input.${spec.from} !== undefined && (!Array.isArray(input.${spec.from}) || input.${spec.from}.length) ? { ${k}: input.${spec.from} } : {}),`,
				);
			} else {
				props.push(`${inner}...(input.${spec.from} === undefined ? {} : { ${k}: input.${spec.from} }),`);
			}
			continue;
		}
		if ('fromFields' in spec) {
			usesTransforms.value = true;
			const cond = spec.fromFields.map((f) => `input.${f} !== undefined`).join(' || ');
			const argObj = `{ ${spec.fromFields.map((f) => `${f}: input.${f}`).join(', ')} }`;
			const varName = `_val${tempCounter.value++}`;
			preamble.push(
				`${indent}const ${varName} = (${cond}) ? feishuSpecTransforms.${spec.transform}(${argObj}) : undefined;`,
			);
			if (spec.omitEmpty) {
				props.push(
					`${inner}...(${varName} !== undefined && (!Array.isArray(${varName}) || ${varName}.length) ? { ${k}: ${varName} } : {}),`,
				);
			} else {
				props.push(`${inner}...(${varName} === undefined ? {} : { ${k}: ${varName} }),`);
			}
			continue;
		}
		if ('args' in spec) {
			usesTransforms.value = true;
			const entries = Object.entries(spec.args);
			const cond = entries.map(([, f]) => `input.${f} !== undefined`).join(' || ');
			const argObj = `{ ${entries.map(([arg, f]) => `${propKey(arg)}: input.${f}`).join(', ')} }`;
			const varName = `_val${tempCounter.value++}`;
			preamble.push(
				`${indent}const ${varName} = (${cond}) ? feishuSpecTransforms.${spec.transform}(${argObj}) : undefined;`,
			);
			if (spec.omitEmpty) {
				props.push(
					`${inner}...(${varName} !== undefined && (!Array.isArray(${varName}) || ${varName}.length) ? { ${k}: ${varName} } : {}),`,
				);
			} else {
				props.push(`${inner}...(${varName} === undefined ? {} : { ${k}: ${varName} }),`);
			}
		}
	}

	const expr = props.length ? `{\n${props.join('\n')}\n${indent}}` : '{}';
	return { preamble, expr };
}

function generateHandlersFile(resolved: ResolvedDomainSpec): string {
	const generatedOps = resolved.operations.filter((op) => op.spec.handler !== 'custom');
	const customOps = resolved.operations.filter((op) => op.spec.handler === 'custom');
	const usesTransforms = { value: false };
	const entries: string[] = [];

	for (const op of generatedOps) {
		const pathInputs = Object.values(op.spec.request.path ?? {});
		const queryInputs = Object.values(op.effectiveQuery).flatMap((qv) =>
			typeof qv === 'string' ? [qv] : 'from' in qv ? [qv.from] : [],
		);
		const topFields = [...new Set([...pathInputs, ...queryInputs])];
		const bodySpec = op.spec.request.body;

		if (bodySpec === undefined) {
			const argExpr = topFields.length ? `{ ${topFields.map((f) => `${f}: input.${f}`).join(', ')} }` : '{}';
			entries.push(
				`\t${op.name}: (client, input, { call }) => client.${resolved.clientProperty}.${op.clientMethod}(${argExpr}, call),`,
			);
		} else if (bodySpec !== 'raw') {
			const tempCounter = { value: 0 };
			const built = emitBodyBuilder(bodySpec, '\t\t', usesTransforms, tempCounter);
			const paramsParts = [...topFields.map((f) => `${f}: input.${f}`), 'body'];
			entries.push(
				[
					`\t${op.name}(client, input, { call }) {`,
					...built.preamble,
					`\t\tconst body = ${built.expr};`,
					`\t\treturn client.${resolved.clientProperty}.${op.clientMethod}({ ${paramsParts.join(', ')} }, call);`,
					'\t},',
				].join('\n'),
			);
		}
	}

	const imports: string[] = [];
	if (usesTransforms.value) imports.push("import { feishuSpecTransforms } from '../spec-runtime';");
	imports.push("import type { FeishuHandlers } from './types';");

	const generatedKeysType = generatedOps.map((op) => lit(op.name)).join(' | ');
	const lines = [GEN_HEADER + imports.join('\n'), ''];
	if (customOps.length) {
		lines.push(
			`export type Feishu${resolved.pascalDomain}GeneratedHandlerName = ${generatedKeysType};`,
			`export type Feishu${resolved.pascalDomain}CustomHandlerName = ${customOps.map((op) => lit(op.name)).join(' | ')};`,
			'',
			`export const feishu${resolved.pascalDomain}GeneratedHandlers: FeishuHandlers<Feishu${resolved.pascalDomain}GeneratedHandlerName> = {`,
			...entries,
			'};',
			'',
		);
	} else {
		lines.push(
			`export const feishu${resolved.pascalDomain}Handlers: FeishuHandlers<${generatedKeysType}> = {`,
			...entries,
			'};',
			'',
		);
	}
	return lines.join('\n');
}

function generateCliFile(resolved: ResolvedDomainSpec): string {
	const defImports = new Set<string>();
	let usesInputError = false;
	const inputImports = new Set<string>();
	const runtimeImports = new Set<string>();
	let usesTable = false;

	const cliOps = resolved.operations.filter(
		(op): op is ResolvedOperation & { spec: OperationSpec & { cli: CliCommandSpec } } =>
			op.spec.cli !== undefined && op.spec.cli !== 'custom',
	);

	const commandEntries: string[] = [];

	for (const op of cliOps) {
		const cli = op.spec.cli;
		const optionsExprs: string[] = [];
		for (const opt of cli.options ?? []) {
			const parts = [`name: ${lit(opt.name)}`, `description: ${lit(opt.description)}`];
			if (opt.type === 'boolean') parts.push("type: 'boolean'");
			if (opt.repeatable) parts.push('repeatable: true');
			optionsExprs.push(`{ ${parts.join(', ')} }`);
		}
		if (cli.userIdType) {
			inputImports.add('feishuOptions');
			optionsExprs.push('feishuOptions.userIdType');
		}
		if (cli.pagination) {
			inputImports.add('feishuOptions');
			optionsExprs.push(`...feishuOptions.page(${cli.pagination.maxPageSize})`);
		}

		const optionByName = new Map<string, CliOptionSpec>();
		for (const opt of cli.options ?? []) optionByName.set(opt.name, opt);

		const isAsyncParser = (opt: CliOptionSpec) => {
			const p = opt.parser ?? (opt.repeatable ? 'strings' : opt.type === 'boolean' ? 'flag' : 'string');
			return p === 'textOrFile' || p === 'jsonObject' || p === 'jsonArray';
		};

		const asyncOpts = (cli.options ?? []).filter(isAsyncParser);
		const isAsync = asyncOpts.length > 0;
		const syncLines: string[] = [];
		const preCheckLines: string[] = [];
		const asyncLines: string[] = [];
		const returnEntries: string[] = [];

		if (cli.maxArgs) {
			usesInputError = true;
			syncLines.push(
				`\t\t\tif (context.args.length > ${cli.maxArgs.max}) throw new ServiceCliInputError(${lit(cli.maxArgs.message)});`,
			);
		}
		for (let i = 0; i < (cli.args ?? []).length; i++) {
			const arg = cli.args![i]!;
			const req = arg.required !== false;
			if (req) {
				inputImports.add('feishuArg');
				const rawExpr = `feishuArg(context.args, ${i}, ${lit(arg.label)})`;
				if (arg.parser === 'taskGuid') {
					runtimeImports.add('feishuTaskGuid');
					syncLines.push(`\t\t\tconst ${arg.field} = feishuTaskGuid(${rawExpr}, ${lit(arg.label)});`);
				} else if (arg.parser === 'baseRef') {
					runtimeImports.add('feishuCliBaseRef');
					syncLines.push(`\t\t\tconst ${arg.field} = feishuCliBaseRef(context, ${rawExpr}, ${lit(arg.label)});`);
				} else if (arg.parser === 'sheetRef') {
					runtimeImports.add('feishuCliSheetRef');
					syncLines.push(`\t\t\tconst ${arg.field} = feishuCliSheetRef(context, ${rawExpr}, ${lit(arg.label)});`);
				} else {
					syncLines.push(`\t\t\tconst ${arg.field} = ${rawExpr};`);
				}
			} else if (arg.parser === 'taskGuid') {
				runtimeImports.add('feishuTaskGuid');
				syncLines.push(
					`\t\t\tconst ${arg.field} = context.args[${i}]?.trim() ? feishuTaskGuid(context.args[${i}]!, ${lit(arg.label)}) : undefined;`,
				);
			} else if (arg.parser === 'baseRef') {
				runtimeImports.add('feishuCliBaseRef');
				syncLines.push(
					`\t\t\tconst ${arg.field} = context.args[${i}]?.trim() ? feishuCliBaseRef(context, context.args[${i}]!, ${lit(arg.label)}) : undefined;`,
				);
			} else if (arg.parser === 'sheetRef') {
				runtimeImports.add('feishuCliSheetRef');
				syncLines.push(
					`\t\t\tconst ${arg.field} = context.args[${i}]?.trim() ? feishuCliSheetRef(context, context.args[${i}]!, ${lit(arg.label)}) : undefined;`,
				);
			} else {
				syncLines.push(`\t\t\tconst ${arg.field} = context.args[${i}]?.trim() || undefined;`);
			}
			returnEntries.push(arg.field);
		}

		const preParsedOpts = new Set<string>();
		for (const check of cli.checks ?? []) {
			if (check.ref !== 'noConflictWithArray') continue;
			const opt = optionByName.get(check.arrayOption)!;
			preParsedOpts.add(opt.name);
			runtimeImports.add('feishuCliEnumArray');
			defImports.add('serviceCliString');
			usesInputError = true;
			const invMsg = opt.invalidMessage ? `, ${lit(opt.invalidMessage)}` : '';
			syncLines.push(
				`\t\t\tconst ${opt.field} = feishuCliEnumArray(context.options, ${lit(opt.name)}, ${lit(opt.values!)} as const${invMsg});`,
			);
			syncLines.push(
				`\t\t\tfor (const _field of ${opt.field} ?? []) {`,
				`\t\t\t\tif (serviceCliString(context.options, _field) !== undefined) throw new ServiceCliInputError(\`--\${_field} cannot be combined with --${opt.name} \${_field}\`);`,
				'\t\t\t}',
			);
			returnEntries.push(opt.field);
		}

		for (const opt of cli.options ?? []) {
			if (preParsedOpts.has(opt.name) || isAsyncParser(opt)) continue;
			const parser = opt.parser ?? (opt.repeatable ? 'strings' : opt.type === 'boolean' ? 'flag' : 'string');
			let expr: string;
			switch (parser) {
				case 'string':
					if (opt.required) {
						if (opt.missingMessage) {
							defImports.add('serviceCliString');
							usesInputError = true;
							syncLines.push(`\t\t\tconst ${opt.field} = serviceCliString(context.options, ${lit(opt.name)});`);
							syncLines.push(
								`\t\t\tif (!${opt.field}?.trim()) throw new ServiceCliInputError(${lit(opt.missingMessage)});`,
							);
							expr = '';
						} else {
							inputImports.add('feishuRequired');
							expr = `feishuRequired(context.options, ${lit(opt.name)})`;
						}
					} else {
						defImports.add('serviceCliString');
						expr = `serviceCliString(context.options, ${lit(opt.name)})`;
					}
					break;
				case 'rawString':
					defImports.add('serviceCliString');
					if (opt.required) {
						usesInputError = true;
						syncLines.push(`\t\t\tconst ${opt.field} = serviceCliString(context.options, ${lit(opt.name)});`);
						syncLines.push(
							`\t\t\tif (${opt.field} === undefined) throw new ServiceCliInputError(${lit(opt.missingMessage ?? `--${opt.name} is required`)});`,
						);
						expr = '';
					} else {
						expr = `serviceCliString(context.options, ${lit(opt.name)})`;
					}
					break;
				case 'strings':
					defImports.add('serviceCliStrings');
					if (opt.required) {
						usesInputError = true;
						syncLines.push(`\t\t\tconst ${opt.field} = serviceCliStrings(context.options, ${lit(opt.name)});`);
						syncLines.push(
							`\t\t\tif (!${opt.field}?.length) throw new ServiceCliInputError(${lit(opt.missingMessage ?? `Provide at least one --${opt.name}`)});`,
						);
						expr = '';
					} else {
						expr = `serviceCliStrings(context.options, ${lit(opt.name)})`;
					}
					break;
				case 'boolChoice':
					runtimeImports.add('feishuCliBoolChoice');
					if (opt.required) {
						usesInputError = true;
						syncLines.push(`\t\t\tconst ${opt.field} = feishuCliBoolChoice(context.options, ${lit(opt.name)});`);
						syncLines.push(
							`\t\t\tif (${opt.field} === undefined) throw new ServiceCliInputError(${lit(opt.missingMessage ?? `--${opt.name} is required`)});`,
						);
						expr = '';
					} else {
						expr = `feishuCliBoolChoice(context.options, ${lit(opt.name)})`;
					}
					break;
				case 'flag':
					inputImports.add('feishuFlag');
					expr = `feishuFlag(context.options, ${lit(opt.name)})`;
					break;
				case 'integer':
					inputImports.add('feishuInteger');
					if (opt.required) {
						usesInputError = true;
						syncLines.push(
							`\t\t\tconst ${opt.field} = feishuInteger(context.options, ${lit(opt.name)}, ${opt.min ?? 0}, ${opt.max ?? Number.MAX_SAFE_INTEGER});`,
						);
						syncLines.push(
							`\t\t\tif (${opt.field} === undefined) throw new ServiceCliInputError(${lit(opt.missingMessage ?? `--${opt.name} is required`)});`,
						);
						expr = '';
					} else {
						expr = `feishuInteger(context.options, ${lit(opt.name)}, ${opt.min ?? 0}, ${opt.max ?? Number.MAX_SAFE_INTEGER})`;
					}
					break;
				case 'enum':
					inputImports.add('feishuEnum');
					if (opt.required) {
						usesInputError = true;
						syncLines.push(
							`\t\t\tconst ${opt.field} = feishuEnum(context.options, ${lit(opt.name)}, ${lit(opt.values!)} as const);`,
						);
						syncLines.push(
							`\t\t\tif (${opt.field} === undefined) throw new ServiceCliInputError(${lit(opt.missingMessage ?? `--${opt.name} is required`)});`,
						);
						expr = '';
					} else {
						expr = `feishuEnum(context.options, ${lit(opt.name)}, ${lit(opt.values!)} as const)`;
					}
					break;
				case 'folderRef':
					runtimeImports.add('feishuCliFolderRef');
					if (opt.required) {
						usesInputError = true;
						syncLines.push(`\t\t\tconst ${opt.field} = feishuCliFolderRef(context, ${lit(opt.name)});`);
						syncLines.push(
							`\t\t\tif (${opt.field} === undefined) throw new ServiceCliInputError(${lit(opt.missingMessage ?? `--${opt.name} is required`)});`,
						);
						expr = '';
					} else {
						expr = `feishuCliFolderRef(context, ${lit(opt.name)})`;
					}
					break;
				case 'enumArray':
					runtimeImports.add('feishuCliEnumArray');
					expr = `feishuCliEnumArray(context.options, ${lit(opt.name)}, ${lit(opt.values!)} as const${opt.invalidMessage ? `, ${lit(opt.invalidMessage)}` : ''})`;
					break;
				case 'taskGuid':
					defImports.add('serviceCliString');
					runtimeImports.add('feishuTaskGuid');
					syncLines.push(`\t\t\tconst _raw_${opt.field} = serviceCliString(context.options, ${lit(opt.name)});`);
					if (opt.required) {
						usesInputError = true;
						syncLines.push(
							`\t\t\tif (!_raw_${opt.field}?.trim()) throw new ServiceCliInputError(${lit(opt.missingMessage ?? `--${opt.name} is required`)});`,
						);
						expr = `feishuTaskGuid(_raw_${opt.field}, ${lit(opt.label ?? opt.name)})`;
					} else {
						expr = `_raw_${opt.field} === undefined ? undefined : feishuTaskGuid(_raw_${opt.field}, ${lit(opt.label ?? opt.name)})`;
					}
					break;
				case 'taskTime':
					runtimeImports.add('feishuCliTaskTime');
					expr = `feishuCliTaskTime(context.options, ${lit(opt.name)})`;
					break;
				case 'reminderMinutes':
					runtimeImports.add('feishuReminderMinutes');
					expr = `feishuReminderMinutes(context.options, ${lit(opt.name)})`;
					break;
				default:
					throw new FeishuSpecError(`Unsupported sync CLI parser "${parser}"`);
			}
			if (expr) syncLines.push(`\t\t\tconst ${opt.field} = ${expr};`);
			returnEntries.push(opt.field);
		}

		for (const opt of asyncOpts) {
			defImports.add('serviceCliString');
			syncLines.push(`\t\t\tconst _raw_${opt.field} = serviceCliString(context.options, ${lit(opt.name)});`);
			if (opt.required) {
				usesInputError = true;
				syncLines.push(
					`\t\t\tif (_raw_${opt.field} === undefined) throw new ServiceCliInputError(${lit(opt.missingMessage ?? `--${opt.name} is required`)});`,
				);
			}
		}

		for (const check of cli.checks ?? []) {
			if (check.ref === 'noConflictWithArray') continue;
			if (check.ref === 'requireWhen') {
				const opt = optionByName.get(check.option)!;
				const needsOpt = optionByName.get(check.needs)!;
				const leftVar = isAsyncParser(opt) ? `_raw_${opt.field}` : opt.field;
				const rightVar = isAsyncParser(needsOpt) ? `_raw_${needsOpt.field}` : needsOpt.field;
				usesInputError = true;
				preCheckLines.push(
					`\t\t\tif (${leftVar} !== undefined && ${rightVar} === undefined) throw new ServiceCliInputError(${lit(check.message ?? `--${check.option} requires --${check.needs}`)});`,
				);
			} else if (check.ref === 'requireAny') {
				const vars = [
					...(check.includeArgs ?? []),
					...check.options.map((n) => {
						const o = optionByName.get(n)!;
						return isAsyncParser(o) ? `_raw_${o.field}` : o.field;
					}),
				];
				const defaultMsg = `Provide at least one ${check.options.map((n) => `--${n}`).join(' or ')}`;
				usesInputError = true;
				preCheckLines.push(
					`\t\t\tif (${vars.map((v) => `${v} === undefined`).join(' && ')}) throw new ServiceCliInputError(${lit(check.message ?? defaultMsg)});`,
				);
			}
		}

		for (const opt of asyncOpts) {
			const parser = opt.parser!;
			if (parser === 'textOrFile') {
				inputImports.add('feishuReadText');
				const label = opt.label ?? `Feishu ${opt.name}`;
				const maxBytes = opt.maxBytes ?? 16 * 1024;
				if (opt.required) {
					asyncLines.push(
						`\t\t\tconst ${opt.field} = await feishuReadText(context, _raw_${opt.field}, ${lit(label)}, ${maxBytes});`,
					);
				} else {
					asyncLines.push(
						`\t\t\tconst ${opt.field} = _raw_${opt.field} === undefined ? undefined : await feishuReadText(context, _raw_${opt.field}, ${lit(label)}, ${maxBytes});`,
					);
				}
			} else if (parser === 'jsonObject') {
				runtimeImports.add('feishuCliJsonObject');
				const maxBytes = opt.maxBytes ?? 1024 * 1024;
				const readCall = `await feishuCliJsonObject(context, _raw_${opt.field}, ${lit(opt.name)}, ${maxBytes})`;
				if (opt.required) {
					asyncLines.push(`\t\t\tconst ${opt.field} = ${readCall};`);
				} else {
					asyncLines.push(`\t\t\tconst ${opt.field} = _raw_${opt.field} === undefined ? undefined : ${readCall};`);
				}
			} else if (parser === 'jsonArray') {
				runtimeImports.add('feishuCliJsonArray');
				const maxBytes = opt.maxBytes ?? 1024 * 1024;
				const readCall = `await feishuCliJsonArray(context, _raw_${opt.field}, ${lit(opt.name)}, ${maxBytes})`;
				if (opt.required) {
					asyncLines.push(`\t\t\tconst ${opt.field} = (${readCall}) as never;`);
				} else {
					asyncLines.push(
						`\t\t\tconst ${opt.field} = _raw_${opt.field} === undefined ? undefined : (${readCall}) as never;`,
					);
				}
			}
			returnEntries.push(opt.field);
		}

		if (cli.userIdType) {
			inputImports.add('feishuUserIdType');
			returnEntries.push('userIdType: feishuUserIdType(context.options)');
		}
		if (cli.pagination) {
			inputImports.add('feishuPageInput');
			returnEntries.push(`...feishuPageInput(context.options, ${cli.pagination.maxPageSize})`);
		}

		const specLines: string[] = [];
		if (cli.pagination) {
			specLines.push(
				cli.pagination.itemsKey
					? `\t\tpagination: { itemsKey: ${lit(cli.pagination.itemsKey)} },`
					: '\t\tpagination: {},',
			);
		}
		specLines.push(`\t\tgroup: ${lit(cli.group)},`);
		specLines.push(`\t\tname: ${lit(cli.name)},`);
		if (cli.argument) specLines.push(`\t\targument: ${lit(cli.argument)},`);
		if (cli.arguments) specLines.push(`\t\targuments: ${lit(cli.arguments)},`);
		specLines.push(`\t\tdescription: ${lit(cli.description)},`);
		if (cli.examples?.length) {
			const exLines = cli.examples.map((ex) =>
				ex.description
					? `\t\t\t{ command: ${lit(ex.command)}, description: ${lit(ex.description)} },`
					: `\t\t\t{ command: ${lit(ex.command)} },`,
			);
			specLines.push('\t\texamples: [', ...exLines, '\t\t],');
		}
		if (optionsExprs.length) {
			specLines.push('\t\toptions: [', ...optionsExprs.map((o) => `\t\t\t${o},`), '\t\t],');
		}
		if (cli.table) {
			usesTable = true;
			specLines.push(`\t\ttable: feishuCliTable(${lit(cli.table)}),`);
		}

		const body = [...syncLines, ...preCheckLines, ...asyncLines];
		if (body.length) {
			specLines.push(
				`\t\t${isAsync ? 'async ' : ''}input(context) {`,
				...body,
				`\t\t\treturn { ${returnEntries.join(', ')} };`,
				'\t\t},',
			);
		} else {
			specLines.push(`\t\tinput: (context) => ({ ${returnEntries.join(', ')} }),`);
		}

		commandEntries.push(`\t${op.name}: feishuCommand(${lit(op.name)}, {\n${specLines.join('\n')}\n\t}),`);
	}

	const imports: string[] = [];
	const customCommands = resolved.spec.customCommands ?? [];
	if (customCommands.length) {
		defImports.add('type ServiceCliOperation');
	}
	if (defImports.size) {
		imports.push(`import { ${[...defImports].sort(cmp).join(', ')} } from '../../cli/ServiceCliDefinition';`);
	}
	if (usesInputError) {
		imports.push("import { ServiceCliInputError } from '../../cli/ServiceCliInputError';");
	}
	if (customCommands.length) {
		imports.push("import type { IFeishuService } from '../IFeishuService';");
	}
	if (runtimeImports.size) {
		imports.push(`import { ${[...runtimeImports].sort(cmp).join(', ')} } from './spec-runtime';`);
	}
	imports.push("import { feishuCommand } from './command';");
	if (inputImports.size) {
		imports.push(`import { ${[...inputImports].sort(cmp).join(', ')} } from './input';`);
	}
	if (usesTable) {
		imports.push("import { feishuCliTable } from './output';");
	}

	const lines = [
		GEN_HEADER + imports.join('\n'),
		'',
		`export const feishu${resolved.pascalDomain}GeneratedCommands = {`,
		...commandEntries,
		'};',
		'',
	];

	const order = resolved.spec.cliOrder ?? cliOps.map((op) => op.name);
	if (customCommands.length) {
		const customType = customCommands.map((name) => `\t${name}: ServiceCliOperation<IFeishuService>;`).join('\n');
		const listEntries = order.map((entry) =>
			entry.startsWith('custom:')
				? `\t\tcustom.${entry.slice('custom:'.length)},`
				: `\t\tfeishu${resolved.pascalDomain}GeneratedCommands.${entry},`,
		);
		lines.push(
			`export function createFeishu${resolved.pascalDomain}Commands(custom: {\n${customType}\n}): ServiceCliOperation<IFeishuService>[] {`,
			'\treturn [',
			...listEntries,
			'\t];',
			'}',
			'',
		);
	} else {
		const listEntries = order.map((entry) => `\tfeishu${resolved.pascalDomain}GeneratedCommands.${entry},`);
		lines.push(`export const feishu${resolved.pascalDomain}Commands = [`, ...listEntries, '];', '');
	}

	return lines.join('\n');
}

/** Generate all 5 domain files for a validated spec. */
export function generateDomainFiles(resolved: ResolvedDomainSpec): Map<string, string> {
	const files = new Map<string, string>();
	files.set(`packages/wener-client/src/feishu/server/${resolved.domain}.gen.ts`, generateClientFile(resolved));
	files.set(`packages/wener-common/src/service/feishu/schema/${resolved.domain}.gen.ts`, generateSchemaFile(resolved));
	files.set(
		`packages/wener-common/src/service/feishu/contract/${resolved.domain}.gen.ts`,
		generateContractFile(resolved),
	);
	files.set(
		`packages/wener-common/src/service/feishu/handlers/${resolved.domain}.gen.ts`,
		generateHandlersFile(resolved),
	);
	files.set(`packages/wener-common/src/service/feishu/cli/${resolved.domain}.gen.ts`, generateCliFile(resolved));
	return files;
}

function generateMetaFile(specs: readonly ResolvedDomainSpec[]): string {
	const stricterLines: string[] = [];
	const uncataloguedAuthLines: string[] = [];
	const uncataloguedScopeLines: string[] = [];
	const userScopes: string[] = [];
	const seenUserScopes = new Set<string>();

	for (const resolved of specs) {
		for (const s of resolved.spec.userScopes ?? []) {
			if (!seenUserScopes.has(s.scope)) {
				seenUserScopes.add(s.scope);
				userScopes.push(s.scope);
			}
		}
		for (const op of resolved.operations) {
			if (op.catalogRisk) {
				stricterLines.push(
					`\t${op.name}: { catalog: ${lit(op.catalogRisk)}, risk: ${lit(op.risk)}, reason: ${lit(op.riskOverrideReason ?? '')} },`,
				);
			}
			if (!op.catalog) {
				uncataloguedAuthLines.push(
					`\t${op.name}: { risk: ${lit(op.risk)}, identities: ${lit([...op.identities].sort(cmp))} },`,
				);
				if (op.uncataloguedScopes?.length) {
					uncataloguedScopeLines.push(`\t${op.name}: ${lit(op.uncataloguedScopes)},`);
				}
			}
		}
	}

	return [
		GEN_HEADER + "import type { FeishuIdentity } from '../auth';",
		"import type { FeishuRisk } from '../contract/meta';",
		'',
		'/** Stricter-than-catalog risk overrides declared in `specs/*.json`, consumed by `contract/catalog.test.ts`. */',
		'export const FeishuSpecStricterThanCatalog: Record<string, { catalog: FeishuRisk; risk: FeishuRisk; reason: string }> = {',
		...stricterLines,
		'};',
		'',
		'/** Risk and identities of uncatalogued operations declared in `specs/*.json`, consumed by `contract/catalog.test.ts`. */',
		'export const FeishuSpecUncataloguedAuth: Record<string, { risk: FeishuRisk; identities: readonly FeishuIdentity[] }> = {',
		...uncataloguedAuthLines,
		'};',
		'',
		'/** User scope requirements of uncatalogued operations declared in `specs/*.json`, consumed by `scopes.test.ts`. */',
		'export const FeishuSpecUncataloguedScopes: Record<string, readonly (readonly string[])[]> = {',
		...uncataloguedScopeLines,
		'};',
		'',
		'/** Extra user OAuth scopes declared in `specs/*.json` for `auth login --recommend`, consumed by `scopes.ts`. */',
		`export const FeishuSpecUserScopes: readonly string[] = [${userScopes.map(lit).join(', ')}];`,
		'',
	].join('\n');
}

/** Validate cross-domain uniqueness and generate all files for a sorted list of specs. */
export function generateAllSpecs(specs: readonly ResolvedDomainSpec[]): Map<string, string> {
	const sorted = [...specs].sort((a, b) => cmp(a.domain, b.domain));
	const seenOps = new Set<string>();
	const seenCatalogIds = new Set<string>();
	const files = new Map<string, string>();

	for (const resolved of sorted) {
		for (const op of resolved.operations) {
			if (seenOps.has(op.name)) {
				throw new FeishuSpecError(`Duplicate operation "${op.name}" across domain specs`);
			}
			seenOps.add(op.name);
			if (op.catalog) {
				if (seenCatalogIds.has(op.catalog)) {
					throw new FeishuSpecError(`Duplicate catalog id "${op.catalog}" across domain specs`);
				}
				seenCatalogIds.add(op.catalog);
			}
		}
		for (const [filePath, content] of generateDomainFiles(resolved)) {
			files.set(filePath, content);
		}
	}

	files.set('packages/wener-common/src/service/feishu/specs/meta.gen.ts', generateMetaFile(sorted));
	return files;
}
