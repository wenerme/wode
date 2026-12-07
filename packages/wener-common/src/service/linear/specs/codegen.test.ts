import { describe, expect, test } from 'vitest';
import { LinearServiceContract, linearOperationMeta } from '../LinearServiceContract';
import {
	escapeJsDoc,
	escapeTsString,
	extractLinearSchemaSnapshot,
	findOrphanLinearSpecFiles,
	generateAllLinearSpecs,
	generateLinearDomainFiles,
	LINEAR_RESERVED_CLI_OPTIONS,
	LINEAR_SPEC_HEADER,
	type LinearSchemaSnapshot,
	LinearSpecError,
	validateGraphqlSelection,
	validateLinearDomainSpec,
} from './codegen';
import commentSpec from './comment.json';
import coreSpec from './core.json';
import issueSpec from './issue.json';
import { LINEAR_SPEC_DOMAINS, LINEAR_SPEC_OPERATIONS } from './meta.gen';
import schemaSnapshot from './schema-snapshot.json';

const miniSnapshot: LinearSchemaSnapshot = {
	query: {
		viewer: [],
		issue: ['id'],
		issues: ['after', 'filter', 'first', 'includeArchived', 'orderBy'],
	},
	mutation: {
		issueCreate: ['input'],
		issueDelete: ['id', 'permanentlyDelete'],
		issueArchive: ['id', 'trash'],
		issueUnarchive: ['id'],
		issueBatchUpdate: ['ids', 'input'],
		apiKeyRetire: ['id'],
	},
};

function mutationSpec(overrides: Record<string, unknown> = {}) {
	return {
		domain: 'sample',
		description: 'Sample domain',
		operations: [
			{
				name: 'deleteIssue',
				description: 'Delete an issue.',
				risk: 'high-risk-write',
				graphql: {
					kind: 'mutation',
					operationName: 'LinearIssueDelete',
					rootField: 'issueDelete',
					variables: { id: 'String!' },
					args: { id: '$id' },
					selection: 'success entityId',
					unwrap: { path: 'issueDelete', requireSuccess: true },
					variablesBuilder: 'plain',
				},
				input: { fields: { id: { ref: 'id', required: true } } },
				output: 'LinearDeleteOutputSchema',
				...overrides,
			},
		],
		outputs: {
			LinearDeleteOutputSchema: { fields: { success: 'boolean', entityId: 'string' } },
		},
	};
}

describe('Linear GraphQL spec codegen security invariants', () => {
	test('enforces strict Zod meta-schema and rejects unknown keys or unsafe selection characters', () => {
		expect(() => validateLinearDomainSpec({ ...mutationSpec(), unexpectedKey: true }, miniSnapshot)).toThrow(
			LinearSpecError,
		);
		for (const badSelection of ['id `injected`', 'id ${process.exit(1)}', 'id */ evil', 'id \\n', 'id; drop table']) {
			const spec = mutationSpec({
				graphql: {
					kind: 'mutation',
					operationName: 'LinearIssueDelete',
					rootField: 'issueDelete',
					variables: { id: 'String!' },
					args: { id: '$id' },
					selection: badSelection,
					unwrap: { path: 'issueDelete', requireSuccess: true },
					variablesBuilder: 'plain',
				},
			});
			expect(() => validateLinearDomainSpec(spec, miniSnapshot), badSelection).toThrow(LinearSpecError);
		}
	});

	test('forbids marking any mutation as risk "read", even with a riskOverrideReason', () => {
		const spec = mutationSpec({
			name: 'createSampleIssue',
			risk: 'read',
			riskOverrideReason: 'Attempt to downgrade mutation to read must fail',
			graphql: {
				kind: 'mutation',
				operationName: 'LinearIssueCreate',
				rootField: 'issueCreate',
				variables: { input: 'IssueCreateInput!' },
				args: { input: '$input' },
				selection: 'success issue { ...issue }',
				unwrap: { path: 'issueCreate.issue', requireSuccess: true },
				variablesBuilder: 'mutationInput',
			},
			input: { ref: 'createIssue' },
			output: 'LinearIssueSchema',
		});
		expect(() => validateLinearDomainSpec(spec, miniSnapshot)).toThrow('must not declare risk "read"');
	});

	test('forces high-risk-write on delete/archive/retire/batch mutations and requires >=10-char reason for unarchive', () => {
		for (const [name, rootField, opName, argKey] of [
			['deleteIssue', 'issueDelete', 'LinearIssueDelete', 'id'],
			['archiveIssue', 'issueArchive', 'LinearIssueArchive', 'id'],
			['batchUpdateIssue', 'issueBatchUpdate', 'LinearIssueBatchUpdate', 'ids'],
			['retireApiKey', 'apiKeyRetire', 'LinearApiKeyRetire', 'id'],
		] as const) {
			const downgraded = mutationSpec({
				name,
				risk: 'write',
				riskOverrideReason: 'Attempting to relax destructive mutation must still be rejected',
				graphql: {
					kind: 'mutation',
					operationName: opName,
					rootField,
					variables: { [argKey]: 'String!' },
					args: { [argKey]: `$${argKey}` },
					selection: 'success',
					unwrap: { path: rootField, requireSuccess: true },
					variablesBuilder: 'plain',
				},
			});
			expect(() => validateLinearDomainSpec(downgraded, miniSnapshot), name).toThrow('high-risk-write');

			const keptHighRisk = mutationSpec({
				name,
				risk: 'high-risk-write',
				graphql: {
					kind: 'mutation',
					operationName: opName,
					rootField,
					variables: { [argKey]: 'String!' },
					args: { [argKey]: `$${argKey}` },
					selection: 'success',
					unwrap: { path: rootField, requireSuccess: true },
					variablesBuilder: 'plain',
				},
			});
			expect(() => validateLinearDomainSpec(keptHighRisk, miniSnapshot), name).not.toThrow();
		}

		// unarchive requires high-risk-write unless given a >=10-char riskOverrideReason, and can never be read.
		const unarchiveBase = {
			name: 'unarchiveIssue',
			graphql: {
				kind: 'mutation',
				operationName: 'LinearIssueUnarchive',
				rootField: 'issueUnarchive',
				variables: { id: 'String!' },
				args: { id: '$id' },
				selection: 'success',
				unwrap: { path: 'issueUnarchive', requireSuccess: true },
				variablesBuilder: 'plain',
			},
		};
		expect(() => validateLinearDomainSpec(mutationSpec({ ...unarchiveBase, risk: 'write' }), miniSnapshot)).toThrow(
			'riskOverrideReason',
		);
		expect(() =>
			validateLinearDomainSpec(
				mutationSpec({ ...unarchiveBase, risk: 'write', riskOverrideReason: 'too short' }),
				miniSnapshot,
			),
		).toThrow(LinearSpecError);
		expect(() =>
			validateLinearDomainSpec(
				mutationSpec({
					...unarchiveBase,
					risk: 'write',
					riskOverrideReason: 'Unarchiving an issue is reversible without data loss',
				}),
				miniSnapshot,
			),
		).not.toThrow();
		expect(() =>
			validateLinearDomainSpec(
				mutationSpec({
					...unarchiveBase,
					risk: 'read',
					riskOverrideReason: 'Even with a long reason mutations are never read',
				}),
				miniSnapshot,
			),
		).toThrow('must not declare risk "read"');
	});

	test('verifies rootField existence, query/mutation direction, argument names, and fragment allowlist against SDL snapshot', () => {
		// Wrong direction: issueDelete is a mutation, not a query.
		const wrongKind = mutationSpec({
			risk: 'read',
			graphql: {
				kind: 'query',
				operationName: 'LinearIssueDelete',
				rootField: 'issueDelete',
				variables: { id: 'String!' },
				args: { id: '$id' },
				selection: 'success',
				unwrap: { path: 'issueDelete' },
				variablesBuilder: 'plain',
			},
		});
		expect(() => validateLinearDomainSpec(wrongKind, miniSnapshot)).toThrow('exists on mutation, not query');

		// Unknown rootField.
		const missingRoot = mutationSpec({
			graphql: {
				kind: 'mutation',
				operationName: 'LinearNoSuch',
				rootField: 'noSuchMutation',
				selection: 'success',
				unwrap: { path: 'noSuchMutation', requireSuccess: true },
				variablesBuilder: 'plain',
			},
		});
		expect(() => validateLinearDomainSpec(missingRoot, miniSnapshot)).toThrow('unknown GraphQL mutation rootField');

		// Unknown GraphQL argument on an existing rootField.
		const badArg = mutationSpec({
			graphql: {
				kind: 'mutation',
				operationName: 'LinearIssueDelete',
				rootField: 'issueDelete',
				variables: { bogus: 'String!' },
				args: { bogus: '$bogus' },
				selection: 'success',
				unwrap: { path: 'issueDelete', requireSuccess: true },
				variablesBuilder: 'plain',
			},
		});
		expect(() => validateLinearDomainSpec(badArg, miniSnapshot)).toThrow('unknown argument "bogus"');

		// Unknown fragment spread.
		const badFragment = mutationSpec({
			graphql: {
				kind: 'mutation',
				operationName: 'LinearIssueDelete',
				rootField: 'issueDelete',
				variables: { id: 'String!' },
				args: { id: '$id' },
				selection: 'success ...nonExistentFragment',
				unwrap: { path: 'issueDelete', requireSuccess: true },
				variablesBuilder: 'plain',
			},
		});
		expect(() => validateLinearDomainSpec(badFragment, miniSnapshot)).toThrow('unknown fragment');
	});

	test('rejects GraphQL selection root-escape, unbalanced brackets, top-level keywords, and undeclared variables', () => {
		const escapeAttempt = mutationSpec({
			name: 'createSafeIssue',
			risk: 'write',
			graphql: {
				kind: 'mutation',
				operationName: 'LinearIssueCreate',
				rootField: 'issueCreate',
				variables: { input: 'IssueCreateInput!' },
				args: { input: '$input' },
				selection: 'success } issueDelete(id: $input) { success',
				unwrap: { path: 'issueCreate.issue', requireSuccess: true },
				variablesBuilder: 'mutationInput',
			},
			input: { ref: 'createIssue' },
			output: 'LinearIssueSchema',
		});
		expect(() => validateLinearDomainSpec(escapeAttempt, miniSnapshot)).toThrow('unmatched closing brace');

		for (const badSelection of [
			'id }',
			'id { name',
			'states(first: $first { nodes { id } }',
			'states(first: $first)) { nodes { id } }',
			'mutation { issueDelete(id: "x") { success } }',
			'query { viewer { id } }',
			'subscription { issueUpdated { id } }',
			'fragment Evil on Issue { id }',
			'id "unterminated',
			'id """unterminated block',
		]) {
			expect(() => validateGraphqlSelection(badSelection, new Set(['first'])), badSelection).toThrow(LinearSpecError);
		}

		// Undeclared variable in selection or args is rejected.
		expect(() => validateGraphqlSelection('states(first: $sneaky) { nodes { id } }', new Set(['first']))).toThrow(
			'undeclared variable "$sneaky"',
		);
		const undeclaredArg = mutationSpec({
			graphql: {
				kind: 'mutation',
				operationName: 'LinearIssueDelete',
				rootField: 'issueDelete',
				variables: {},
				args: { id: '$missing' },
				selection: 'success',
				unwrap: { path: 'issueDelete', requireSuccess: true },
				variablesBuilder: 'plain',
			},
		});
		expect(() => validateLinearDomainSpec(undeclaredArg, miniSnapshot)).toThrow('undeclared variable "$missing"');

		// Comments and strings containing braces or keywords do not trip the scanner, while real depth stays tracked.
		expect(() =>
			validateGraphqlSelection('id # comment with } and mutation\nfield(arg: "value } query") { nested }', new Set()),
		).not.toThrow();
	});

	test('rejects malicious or non-identifier keys in outputs.*.fields and unknown output refs', () => {
		for (const badKey of ['a: z.any(), b: (globalThis as any).x', '__proto__', 'constructor', 'bad-key', '123']) {
			const spec = {
				...mutationSpec(),
				outputs: {
					LinearDeleteOutputSchema: {
						fields: { [badKey]: 'string' },
					},
				},
			};
			expect(() => validateLinearDomainSpec(spec, miniSnapshot), badKey).toThrow(LinearSpecError);
		}

		const unknownNestedRef = {
			...mutationSpec(),
			outputs: {
				LinearDeleteOutputSchema: {
					fields: { item: { ref: 'MissingOutputSchema' } },
				},
			},
		};
		expect(() => validateLinearDomainSpec(unknownNestedRef, miniSnapshot)).toThrow('unknown output ref');

		const unknownConnRef = {
			...mutationSpec(),
			outputs: {
				LinearDeleteOutputSchema: {
					connectionOf: 'MissingNodeSchema',
				},
			},
		};
		expect(() => validateLinearDomainSpec(unknownConnRef, miniSnapshot)).toThrow('unknown connectionOf');
	});

	test('extracts Query and Mutation root fields and argument lists from SDL text', () => {
		const sdl = `
"""Root query."""
type Query {
  """Viewer."""
  viewer: User!
  issue(id: String!, includeArchived: Boolean = false): Issue
}
type Mutation {
  issueDelete(id: String!, permanentlyDelete: Boolean): DeletePayload!
}
`;
		expect(extractLinearSchemaSnapshot(sdl)).toEqual({
			query: {
				issue: ['id', 'includeArchived'],
				viewer: [],
			},
			mutation: {
				issueDelete: ['id', 'permanentlyDelete'],
			},
		});
	});

	test('safely escapes JSDoc and string literals, emits looseObject outputs, and produces deterministic files', () => {
		expect(escapeJsDoc('danger */ close\nline')).toBe('danger *\\/ close line');
		expect(escapeTsString(`quote " ' \``)).toBe('"quote \\" \' `"');

		const validated = validateLinearDomainSpec(
			{
				...mutationSpec(),
				description: 'Comment */ break attempt',
			},
			miniSnapshot,
		);
		const generated = generateLinearDomainFiles(validated);
		const clientCode = generated.get('packages/wener-client/src/linear/operations/sample.gen.ts')!;
		const schemaCode = generated.get('packages/wener-common/src/service/linear/schema/sample.gen.ts')!;
		const contractCode = generated.get('packages/wener-common/src/service/linear/contract/sample.gen.ts')!;
		expect(clientCode).toContain('Comment *\\/ break attempt');
		expect(clientCode).toContain('retry: false');
		expect(schemaCode).toContain('z.looseObject({');
		expect(schemaCode).toContain('previewable(');
		expect(contractCode).toContain('linearHighRisk(');

		// Deterministic output regardless of input domain order.
		const specs = [coreSpec, issueSpec, commentSpec].map((raw) => validateLinearDomainSpec(raw, schemaSnapshot));
		const first = generateAllLinearSpecs(specs);
		const reversed = generateAllLinearSpecs([...specs].reverse());
		expect([...first.entries()]).toEqual([...reversed.entries()]);
	});

	test('detects orphan generated files, enforcing headerless strict detection under client operations/', () => {
		const orphans = findOrphanLinearSpecFiles(
			[
				{
					relPath: 'packages/wener-common/src/service/linear/cli/core.gen.ts',
					content: `${LINEAR_SPEC_HEADER}export {};`,
				},
				{
					relPath: 'packages/wener-common/src/service/linear/cli/stale.gen.ts',
					content: `${LINEAR_SPEC_HEADER}export {};`,
				},
				{ relPath: 'packages/wener-common/src/service/linear/cli/handwritten.gen.ts', content: '// manual file' },
				{
					relPath: 'packages/wener-client/src/linear/operations/core.gen.ts',
					content: `${LINEAR_SPEC_HEADER}export {};`,
				},
				{ relPath: 'packages/wener-client/src/linear/operations/rogue.gen.ts', content: '// no header at all' },
			],
			new Set([
				'packages/wener-common/src/service/linear/cli/core.gen.ts',
				'packages/wener-client/src/linear/operations/core.gen.ts',
			]),
		);
		expect(orphans).toEqual([
			'packages/wener-client/src/linear/operations/rogue.gen.ts',
			'packages/wener-common/src/service/linear/cli/stale.gen.ts',
		]);
	});

	test('real specs and snapshot metadata validate cleanly against LinearServiceContract', () => {
		expect(schemaSnapshot.meta?.source).toBe('schpet/linear-cli/graphql/schema.graphql');
		expect(schemaSnapshot.meta?.sha256).toMatch(/^[a-f0-9]{64}$/u);
		expect(LINEAR_SPEC_DOMAINS).toEqual([
			'attachment',
			'comment',
			'comment-write',
			'core',
			'cycle',
			'document',
			'governance',
			'initiative',
			'issue',
			'issue-write',
			'label',
			'milestone',
			'ops',
			'org',
			'project',
			'project-update',
			'read-ext',
			'relation',
			'release',
			'upload',
		]);
		const specNames = new Set<string>(LINEAR_SPEC_OPERATIONS.map((entry) => entry.name));
		const nonSpecContractNames = Object.keys(LinearServiceContract)
			.filter((name) => !specNames.has(name))
			.sort();
		expect(nonSpecContractNames).toEqual(['executeReadGraphql', 'executeWriteGraphql', 'introspectSchema']);
		for (const entry of LINEAR_SPEC_OPERATIONS) {
			expect(Object.hasOwn(LinearServiceContract, entry.name), entry.name).toBe(true);
			const meta = linearOperationMeta(entry.name as keyof typeof LinearServiceContract);
			expect(meta.risk).toBe(entry.risk);
			expect(meta.supportsDryRun === true).toBe(entry.supportsDryRun);
			expect(entry.graphqlKind === 'mutation' ? entry.risk !== 'read' : true).toBe(true);
		}
	});

	test('rejects CLI options and clearOptions that collide with reserved global options or duplicate within a command', () => {
		for (const reserved of LINEAR_RESERVED_CLI_OPTIONS) {
			const colliding = mutationSpec({
				cli: {
					group: 'sample',
					name: 'delete',
					description: 'Delete sample',
					options: [{ name: reserved, field: 'id', description: 'Colliding option' }],
				},
			});
			expect(() => validateLinearDomainSpec(colliding, miniSnapshot), reserved).toThrow('reserved global/CLI option');

			const collidingClear = mutationSpec({
				cli: {
					group: 'sample',
					name: 'delete',
					description: 'Delete sample',
					options: [
						{
							name: 'custom-field',
							field: 'id',
							description: 'Custom field',
							clearOption: reserved,
							clearDescription: 'Clear custom field',
						},
					],
				},
			});
			expect(() => validateLinearDomainSpec(collidingClear, miniSnapshot), `clear:${reserved}`).toThrow(
				'reserved global/CLI option',
			);
		}

		const duplicate = mutationSpec({
			cli: {
				group: 'sample',
				name: 'delete',
				description: 'Delete sample',
				options: [
					{ name: 'target', field: 'id', description: 'Target 1' },
					{ name: 'target', field: 'id', description: 'Target 2' },
				],
			},
		});
		expect(() => validateLinearDomainSpec(duplicate, miniSnapshot)).toThrow('duplicate CLI option');
	});
});
