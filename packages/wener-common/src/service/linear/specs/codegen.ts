import { z } from 'zod/v4';
import { LinearCliOutputColumns } from '../cli/output';
import { LINEAR_SPEC_CLI_PARSERS } from '../cli/spec-runtime';
import {
	LINEAR_SPEC_FIELD_REFS,
	LINEAR_SPEC_FRAGMENTS,
	LINEAR_SPEC_INPUT_REFS,
	LINEAR_SPEC_OUTPUT_REFS,
	LINEAR_SPEC_VARIABLE_BUILDERS,
} from '../spec-runtime';

/**
 * Pure, browser-safe meta-schema, semantic validator, SDL snapshot extractor, and 5-layer code emitter
 * for JSON-driven Linear GraphQL domain specs.
 * Consumed by `packages/wener-common/scripts/generate-linear-spec.ts` and `specs/codegen.test.ts`.
 */

export class LinearSpecError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'LinearSpecError';
	}
}

export const LINEAR_SPEC_HEADER =
	'// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.\n' +
	'// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write\n';

export const LINEAR_SPEC_TARGET_DIRS = [
	'packages/wener-client/src/linear/operations',
	'packages/wener-common/src/service/linear/schema',
	'packages/wener-common/src/service/linear/contract',
	'packages/wener-common/src/service/linear/handlers',
	'packages/wener-common/src/service/linear/cli',
	'packages/wener-common/src/service/linear/specs',
] as const;

const RISK_LEVELS = ['read', 'write', 'high-risk-write'] as const;
export type LinearSpecRisk = (typeof RISK_LEVELS)[number];

const KNOWN_INPUT_REFS = new Set<string>(LINEAR_SPEC_INPUT_REFS);
const KNOWN_FIELD_REFS = new Set<string>(LINEAR_SPEC_FIELD_REFS);
const KNOWN_OUTPUT_REFS = new Set<string>(LINEAR_SPEC_OUTPUT_REFS);
const KNOWN_VARIABLE_BUILDERS = new Set<string>(LINEAR_SPEC_VARIABLE_BUILDERS);
const KNOWN_FRAGMENTS = new Set<string>(LINEAR_SPEC_FRAGMENTS);
const KNOWN_CLI_PARSERS = new Set<string>(LINEAR_SPEC_CLI_PARSERS);
const KNOWN_CLI_TABLES = new Set<string>(Object.keys(LinearCliOutputColumns));

const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Global, host, and declarative-command reserved CLI option names that domain specs must never shadow.
 * Note: `version` is intentionally kept available for subcommand flags (e.g. `release create --version`)
 * because woctl only intercepts `--version` when `argv.length === 1` (consistent with Feishu).
 */
export const LINEAR_RESERVED_CLI_OPTIONS: ReadonlySet<string> = new Set([
	'json',
	'compact',
	'no-compact',
	'output',
	'output-file',
	'format',
	'quiet',
	'verbose',
	'log-level',
	'config',
	'context',
	'service',
	'list-services',
	'yes',
	'confirm-high-risk',
	'dry-run',
	'redact',
	'page-all',
	'page-limit',
	'help',
]);
const IdentifierSchema = z
	.string()
	.regex(/^[a-zA-Z][a-zA-Z0-9]*$/u)
	.refine((value) => !RESERVED_KEYS.has(value), 'disallowed identifier');
const DomainNameSchema = z.string().regex(/^[a-z][a-z0-9-]*$/u);
const KebabSchema = z.string().regex(/^[a-z][a-z0-9-]*$/u);
const GqlOperationNameSchema = z.string().regex(/^[A-Z][a-zA-Z0-9]*$/u);
const GqlFieldNameSchema = z
	.string()
	.regex(/^[a-z][a-zA-Z0-9_]*$/u)
	.refine((value) => !RESERVED_KEYS.has(value), 'disallowed field name');
const GqlTypeSchema = z.string().regex(/^[A-Za-z_][A-Za-z0-9_[\]!]*$/u);
const GqlVarRefSchema = z.string().regex(/^\$[a-zA-Z_][a-zA-Z0-9_]*$/u);
const GqlConstArgSchema = z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/u);
const UnwrapPathSchema = z.string().regex(/^(?:\.|[a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)$/u);

const TOP_LEVEL_GQL_KEYWORDS = new Set(['query', 'mutation', 'subscription', 'fragment']);

/**
 * Lexically scan a GraphQL selection set (stripping `#` comments and string literals):
 * - rejects disallowed template/escape characters
 * - tracks `{`/`}` and `(`/`)` nesting depths: depth must never drop below 0 and must end at 0
 * - rejects top-level `query`/`mutation`/`subscription`/`fragment` keywords
 * - when `declaredVariables` is provided, rejects any `$var` not declared in `graphql.variables`
 */
export function validateGraphqlSelection(
	selection: string,
	declaredVariables?: ReadonlySet<string>,
	opName?: string,
): void {
	const prefix = opName ? `Operation "${opName}" graphql.selection` : 'graphql.selection';
	if (
		!selection ||
		/[`\\]/u.test(selection) ||
		selection.includes('${') ||
		selection.includes('*/') ||
		!/^[a-zA-Z0-9_$\s{}():.,#"-]+$/u.test(selection)
	) {
		throw new LinearSpecError(`${prefix} contains disallowed characters`);
	}
	let braceDepth = 0;
	let parenDepth = 0;
	let i = 0;
	while (i < selection.length) {
		const ch = selection[i]!;
		// Skip `#` line comments.
		if (ch === '#') {
			while (i < selection.length && selection[i] !== '\n') i++;
			continue;
		}
		// Skip block (`"""..."""`) and single-line (`"..."`) string literals.
		if (ch === '"') {
			if (selection.startsWith('"""', i)) {
				const end = selection.indexOf('"""', i + 3);
				if (end === -1) throw new LinearSpecError(`${prefix} has an unterminated block string`);
				i = end + 3;
			} else {
				const end = selection.indexOf('"', i + 1);
				if (end === -1 || selection.slice(i + 1, end).includes('\n')) {
					throw new LinearSpecError(`${prefix} has an unterminated string literal`);
				}
				i = end + 1;
			}
			continue;
		}
		if (ch === '{') {
			braceDepth += 1;
			i++;
			continue;
		}
		if (ch === '}') {
			braceDepth -= 1;
			if (braceDepth < 0) {
				throw new LinearSpecError(`${prefix} has an unmatched closing brace "}" that would escape the root field`);
			}
			i++;
			continue;
		}
		if (ch === '(') {
			parenDepth += 1;
			i++;
			continue;
		}
		if (ch === ')') {
			parenDepth -= 1;
			if (parenDepth < 0) {
				throw new LinearSpecError(`${prefix} has an unmatched closing parenthesis ")"`);
			}
			i++;
			continue;
		}
		if (ch === '$') {
			const match = /^\$([a-zA-Z_][a-zA-Z0-9_]*)/u.exec(selection.slice(i));
			if (!match) {
				throw new LinearSpecError(`${prefix} contains an invalid variable reference`);
			}
			const varName = match[1]!;
			if (declaredVariables && !declaredVariables.has(varName)) {
				throw new LinearSpecError(`${prefix} references undeclared variable "$${varName}"`);
			}
			i += match[0].length;
			continue;
		}
		if (/[a-zA-Z_]/u.test(ch)) {
			const match = /^([a-zA-Z_][a-zA-Z0-9_]*)/u.exec(selection.slice(i));
			const word = match![1]!;
			if (braceDepth === 0 && parenDepth === 0 && TOP_LEVEL_GQL_KEYWORDS.has(word)) {
				throw new LinearSpecError(`${prefix} must not contain top-level GraphQL keyword "${word}"`);
			}
			i += word.length;
			continue;
		}
		i++;
	}
	if (braceDepth !== 0) {
		throw new LinearSpecError(`${prefix} has unbalanced braces`);
	}
	if (parenDepth !== 0) {
		throw new LinearSpecError(`${prefix} has unbalanced parentheses`);
	}
}

/** Reject backticks, template interpolations, comment terminators, backslashes, unbalanced brackets, and top-level keywords. */
const GqlSelectionSchema = z
	.string()
	.min(1)
	.superRefine((value, ctx) => {
		try {
			validateGraphqlSelection(value);
		} catch (error) {
			ctx.addIssue({
				code: 'custom',
				message: error instanceof Error ? error.message : 'graphql.selection is invalid',
			});
		}
	});

const GqlSpecSchema = z.strictObject({
	kind: z.enum(['query', 'mutation']),
	operationName: GqlOperationNameSchema,
	rootField: GqlFieldNameSchema,
	variables: z.record(GqlFieldNameSchema, GqlTypeSchema).optional(),
	args: z.record(GqlFieldNameSchema, GqlVarRefSchema).optional(),
	extraArgs: z.record(GqlFieldNameSchema, GqlConstArgSchema).optional(),
	scalar: z.boolean().optional(),
	selection: GqlSelectionSchema.optional(),
	unwrap: z.strictObject({
		path: UnwrapPathSchema,
		requireSuccess: z.boolean().optional(),
	}),
	variablesBuilder: z.string().min(1),
});

const InlineInputFieldSchema = z.union([
	z.strictObject({
		ref: z.string().min(1),
		required: z.boolean().optional(),
		nullish: z.boolean().optional(),
		description: z.string().min(1).optional(),
	}),
	z.strictObject({
		type: z.literal('string'),
		trim: z.boolean().optional(),
		min: z.number().int().min(0).optional(),
		max: z.number().int().min(1).optional(),
		required: z.boolean().optional(),
		nullish: z.boolean().optional(),
		description: z.string().min(1).optional(),
	}),
	z.strictObject({
		type: z.enum(['integer', 'number']),
		min: z.number().optional(),
		max: z.number().optional(),
		required: z.boolean().optional(),
		nullish: z.boolean().optional(),
		description: z.string().min(1).optional(),
	}),
	z.strictObject({
		type: z.literal('boolean'),
		required: z.boolean().optional(),
		default: z.boolean().optional(),
		description: z.string().min(1).optional(),
	}),
	z.strictObject({
		type: z.literal('stringArray'),
		minItemLength: z.number().int().min(1).optional(),
		max: z.number().int().min(1).optional(),
		required: z.boolean().optional(),
		description: z.string().min(1).optional(),
	}),
]);

const InputSpecSchema = z.union([
	z.strictObject({
		ref: z.string().min(1),
		defaultEmpty: z.boolean().optional(),
		defaultPage: z.boolean().optional(),
		requireChangeExcluding: z.array(IdentifierSchema).min(1).optional(),
	}),
	z.strictObject({
		fields: z.record(IdentifierSchema, InlineInputFieldSchema),
		defaultEmpty: z.boolean().optional(),
		requireChangeExcluding: z.array(IdentifierSchema).min(1).optional(),
	}),
]);

const OutputFieldSchema = z.union([
	z.enum(['string', 'number', 'integer', 'boolean', 'unknown']),
	z.strictObject({
		ref: IdentifierSchema,
		nullish: z.boolean().optional(),
		optional: z.boolean().optional(),
	}),
]);

const OutputDefSchema = z.union([
	z.strictObject({
		fields: z.record(IdentifierSchema, OutputFieldSchema),
	}),
	z.strictObject({
		connectionOf: IdentifierSchema,
	}),
]);

const CliArgSchema = z.strictObject({
	field: IdentifierSchema,
	label: z.string().min(1),
	parser: z.enum(['string', 'textOrFile']).optional(),
	required: z.boolean().optional(),
});

const CliOptionSchema = z.strictObject({
	name: KebabSchema,
	field: IdentifierSchema,
	description: z.string().min(1),
	parser: z.string().min(1).optional(),
	type: z.literal('boolean').optional(),
	repeatable: z.boolean().optional(),
	required: z.boolean().optional(),
	min: z.number().int().optional(),
	max: z.number().int().optional(),
	label: z.string().min(1).optional(),
	/** Declares a `--clear-<name>` flag that sets `field` to `null` and conflicts with `--<name>`. */
	clearOption: KebabSchema.optional(),
	clearDescription: z.string().min(1).optional(),
});

const CliExampleSchema = z.strictObject({
	command: z.string().min(1),
	description: z.string().min(1).optional(),
});

const CliSpecSchema = z.strictObject({
	group: z
		.string()
		.regex(/^[a-z][a-z0-9-]*(?: [a-z][a-z0-9-]*)*$/u)
		.optional(),
	name: KebabSchema,
	aliases: z.array(KebabSchema).min(1).optional(),
	description: z.string().min(1),
	argument: z.string().min(1).optional(),
	arguments: z.string().min(1).optional(),
	examples: z.array(CliExampleSchema).min(1).optional(),
	table: z.string().min(1).optional(),
	pagination: z.boolean().optional(),
	includeArchived: z.boolean().optional(),
	args: z.array(CliArgSchema).optional(),
	options: z.array(CliOptionSchema).optional(),
});

const OperationSpecSchema = z.strictObject({
	name: IdentifierSchema,
	description: z.string().min(1),
	risk: z.enum(RISK_LEVELS),
	riskOverrideReason: z.string().trim().min(10, 'riskOverrideReason must be at least 10 characters').optional(),
	destructiveHint: z.boolean().optional(),
	adapterOptionsOnly: z.boolean().optional(),
	graphql: GqlSpecSchema,
	input: InputSpecSchema,
	output: IdentifierSchema,
	cli: CliSpecSchema.optional(),
});

const DomainSpecSchema = z.strictObject({
	domain: DomainNameSchema,
	description: z.string().min(1),
	outputs: z.record(IdentifierSchema, OutputDefSchema).optional(),
	operations: z.array(OperationSpecSchema).min(1),
});

export type LinearDomainSpec = z.output<typeof DomainSpecSchema>;
export type LinearOperationSpec = z.output<typeof OperationSpecSchema>;

export const LinearSchemaSnapshotSchema = z.strictObject({
	meta: z
		.strictObject({
			source: z.string().min(1),
			sha256: z.string().regex(/^[a-f0-9]{64}$/u),
		})
		.optional(),
	query: z.record(z.string().min(1), z.array(z.string().min(1))),
	mutation: z.record(z.string().min(1), z.array(z.string().min(1))),
});

export type LinearSchemaSnapshot = z.output<typeof LinearSchemaSnapshotSchema>;

const STRICT_HIGH_RISK_PATTERN = /(?:delete|(?<!un)archive|retire|batch)/iu;
const UNARCHIVE_PATTERN = /unarchive/iu;

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Extract Query and Mutation root field names and argument names from a GraphQL SDL file. */
export function extractLinearSchemaSnapshot(sdl: string): LinearSchemaSnapshot {
	const extractBlock = (typeName: 'Query' | 'Mutation'): Record<string, string[]> => {
		const match = new RegExp(`^type ${typeName}\\b[^\\{]*\\{([\\s\\S]*?)^\\}`, 'm').exec(sdl);
		if (!match) throw new LinearSpecError(`GraphQL SDL is missing "type ${typeName}"`);
		const body = match[1]!
			.replace(/"""[\s\S]*?"""/gu, '')
			.replace(/"[^"\\]*(?:\\.[^"\\]*)*"/gu, '""')
			.replace(/#[^\n]*/gu, '');
		const fields: Record<string, string[]> = {};
		let i = 0;
		while (i < body.length) {
			while (i < body.length && /\s/u.test(body[i]!)) i++;
			if (i >= body.length) break;
			const nameMatch = /^([A-Za-z_][A-Za-z0-9_]*)/u.exec(body.slice(i));
			if (!nameMatch) {
				i++;
				continue;
			}
			const fieldName = nameMatch[1]!;
			i += fieldName.length;
			while (i < body.length && /\s/u.test(body[i]!)) i++;
			const args: string[] = [];
			if (body[i] === '(') {
				let depth = 0;
				const start = i + 1;
				while (i < body.length) {
					if (body[i] === '(') depth++;
					else if (body[i] === ')') {
						depth--;
						if (depth === 0) break;
					}
					i++;
				}
				const argsBody = body.slice(start, i);
				i++;
				let d = 0;
				let cur = '';
				const flush = () => {
					const am = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:/u.exec(cur);
					if (am) args.push(am[1]!);
					cur = '';
				};
				for (const ch of argsBody) {
					if (ch === '(' || ch === '[' || ch === '{') d++;
					else if (ch === ')' || ch === ']' || ch === '}') d--;
					if ((ch === ',' || ch === '\n') && d === 0) flush();
					else cur += ch;
				}
				flush();
			}
			let d = 0;
			while (i < body.length) {
				const ch = body[i]!;
				if (ch === '(' || ch === '[' || ch === '{') d++;
				else if (ch === ')' || ch === ']' || ch === '}') d--;
				else if (ch === '\n' && d === 0) {
					i++;
					break;
				}
				i++;
			}
			fields[fieldName] = [...new Set(args)].sort(cmp);
		}
		return Object.fromEntries(Object.entries(fields).sort(([a], [b]) => cmp(a, b)));
	};
	return {
		query: extractBlock('Query'),
		mutation: extractBlock('Mutation'),
	};
}

function assertNoOwnProtoKeys(value: unknown, path = 'root'): void {
	if (value === null || typeof value !== 'object') return;
	if (Array.isArray(value)) {
		for (let i = 0; i < value.length; i++) assertNoOwnProtoKeys(value[i], `${path}[${i}]`);
		return;
	}
	if (Object.hasOwn(value, '__proto__')) {
		throw new LinearSpecError(`Invalid Linear spec (${path}): own "__proto__" key is forbidden`);
	}
	for (const [key, child] of Object.entries(value)) {
		assertNoOwnProtoKeys(child, `${path}.${key}`);
	}
}

/** Validate a single domain spec against meta-schema, risk invariants, registries, and SDL snapshot. */
export function validateLinearDomainSpec(raw: unknown, snapshot: LinearSchemaSnapshot): LinearDomainSpec {
	assertNoOwnProtoKeys(raw);
	const parsed = DomainSpecSchema.safeParse(raw);
	if (!parsed.success) {
		const issue = parsed.error.issues[0];
		throw new LinearSpecError(`Invalid Linear spec (${issue?.path.join('.') || 'root'}): ${issue?.message}`);
	}
	const spec = parsed.data;
	const localOutputs = new Set<string>(Object.keys(spec.outputs ?? {}));
	for (const [outputName, def] of Object.entries(spec.outputs ?? {})) {
		if ('connectionOf' in def) {
			if (!KNOWN_OUTPUT_REFS.has(def.connectionOf) && !localOutputs.has(def.connectionOf)) {
				throw new LinearSpecError(`Output "${outputName}" references unknown connectionOf "${def.connectionOf}"`);
			}
		} else {
			for (const [field, fdef] of Object.entries(def.fields)) {
				if (typeof fdef !== 'string' && !KNOWN_OUTPUT_REFS.has(fdef.ref) && !localOutputs.has(fdef.ref)) {
					throw new LinearSpecError(`Output "${outputName}.${field}" references unknown output ref "${fdef.ref}"`);
				}
			}
		}
	}
	const seenOps = new Set<string>();

	for (const op of spec.operations) {
		if (seenOps.has(op.name)) throw new LinearSpecError(`Duplicate operation "${op.name}" in domain "${spec.domain}"`);
		seenOps.add(op.name);

		// Security invariant 1: mutations can never be marked `read`.
		if (op.graphql.kind === 'mutation' && op.risk === 'read') {
			throw new LinearSpecError(`Mutation "${op.name}" must not declare risk "read"`);
		}

		// Security invariant 2: destructive/batch/archive mutations require `high-risk-write`.
		if (op.graphql.kind === 'mutation') {
			const targets = `${op.name} ${op.graphql.rootField} ${op.graphql.operationName}`;
			const isStrictHighRisk = STRICT_HIGH_RISK_PATTERN.test(targets);
			const isUnarchive = UNARCHIVE_PATTERN.test(targets);
			if (isStrictHighRisk && op.risk !== 'high-risk-write') {
				throw new LinearSpecError(
					`Mutation "${op.name}" (${op.graphql.rootField}) matches delete/archive/retire/batch and must keep risk "high-risk-write"`,
				);
			}
			if (!isStrictHighRisk && isUnarchive && op.risk !== 'high-risk-write' && !op.riskOverrideReason) {
				throw new LinearSpecError(
					`Mutation "${op.name}" (${op.graphql.rootField}) requires risk "high-risk-write" or a >=10-char riskOverrideReason`,
				);
			}
		}

		// Security invariant 3: verify rootField exists in SDL snapshot with matching query/mutation kind and arg names.
		const bucket = snapshot[op.graphql.kind];
		if (!Object.hasOwn(bucket, op.graphql.rootField)) {
			const otherKind = op.graphql.kind === 'query' ? 'mutation' : 'query';
			const hint = Object.hasOwn(snapshot[otherKind], op.graphql.rootField)
				? ` (exists on ${otherKind}, not ${op.graphql.kind})`
				: '';
			throw new LinearSpecError(
				`Operation "${op.name}" references unknown GraphQL ${op.graphql.kind} rootField "${op.graphql.rootField}"${hint}`,
			);
		}
		const validArgs = new Set(bucket[op.graphql.rootField]!);
		for (const argName of [...Object.keys(op.graphql.args ?? {}), ...Object.keys(op.graphql.extraArgs ?? {})]) {
			if (!validArgs.has(argName)) {
				throw new LinearSpecError(
					`Operation "${op.name}" passes unknown argument "${argName}" to ${op.graphql.kind}.${op.graphql.rootField}`,
				);
			}
		}

		const declaredVariables = new Set<string>(Object.keys(op.graphql.variables ?? {}));
		for (const [argName, varRef] of Object.entries(op.graphql.args ?? {})) {
			const varName = varRef.slice(1);
			if (!declaredVariables.has(varName)) {
				throw new LinearSpecError(
					`Operation "${op.name}" argument "${argName}" references undeclared variable "${varRef}"`,
				);
			}
		}

		// Security invariant 4: strict lexical scan of selection (balanced braces/parens, no root escape, no undeclared vars).
		if (op.graphql.scalar) {
			if (op.graphql.selection) {
				throw new LinearSpecError(`Scalar operation "${op.name}" must not declare graphql.selection`);
			}
		} else {
			if (!op.graphql.selection) {
				throw new LinearSpecError(`Operation "${op.name}" requires graphql.selection`);
			}
			validateGraphqlSelection(op.graphql.selection, declaredVariables, op.name);

			// Verify fragment spreads inside selection refer to known fragments only.
			for (const spread of op.graphql.selection.matchAll(/\.\.\.([a-zA-Z_][a-zA-Z0-9_]*)/gu)) {
				const frag = spread[1]!;
				if (!KNOWN_FRAGMENTS.has(frag)) {
					throw new LinearSpecError(`Operation "${op.name}" references unknown fragment "${frag}"`);
				}
			}
		}

		// Verify variable builder, input refs, output ref, and CLI parsers/tables.
		if (!KNOWN_VARIABLE_BUILDERS.has(op.graphql.variablesBuilder)) {
			throw new LinearSpecError(
				`Operation "${op.name}" references unknown variablesBuilder "${op.graphql.variablesBuilder}"`,
			);
		}
		if ('ref' in op.input) {
			if (!KNOWN_INPUT_REFS.has(op.input.ref)) {
				throw new LinearSpecError(`Operation "${op.name}" references unknown input ref "${op.input.ref}"`);
			}
		} else {
			for (const [field, def] of Object.entries(op.input.fields)) {
				if ('ref' in def && !KNOWN_FIELD_REFS.has(def.ref)) {
					throw new LinearSpecError(
						`Operation "${op.name}" field "${field}" references unknown field ref "${def.ref}"`,
					);
				}
			}
		}
		if (!KNOWN_OUTPUT_REFS.has(op.output) && !localOutputs.has(op.output)) {
			throw new LinearSpecError(`Operation "${op.name}" references unknown output schema "${op.output}"`);
		}
		if (op.cli) {
			if (op.cli.table && !KNOWN_CLI_TABLES.has(op.cli.table)) {
				throw new LinearSpecError(`Operation "${op.name}" references unknown CLI table "${op.cli.table}"`);
			}
			const seenCliOptions = new Set<string>();
			for (const opt of op.cli.options ?? []) {
				if (LINEAR_RESERVED_CLI_OPTIONS.has(opt.name)) {
					throw new LinearSpecError(
						`Operation "${op.name}" option "--${opt.name}" collides with a reserved global/CLI option`,
					);
				}
				if (seenCliOptions.has(opt.name)) {
					throw new LinearSpecError(`Operation "${op.name}" declares duplicate CLI option "--${opt.name}"`);
				}
				seenCliOptions.add(opt.name);
				if (opt.parser && !KNOWN_CLI_PARSERS.has(opt.parser)) {
					throw new LinearSpecError(
						`Operation "${op.name}" option "--${opt.name}" references unknown CLI parser "${opt.parser}"`,
					);
				}
				if (opt.clearOption) {
					if (!opt.clearDescription) {
						throw new LinearSpecError(
							`Operation "${op.name}" option "--${opt.name}" declares clearOption without clearDescription`,
						);
					}
					if (LINEAR_RESERVED_CLI_OPTIONS.has(opt.clearOption)) {
						throw new LinearSpecError(
							`Operation "${op.name}" clearOption "--${opt.clearOption}" collides with a reserved global/CLI option`,
						);
					}
					if (seenCliOptions.has(opt.clearOption)) {
						throw new LinearSpecError(`Operation "${op.name}" declares duplicate CLI option "--${opt.clearOption}"`);
					}
					seenCliOptions.add(opt.clearOption);
				}
			}
		}
	}

	return spec;
}

/** Escape a string literal for safe single-quoted TS output. */
export function escapeTsString(value: string): string {
	return JSON.stringify(value);
}

/** Escape JSDoc comments so a closing comment token cannot terminate a comment block prematurely. */
export function escapeJsDoc(value: string): string {
	return value.replaceAll('*/', '*\\/').replaceAll('\r', '').replaceAll('\n', ' ');
}

function pascal(name: string): string {
	return name
		.split('-')
		.map((part) => (part ? part[0]!.toUpperCase() + part.slice(1) : ''))
		.join('');
}

function buildGraphqlTemplateExpr(op: LinearOperationSpec): string {
	const { kind, operationName, rootField, variables, args, extraArgs, scalar, selection } = op.graphql;
	const varEntries = Object.entries(variables ?? {});
	const varSig = varEntries.length ? `(${varEntries.map(([k, t]) => `$${k}: ${t}`).join(', ')})` : '';
	const allArgs = [
		...Object.entries(args ?? {}).map(([k, v]) => `${k}: ${v}`),
		...Object.entries(extraArgs ?? {}).map(([k, v]) => `${k}: ${v}`),
	];
	const argSig = allArgs.length ? `(${allArgs.join(', ')})` : '';
	if (scalar) {
		return `\`${kind} ${operationName}${varSig} { ${rootField}${argSig} }\``;
	}
	const renderedSelection = selection!.replace(
		/\.\.\.([a-zA-Z_][a-zA-Z0-9_]*)/gu,
		(_full, frag: string) => `\${LinearFragments.${frag}}`,
	);
	return `\`${kind} ${operationName}${varSig} { ${rootField}${argSig} { ${renderedSelection} } }\``;
}

function emitClientOperations(spec: LinearDomainSpec): string {
	const domainPascal = pascal(spec.domain);
	const schemaImports = new Set<string>();
	for (const op of spec.operations) {
		if ('ref' in op.input) {
			schemaImports.add(inputSchemaSymbol(op.input.ref));
		}
		if (KNOWN_OUTPUT_REFS.has(op.output)) {
			schemaImports.add(op.output);
		}
	}
	const sortedSchemaImports = [...schemaImports].sort(cmp);
	const lines: string[] = [
		LINEAR_SPEC_HEADER.trimEnd(),
		`import { LinearFragments } from '../fragments';`,
		`import type { LinearCallOptions } from '../interface';`,
		`import {`,
		...sortedSchemaImports.map((sym) => `\t${sym},`),
		`} from '../schema';`,
		`import {`,
		`\ttype LinearGraphqlTransport,`,
		`\tLinearVariableBuilders,`,
		`\tparseLinearDto,`,
		`\tunwrapLinearData,`,
		`} from '../transport';`,
		'',
		`/** ${escapeJsDoc(spec.description)} */`,
		`export const Linear${domainPascal}Graphql = Object.freeze({`,
	];
	for (const op of spec.operations) {
		lines.push(`\t${op.name}: ${buildGraphqlTemplateExpr(op)},`);
	}
	lines.push('} as const);', '');
	lines.push(`export function createLinear${domainPascal}Operations(transport: LinearGraphqlTransport) {`);
	lines.push('\treturn {');
	for (const op of spec.operations) {
		const isMutation = op.graphql.kind === 'mutation';
		const reqOpts = isMutation ? '{ ...options, retry: false }' : 'options';
		const unwrapCall = `unwrapLinearData(data, ${escapeTsString(op.graphql.unwrap.path)}, ${op.graphql.unwrap.requireSuccess === true})`;
		if (op.adapterOptionsOnly) {
			lines.push(
				`\t\tasync ${op.name}(options?: LinearCallOptions) {`,
				`\t\t\tconst data = await transport.request(Linear${domainPascal}Graphql.${op.name}, {}, ${reqOpts});`,
				`\t\t\treturn parseLinearDto(${op.output}, ${unwrapCall});`,
				`\t\t},`,
			);
		} else {
			const inputSym = 'ref' in op.input ? inputSchemaSymbol(op.input.ref) : undefined;
			const hasDefault =
				('ref' in op.input && (op.input.defaultEmpty || op.input.defaultPage)) ||
				(!('ref' in op.input) && op.input.defaultEmpty);
			const defaultAssign = hasDefault ? ' = {}' : '';
			const inputType = inputSym ? `Parameters<typeof ${inputSym}['parse']>[0]` : 'Record<string, unknown>';
			const parseExpr = inputSym ? `${inputSym}.parse(input)` : 'input';
			lines.push(
				`\t\tasync ${op.name}(input: ${inputType}${defaultAssign}, options?: LinearCallOptions) {`,
				`\t\t\tconst parsed = ${parseExpr};`,
				`\t\t\tconst variables = LinearVariableBuilders.${op.graphql.variablesBuilder}(parsed as Record<string, unknown>);`,
				`\t\t\tconst data = await transport.request(Linear${domainPascal}Graphql.${op.name}, variables, ${reqOpts});`,
				`\t\t\treturn parseLinearDto(${op.output}, ${unwrapCall});`,
				`\t\t},`,
			);
		}
	}
	lines.push('\t};', '}', '');
	return lines.join('\n');
}

function inputSchemaSymbol(ref: string): string {
	if (!KNOWN_INPUT_REFS.has(ref)) throw new LinearSpecError(`Unknown client input ref "${ref}"`);
	return `Linear${ref[0]!.toUpperCase()}${ref.slice(1)}InputSchema`;
}

function emitInlineField(def: z.output<typeof InlineInputFieldSchema>): string {
	let expr: string;
	if ('ref' in def) {
		expr = `linearSpecFieldRefs.${def.ref}`;
	} else if (def.type === 'string') {
		expr = 'z.string()';
		if (def.trim) expr += '.trim()';
		if (def.min !== undefined) expr += `.min(${def.min})`;
		if (def.max !== undefined) expr += `.max(${def.max})`;
	} else if (def.type === 'integer' || def.type === 'number') {
		expr = def.type === 'integer' ? 'z.number().int()' : 'z.number()';
		if (def.min !== undefined) expr += `.min(${def.min})`;
		if (def.max !== undefined) expr += `.max(${def.max})`;
	} else if (def.type === 'boolean') {
		expr = 'z.boolean()';
		if (def.default !== undefined) expr += `.default(${def.default})`;
	} else if (def.type === 'stringArray') {
		const item = def.minItemLength !== undefined ? `z.string().min(${def.minItemLength})` : 'z.string()';
		expr = `z.array(${item})`;
		if (def.max !== undefined) expr += `.max(${def.max})`;
	} else {
		expr = 'z.unknown()';
	}
	if ('nullish' in def && def.nullish) expr += '.nullish()';
	else if (!def.required) expr += '.optional()';
	if (def.description) expr += `.describe(${escapeTsString(def.description)})`;
	return expr;
}

function emitSchemaFile(spec: LinearDomainSpec): string {
	const domainPascal = pascal(spec.domain);
	const needsZod =
		Boolean(spec.outputs && Object.keys(spec.outputs).length) || spec.operations.some((op) => !('ref' in op.input));
	const needsPreview = spec.operations.some((op) => op.risk !== 'read');
	const needsConnection = Object.values(spec.outputs ?? {}).some((def) => 'connectionOf' in def);
	const needsFieldRefs = spec.operations.some(
		(op) => !('ref' in op.input) && Object.values(op.input.fields).some((f) => 'ref' in f),
	);
	const lines: string[] = [LINEAR_SPEC_HEADER.trimEnd()];
	if (needsZod) lines.push(`import { z } from 'zod/v4';`);
	const clientImports: string[] = [];
	if (needsConnection) clientImports.push('linearConnectionSchema');
	if (spec.operations.some((op) => !('ref' in op.input) && op.risk !== 'read')) clientImports.push('LinearDryRunField');
	if (clientImports.length) {
		lines.push(`import { ${clientImports.sort(cmp).join(', ')} } from '@wener/client/linear';`);
	}
	lines.push(
		`import { linearInputSchema${needsPreview ? ', previewable' : ''} } from '../contract/meta';`,
		`import {${needsFieldRefs ? ' linearSpecFieldRefs,' : ''} linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';`,
		'',
	);

	// Emit local loose output definitions (always z.looseObject or linearConnectionSchema).
	for (const [name, def] of Object.entries(spec.outputs ?? {})) {
		if ('connectionOf' in def) {
			const target = KNOWN_OUTPUT_REFS.has(def.connectionOf)
				? `linearSpecOutputRefs.${def.connectionOf}`
				: def.connectionOf;
			lines.push(`export const ${name} = linearConnectionSchema(${target});`);
		} else {
			lines.push(`export const ${name} = z.looseObject({`);
			for (const [field, fdef] of Object.entries(def.fields)) {
				if (typeof fdef === 'string') {
					const map: Record<string, string> = {
						string: 'z.string().nullish()',
						number: 'z.number().nullish()',
						integer: 'z.number().int().nullish()',
						boolean: 'z.boolean().nullish()',
						unknown: 'z.unknown().optional()',
					};
					lines.push(`\t${field}: ${map[fdef]!},`);
				} else {
					const ref = KNOWN_OUTPUT_REFS.has(fdef.ref) ? `linearSpecOutputRefs.${fdef.ref}` : fdef.ref;
					const suffix = fdef.nullish ? '.nullish()' : fdef.optional ? '.optional()' : '';
					lines.push(`\t${field}: ${ref}${suffix},`);
				}
			}
			lines.push('});');
		}
	}
	if (spec.outputs && Object.keys(spec.outputs).length) lines.push('');

	lines.push(`export const Linear${domainPascal}MethodInputs = {`);
	for (const op of spec.operations) {
		let expr: string;
		if ('ref' in op.input) {
			expr = `linearSpecInputRefs.${op.input.ref}`;
			if (op.input.defaultEmpty) expr += '.default({})';
			else if (op.input.defaultPage) expr += '.default({ first: 50, includeArchived: false })';
			if (op.input.requireChangeExcluding?.length) {
				const excl = op.input.requireChangeExcluding.map(escapeTsString).join(', ');
				expr = `${expr}.meta({ anyOf: Object.keys(linearSpecInputRefs.${op.input.ref}.shape).filter((key) => ![${excl}].includes(key)).map((key) => ({ required: [key] })) })`;
			}
		} else {
			const fieldLines = [
				...(op.risk !== 'read' ? ['dryRun: LinearDryRunField'] : []),
				...Object.entries(op.input.fields).map(([k, v]) => `${k}: ${emitInlineField(v)}`),
			];
			expr = `z.object({ ${fieldLines.join(', ')} })`;
			if (op.input.defaultEmpty) expr += '.default({})';
		}
		lines.push(`\t${op.name}: linearInputSchema(${expr}),`);
	}
	lines.push('};', '');

	lines.push(`export const Linear${domainPascal}MethodOutputs = {`);
	for (const op of spec.operations) {
		const base = KNOWN_OUTPUT_REFS.has(op.output) ? `linearSpecOutputRefs.${op.output}` : op.output;
		const wrapped = op.risk !== 'read' ? `previewable(${base})` : base;
		lines.push(`\t${op.name}: ${wrapped},`);
	}
	lines.push('};', '');
	return lines.join('\n');
}

function emitContractFile(spec: LinearDomainSpec): string {
	const domainPascal = pascal(spec.domain);
	const usesRead = spec.operations.some((op) => op.risk === 'read');
	const usesWrite = spec.operations.some((op) => op.risk === 'write');
	const usesHighRisk = spec.operations.some((op) => op.risk === 'high-risk-write');
	const helpers = [
		'linear',
		...(usesRead ? ['linearRead'] : []),
		...(usesWrite ? ['linearWrite'] : []),
		...(usesHighRisk ? ['linearHighRisk'] : []),
	];
	const lines: string[] = [
		LINEAR_SPEC_HEADER.trimEnd(),
		`import { Linear${domainPascal}MethodInputs, Linear${domainPascal}MethodOutputs } from '../schema/${spec.domain}.gen';`,
		`import { ${helpers.join(', ')} } from './meta';`,
		'',
		`/** ${escapeJsDoc(spec.description)} */`,
		`export const Linear${domainPascal}Contract = {`,
	];
	for (const op of spec.operations) {
		const metaCall =
			op.risk === 'read'
				? `linearRead(${escapeTsString(op.description)})`
				: op.risk === 'high-risk-write'
					? `linearHighRisk(${escapeTsString(op.description)})`
					: op.destructiveHint !== undefined
						? `linearWrite(${escapeTsString(op.description)}, { destructiveHint: ${op.destructiveHint} })`
						: `linearWrite(${escapeTsString(op.description)})`;
		lines.push(
			`\t${op.name}: linear`,
			`\t\t.input(Linear${domainPascal}MethodInputs.${op.name})`,
			`\t\t.output(Linear${domainPascal}MethodOutputs.${op.name})`,
			`\t\t.meta(${metaCall}),`,
		);
	}
	lines.push('};', '');
	return lines.join('\n');
}

function emitHandlersFile(spec: LinearDomainSpec): string {
	const domainPascal = pascal(spec.domain);
	const hasWrites = spec.operations.some((op) => op.risk !== 'read');
	const lines: string[] = [LINEAR_SPEC_HEADER.trimEnd()];
	if (hasWrites) {
		lines.push(`import { Linear${domainPascal}Graphql, LinearVariableBuilders } from '@wener/client/linear';`);
	}
	lines.push(
		`import { Linear${domainPascal}MethodInputs } from '../schema/${spec.domain}.gen';`,
		`import type { LinearHandlerContext, LinearHandlerFn } from './types';`,
		'',
		`export const linear${domainPascal}GeneratedHandlers = {`,
	);
	for (const op of spec.operations) {
		if (op.adapterOptionsOnly) {
			lines.push(
				`\tasync ${op.name}(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {`,
				`\t\tLinear${domainPascal}MethodInputs.${op.name}.parse(input);`,
				`\t\treturn ctx.read(() => ctx.adapter.${op.name}(options), options);`,
				`\t},`,
			);
		} else if (op.risk === 'read') {
			lines.push(
				`\tasync ${op.name}(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {`,
				`\t\tconst parsed = Linear${domainPascal}MethodInputs.${op.name}.parse(input);`,
				`\t\treturn ctx.read(() => ctx.adapter.${op.name}(parsed as never, options), options);`,
				`\t},`,
			);
		} else {
			lines.push(
				`\tasync ${op.name}(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {`,
				`\t\tconst parsed = Linear${domainPascal}MethodInputs.${op.name}.parse(input) as Record<string, unknown>;`,
				`\t\tif (parsed.dryRun === true) {`,
				`\t\t\tconst variables = LinearVariableBuilders.${op.graphql.variablesBuilder}(parsed);`,
				`\t\t\treturn ctx.preview(${escapeTsString(op.name)}, ${escapeTsString(op.graphql.kind)}, Linear${domainPascal}Graphql.${op.name}, variables, options);`,
				`\t\t}`,
				`\t\tconst { dryRun: _dryRun, ...fields } = parsed;`,
				`\t\treturn ctx.write(() => ctx.adapter.${op.name}(fields as never, options), options);`,
				`\t},`,
			);
		}
	}
	lines.push('};', '');
	return lines.join('\n');
}

function emitCliFile(spec: LinearDomainSpec): string {
	const domainPascal = pascal(spec.domain);
	const cliOps = spec.operations.filter((op) => op.cli !== undefined);
	const lines: string[] = [
		LINEAR_SPEC_HEADER.trimEnd(),
		`import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';`,
		`import type { LinearServiceClient } from '../client';`,
		`import { Linear${domainPascal}MethodInputs } from '../schema/${spec.domain}.gen';`,
		`import { linearCommand } from './command';`,
		`import { linearParseInput, linearReadText } from './input';`,
		`import { linearCliTable } from './output';`,
		`import {`,
		`\tlinearCliAssertNoClearConflict,`,
		`\tlinearCliJsonObject,`,
		`\tlinearCliPageInput,`,
		`\tlinearCliReadInteger,`,
		`\tlinearCliReadNumber,`,
		`\tlinearCliReadOptionalBoolean,`,
		`\tlinearCliReadOptionalString,`,
		`\tlinearCliReadRequiredString,`,
		`\tlinearCliReadStringArray,`,
		`\tlinearCliTeamWithDefault,`,
		`} from './spec-runtime';`,
		'',
	];

	lines.push(
		`// Keep generated helper references live even when a domain omits some parsers.`,
		`void [`,
		`\tLinear${domainPascal}MethodInputs,`,
		`\tlinearParseInput,`,
		`\tlinearReadText,`,
		`\tlinearCliAssertNoClearConflict,`,
		`\tlinearCliJsonObject,`,
		`\tlinearCliPageInput,`,
		`\tlinearCliReadInteger,`,
		`\tlinearCliReadNumber,`,
		`\tlinearCliReadOptionalBoolean,`,
		`\tlinearCliReadOptionalString,`,
		`\tlinearCliReadRequiredString,`,
		`\tlinearCliReadStringArray,`,
		`\tlinearCliTeamWithDefault,`,
		`];`,
		'',
	);

	lines.push(
		`export const linear${domainPascal}GeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {`,
	);

	for (const op of cliOps) {
		const cli = op.cli!;
		const cliOpts: string[] = [];
		if (cli.pagination) {
			cliOpts.push(
				`{ name: 'limit', description: 'Result limit, max 100', default: '50' }`,
				`{ name: 'after', description: 'Relay cursor' }`,
			);
			if (cli.includeArchived !== false) {
				cliOpts.push(`{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' }`);
			}
		}
		for (const opt of cli.options ?? []) {
			const parts = [`name: ${escapeTsString(opt.name)}`, `description: ${escapeTsString(opt.description)}`];
			if (opt.type === 'boolean') parts.push(`type: 'boolean'`);
			if (opt.repeatable) parts.push(`repeatable: true`);
			cliOpts.push(`{ ${parts.join(', ')} }`);
			if (opt.clearOption) {
				cliOpts.push(
					`{ name: ${escapeTsString(opt.clearOption)}, description: ${escapeTsString(opt.clearDescription!)}, type: 'boolean' }`,
				);
			}
		}

		// Determine if any argument or option performs async file/stdin reading.
		const asyncArgs = (cli.args ?? []).filter((a) => a.parser === 'textOrFile');
		const asyncOpts = (cli.options ?? []).filter((o) => o.parser === 'textOrFile' || o.parser === 'jsonObject');
		const isAsync = asyncArgs.length > 0 || asyncOpts.length > 0;
		const clearOpts = (cli.options ?? []).filter((o) => o.clearOption);

		lines.push(`\t${op.name}: linearCommand(${escapeTsString(op.name)} as never, {`);
		if (cli.group) lines.push(`\t\tgroup: ${escapeTsString(cli.group)},`);
		lines.push(`\t\tname: ${escapeTsString(cli.name)},`);
		if (cli.aliases?.length) lines.push(`\t\taliases: [${cli.aliases.map(escapeTsString).join(', ')}],`);
		lines.push(`\t\tdescription: ${escapeTsString(cli.description)},`);
		if (cli.argument) lines.push(`\t\targument: ${escapeTsString(cli.argument)},`);
		if (cli.arguments) lines.push(`\t\targuments: ${escapeTsString(cli.arguments)},`);
		if (cli.examples?.length) {
			lines.push('\t\texamples: [');
			for (const ex of cli.examples) {
				const desc = ex.description ? `, description: ${escapeTsString(ex.description)}` : '';
				lines.push(`\t\t\t{ command: ${escapeTsString(ex.command)}${desc} },`);
			}
			lines.push('\t\t],');
		}
		if (cli.pagination) lines.push('\t\tpagination: true,');
		if (cliOpts.length) {
			lines.push(`\t\toptions: [`, ...cliOpts.map((item) => `\t\t\t${item},`), `\t\t] as readonly ServiceCliOption[],`);
		}
		if (cli.table) lines.push(`\t\ttable: linearCliTable(${escapeTsString(cli.table)}),`);

		// Emit fixed-order input(context):
		// 1) positional args & clear conflict checks
		// 2) synchronous option parsing
		// 3) synchronous schema preflight before any async file/stdin read
		// 4) async @file/stdin reading
		lines.push(`\t\t${isAsync ? 'async ' : ''}input(context) {`);
		const syncFieldAssigns: string[] = [];
		const preflightAssigns: string[] = [];
		const finalAssigns: string[] = [];

		if (cli.pagination) {
			lines.push(`\t\t\tconst _page = linearCliPageInput(context.options, ${cli.includeArchived !== false});`);
			syncFieldAssigns.push('..._page');
		}

		// Step 1: clear conflict checks before anything else
		for (const opt of clearOpts) {
			lines.push(
				`\t\t\tlinearCliAssertNoClearConflict(context.options, ${escapeTsString(opt.clearOption!)}, ${escapeTsString(opt.name)});`,
			);
		}

		// Step 2: synchronous positional arguments
		for (let idx = 0; idx < (cli.args ?? []).length; idx++) {
			const arg = cli.args![idx]!;
			if (arg.parser === 'textOrFile') {
				lines.push(`\t\t\tconst _raw_arg_${arg.field} = context.args[${idx}] ?? '';`);
			} else {
				lines.push(`\t\t\tconst _arg_${arg.field} = context.args[${idx}];`);
				syncFieldAssigns.push(`${arg.field}: _arg_${arg.field}`);
			}
		}

		// Step 3: synchronous options
		for (const opt of cli.options ?? []) {
			const varName = `_opt_${opt.field}`;
			if (opt.parser === 'textOrFile' || opt.parser === 'jsonObject') {
				lines.push(
					`\t\t\tconst _raw_${opt.field} = linearCliReadOptionalString(context.options, ${escapeTsString(opt.name)});`,
				);
				if (opt.parser === 'textOrFile') {
					// Placeholder empty string lets update-style "at least one change" preflight pass before file read.
					preflightAssigns.push(`${opt.field}: _raw_${opt.field} === undefined ? undefined : ''`);
				}
			} else if (opt.parser === 'teamWithDefault') {
				lines.push(`\t\t\tconst ${varName} = linearCliTeamWithDefault(context, ${escapeTsString(opt.name)});`);
				syncFieldAssigns.push(`${opt.field}: ${varName}`);
			} else if (opt.parser === 'requiredString' || opt.required) {
				lines.push(
					`\t\t\tconst ${varName} = linearCliReadRequiredString(context.options, ${escapeTsString(opt.name)});`,
				);
				syncFieldAssigns.push(`${opt.field}: ${varName}`);
			} else if (opt.parser === 'integer') {
				const min = opt.min ?? Number.MIN_SAFE_INTEGER;
				const max = opt.max ?? Number.MAX_SAFE_INTEGER;
				lines.push(
					`\t\t\tconst ${varName} = linearCliReadInteger(context.options, ${escapeTsString(opt.name)}, ${min}, ${max});`,
				);
				syncFieldAssigns.push(`${opt.field}: ${varName}`);
			} else if (opt.parser === 'number') {
				lines.push(`\t\t\tconst ${varName} = linearCliReadNumber(context.options, ${escapeTsString(opt.name)});`);
				syncFieldAssigns.push(`${opt.field}: ${varName}`);
			} else if (opt.parser === 'optionalBoolean') {
				lines.push(
					`\t\t\tconst ${varName} = linearCliReadOptionalBoolean(context.options, ${escapeTsString(opt.name)});`,
				);
				syncFieldAssigns.push(`${opt.field}: ${varName}`);
			} else if (opt.parser === 'stringArray' || opt.repeatable) {
				lines.push(`\t\t\tconst ${varName} = linearCliReadStringArray(context.options, ${escapeTsString(opt.name)});`);
				syncFieldAssigns.push(`${opt.field}: ${varName}`);
			} else if (opt.parser === 'boolean' || opt.type === 'boolean') {
				lines.push(`\t\t\tconst ${varName} = context.options[${escapeTsString(opt.name)}] === true;`);
				syncFieldAssigns.push(`${opt.field}: ${varName}`);
			} else if (opt.clearOption) {
				lines.push(
					`\t\t\tconst ${varName} = context.options[${escapeTsString(opt.clearOption)}] ? null : linearCliReadOptionalString(context.options, ${escapeTsString(opt.name)});`,
				);
				syncFieldAssigns.push(`${opt.field}: ${varName}`);
			} else {
				lines.push(
					`\t\t\tconst ${varName} = linearCliReadOptionalString(context.options, ${escapeTsString(opt.name)});`,
				);
				syncFieldAssigns.push(`${opt.field}: ${varName}`);
			}
		}

		// Step 4: synchronous schema preflight before any async file/stdin read
		if (isAsync) {
			const asyncArgPlaceholders = asyncArgs.map((arg) => `${arg.field}: 'placeholder'`);
			lines.push(
				`\t\t\tlinearParseInput(Linear${domainPascal}MethodInputs.${op.name}, { ${[...syncFieldAssigns, ...preflightAssigns, ...asyncArgPlaceholders].join(', ')} });`,
			);
			// Step 5: async file/stdin reads
			for (const arg of asyncArgs) {
				lines.push(
					`\t\t\tconst _val_arg_${arg.field} = await linearReadText(context, _raw_arg_${arg.field}, ${escapeTsString(arg.label)});`,
				);
				finalAssigns.push(`${arg.field}: _val_arg_${arg.field}`);
			}
			for (const opt of asyncOpts) {
				const label = opt.label ?? `Linear ${cli.name} ${opt.name}`;
				if (opt.parser === 'jsonObject') {
					lines.push(
						`\t\t\tconst _val_${opt.field} = _raw_${opt.field} === undefined ? undefined : await linearCliJsonObject(context, _raw_${opt.field}, ${escapeTsString(label)});`,
					);
				} else {
					lines.push(
						`\t\t\tconst _val_${opt.field} = _raw_${opt.field} === undefined ? undefined : await linearReadText(context, _raw_${opt.field}, ${escapeTsString(label)});`,
					);
				}
				finalAssigns.push(`${opt.field}: _val_${opt.field}`);
			}
		}

		const returnFields = [...syncFieldAssigns, ...finalAssigns];
		lines.push(`\t\t\treturn { ${returnFields.join(', ')} } as never;`, `\t\t},`, `\t}),`);
	}

	lines.push('};', '');
	lines.push(
		`export const linear${domainPascal}CliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [`,
		...cliOps.map((op) => `\tlinear${domainPascal}GeneratedCommands.${op.name}!,`),
		'];',
		'',
	);
	return lines.join('\n');
}

function emitMetaFile(specs: readonly LinearDomainSpec[]): string {
	const lines: string[] = [
		LINEAR_SPEC_HEADER.trimEnd(),
		`import type { LinearRisk } from '../contract/meta';`,
		'',
		`export interface LinearSpecOperationMeta {`,
		`\treadonly domain: string;`,
		`\treadonly name: string;`,
		`\treadonly risk: LinearRisk;`,
		`\treadonly graphqlKind: 'query' | 'mutation';`,
		`\treadonly rootField: string;`,
		`\treadonly supportsDryRun: boolean;`,
		`\treadonly cliCommand?: string;`,
		`}`,
		'',
		`export const LINEAR_SPEC_DOMAINS = [${specs.map((s) => escapeTsString(s.domain)).join(', ')}] as const;`,
		'',
		`export const LINEAR_SPEC_OPERATIONS: readonly LinearSpecOperationMeta[] = [`,
	];
	for (const spec of specs) {
		for (const op of spec.operations) {
			const cliCommand = op.cli ? [op.cli.group, op.cli.name].filter(Boolean).join(' ') : undefined;
			const cliPart = cliCommand ? `, cliCommand: ${escapeTsString(cliCommand)}` : '';
			lines.push(
				`\t{ domain: ${escapeTsString(spec.domain)}, name: ${escapeTsString(op.name)}, risk: ${escapeTsString(op.risk)}, graphqlKind: ${escapeTsString(op.graphql.kind)}, rootField: ${escapeTsString(op.graphql.rootField)}, supportsDryRun: ${op.risk !== 'read'}${cliPart} },`,
			);
		}
	}
	lines.push('] as const;', '');
	return lines.join('\n');
}

/** Generate the 5 per-domain `.gen.ts` files for one validated domain spec. */
export function generateLinearDomainFiles(spec: LinearDomainSpec): Map<string, string> {
	const files = new Map<string, string>();
	files.set(`packages/wener-client/src/linear/operations/${spec.domain}.gen.ts`, emitClientOperations(spec));
	files.set(`packages/wener-common/src/service/linear/schema/${spec.domain}.gen.ts`, emitSchemaFile(spec));
	files.set(`packages/wener-common/src/service/linear/contract/${spec.domain}.gen.ts`, emitContractFile(spec));
	files.set(`packages/wener-common/src/service/linear/handlers/${spec.domain}.gen.ts`, emitHandlersFile(spec));
	files.set(`packages/wener-common/src/service/linear/cli/${spec.domain}.gen.ts`, emitCliFile(spec));
	return files;
}

/** Generate all per-domain `.gen.ts` files plus the aggregated `specs/meta.gen.ts`. */
export function generateAllLinearSpecs(specs: readonly LinearDomainSpec[]): Map<string, string> {
	const sorted = [...specs].sort((a, b) => cmp(a.domain, b.domain));
	const seenOps = new Map<string, string>();
	for (const spec of sorted) {
		for (const op of spec.operations) {
			const prev = seenOps.get(op.name);
			if (prev)
				throw new LinearSpecError(`Duplicate operation "${op.name}" across domains "${prev}" and "${spec.domain}"`);
			seenOps.set(op.name, spec.domain);
		}
	}
	const files = new Map<string, string>();
	for (const spec of sorted) {
		for (const [relPath, content] of generateLinearDomainFiles(spec)) {
			files.set(relPath, content);
		}
	}
	files.set('packages/wener-common/src/service/linear/specs/meta.gen.ts', emitMetaFile(sorted));
	return new Map([...files.entries()].sort(([a], [b]) => cmp(a, b)));
}

const STRICT_ORPHAN_PREFIXES = ['packages/wener-client/src/linear/operations/'] as const;

/**
 * Detect orphan `.gen.ts` files no longer backed by any spec.
 * Under `packages/wener-client/src/linear/operations/`, any unlisted `*.gen.ts` is reported regardless of file header.
 */
export function findOrphanLinearSpecFiles(
	existing: readonly { relPath: string; content: string }[],
	expected: ReadonlySet<string>,
): string[] {
	return existing
		.filter((entry) => {
			if (expected.has(entry.relPath)) return false;
			if (STRICT_ORPHAN_PREFIXES.some((prefix) => entry.relPath.startsWith(prefix))) return true;
			return entry.content.startsWith(LINEAR_SPEC_HEADER);
		})
		.map((entry) => entry.relPath)
		.sort(cmp);
}
