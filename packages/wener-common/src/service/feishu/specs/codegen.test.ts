import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	type CatalogMethodFact,
	FEISHU_SPEC_GEN_MARKER,
	FEISHU_SPEC_TARGET_DIRS,
	FeishuSpecError,
	findOrphanSpecFiles,
	generateAllSpecs,
	routeSignature,
	validateDomainSpec,
} from './codegen';

const fixtureCatalog = new Map<string, CatalogMethodFact>([
	[
		'demo.items.get',
		{
			id: 'demo.items.get',
			httpMethod: 'GET',
			path: '/open-apis/demo/v1/items/{item_id}',
			routeTemplate: 'demo/v1/items/{item_id}',
			risk: 'read',
			accessTokens: ['tenant', 'user'],
			scopes: ['demo:item:read'],
		},
	],
	[
		'demo.items.update',
		{
			id: 'demo.items.update',
			httpMethod: 'PATCH',
			path: '/open-apis/demo/v1/items/{item_id}',
			routeTemplate: 'demo/v1/items/{item_id}',
			risk: 'write',
			accessTokens: ['tenant', 'user'],
			scopes: ['demo:item:write'],
		},
	],
	[
		'demo.items.delete',
		{
			id: 'demo.items.delete',
			httpMethod: 'DELETE',
			path: '/open-apis/demo/v1/items/{item_id}',
			routeTemplate: 'demo/v1/items/{item_id}',
			risk: 'high-risk-write',
			accessTokens: ['user'],
			scopes: ['demo:item:delete'],
		},
	],
]);

function makeBaseSpec(overrides: Record<string, unknown> = {}) {
	return {
		domain: 'demo',
		description: 'Demo domain spec for generator tests.',
		outputs: {
			FeishuDemoItemSchema: { fields: { id: 'string', count: 'count' } },
			FeishuDemoItemOutputSchema: { fields: { item: { ref: 'FeishuDemoItemSchema' } } },
		},
		operations: [
			{
				name: 'getDemoItem',
				description: 'Get a demo item.',
				catalog: 'demo.items.get',
				request: {
					path: { item_id: 'itemId' },
					response: { kind: 'record', key: 'item' },
				},
				input: {
					fields: {
						itemId: { ref: 'id', required: true },
					},
				},
				output: 'FeishuDemoItemOutputSchema',
				cli: {
					group: 'demo',
					name: 'get',
					argument: 'item-id',
					description: 'Get a demo item',
					table: 'task',
					args: [{ field: 'itemId', label: 'Item ID' }],
				},
			},
		],
		...overrides,
	};
}

describe('Feishu JSON spec codegen validator and generator', () => {
	it('generates deterministic 4-layer files + meta.gen.ts for valid specs', () => {
		const spec = makeBaseSpec({
			userScopes: [{ scope: 'demo:item:read', reason: 'Read demo items' }],
			operations: [
				...makeBaseSpec().operations,
				{
					name: 'updateDemoItem',
					description: 'Update a demo item with stricter risk.',
					catalog: 'demo.items.update',
					riskOverride: {
						risk: 'high-risk-write',
						reason: 'Updating removes existing access for other collaborators',
					},
					request: {
						path: { item_id: 'itemId' },
						body: { title: 'title', due: { from: 'due', transform: 'taskTime' } },
						response: { kind: 'record', key: 'item' },
					},
					input: {
						fields: {
							itemId: { ref: 'id', required: true },
							title: { type: 'string', min: 1, max: 100, required: true },
							due: { ref: 'taskTime' },
						},
					},
					output: 'FeishuDemoItemOutputSchema',
				},
				{
					name: 'searchDemoItems',
					description: 'Search demo items via inline endpoint.',
					endpoint: {
						method: 'POST',
						path: 'demo/v1/items/search',
						risk: 'read',
						identities: ['user'],
						scopes: [['demo:item:read']],
					},
					request: {
						body: { query: { from: 'query', default: '' } },
						response: { kind: 'raw' },
					},
					input: {
						fields: {
							query: { type: 'string', min: 1, max: 100 },
						},
					},
					output: 'FeishuDemoItemOutputSchema',
				},
			],
		});

		const first = generateAllSpecs([validateDomainSpec(spec, fixtureCatalog)]);
		const second = generateAllSpecs([validateDomainSpec(spec, fixtureCatalog)]);
		expect([...first.entries()]).toEqual([...second.entries()]);
		expect([...first.keys()].sort()).toEqual([
			'packages/wener-client/src/feishu/server/demo.gen.ts',
			'packages/wener-common/src/service/feishu/cli/demo.gen.ts',
			'packages/wener-common/src/service/feishu/contract/demo.gen.ts',
			'packages/wener-common/src/service/feishu/handlers/demo.gen.ts',
			'packages/wener-common/src/service/feishu/schema/demo.gen.ts',
			'packages/wener-common/src/service/feishu/specs/meta.gen.ts',
		]);

		const schemaCode = first.get('packages/wener-common/src/service/feishu/schema/demo.gen.ts')!;
		expect(schemaCode).toContain('z.looseObject(');
		expect(schemaCode).toContain('FeishuLooseScalarSchema.optional()');

		const metaCode = first.get('packages/wener-common/src/service/feishu/specs/meta.gen.ts')!;
		expect(metaCode).toContain("updateDemoItem: { catalog: 'write', risk: 'high-risk-write'");
		expect(metaCode).toContain("searchDemoItems: { risk: 'read', identities: ['user'] }");
		expect(metaCode).toContain("searchDemoItems: [['demo:item:read']]");
		expect(metaCode).toContain("['demo:item:read']");
	});

	it('rejects malformed JSON and unknown fields strictly', () => {
		expect(() => validateDomainSpec({ ...makeBaseSpec(), unexpectedField: true }, fixtureCatalog)).toThrow(
			FeishuSpecError,
		);
		expect(() => validateDomainSpec({ domain: 'Bad_Name' }, fixtureCatalog)).toThrow(FeishuSpecError);
		expect(() => validateDomainSpec(makeBaseSpec({ operations: [] }), fixtureCatalog)).toThrow(FeishuSpecError);
	});

	it('rejects missing or simultaneous catalog and endpoint', () => {
		const op = makeBaseSpec().operations[0]!;
		const withoutBoth = { ...op, catalog: undefined };
		expect(() => validateDomainSpec(makeBaseSpec({ operations: [withoutBoth] }), fixtureCatalog)).toThrow(
			'exactly one of "catalog" or "endpoint"',
		);
		const withBoth = {
			...op,
			endpoint: { method: 'GET', path: 'demo/v1/items/{item_id}', risk: 'read', identities: ['tenant'] },
		};
		expect(() => validateDomainSpec(makeBaseSpec({ operations: [withBoth] }), fixtureCatalog)).toThrow(
			'exactly one of "catalog" or "endpoint"',
		);
	});

	it('rejects unknown catalog id', () => {
		const op = { ...makeBaseSpec().operations[0]!, catalog: 'demo.items.nonexistent' };
		expect(() => validateDomainSpec(makeBaseSpec({ operations: [op] }), fixtureCatalog)).toThrow(
			'unknown catalog id "demo.items.nonexistent"',
		);
	});

	it('rejects relaxing or repeating risk and missing/short reason', () => {
		const delBase = {
			name: 'deleteDemoItem',
			description: 'Delete a demo item.',
			catalog: 'demo.items.delete',
			request: { path: { item_id: 'itemId' }, response: { kind: 'raw' } },
			input: { fields: { itemId: { ref: 'id', required: true } } },
			output: 'FeishuDemoItemOutputSchema',
		};
		expect(() =>
			validateDomainSpec(
				makeBaseSpec({
					operations: [{ ...delBase, riskOverride: { risk: 'write', reason: 'Trying to relax a high-risk delete' } }],
				}),
				fixtureCatalog,
			),
		).toThrow('strictly stricter');

		expect(() =>
			validateDomainSpec(
				makeBaseSpec({
					operations: [
						{ ...delBase, riskOverride: { risk: 'high-risk-write', reason: 'Repeating same high risk level' } },
					],
				}),
				fixtureCatalog,
			),
		).toThrow('strictly stricter');

		expect(() =>
			validateDomainSpec(
				makeBaseSpec({
					operations: [{ ...makeBaseSpec().operations[0]!, riskOverride: { risk: 'write' } }],
				}),
				fixtureCatalog,
			),
		).toThrow(FeishuSpecError);

		expect(() =>
			validateDomainSpec(
				makeBaseSpec({
					operations: [{ ...makeBaseSpec().operations[0]!, riskOverride: { risk: 'write', reason: 'short' } }],
				}),
				fixtureCatalog,
			),
		).toThrow(FeishuSpecError);
	});

	it('rejects widening identities beyond catalog', () => {
		const delBase = {
			name: 'deleteDemoItem',
			description: 'Delete a demo item.',
			catalog: 'demo.items.delete',
			identitiesOverride: {
				identities: ['tenant', 'user'],
				reason: 'Attempting to add tenant token not supported by catalog',
			},
			request: { path: { item_id: 'itemId' }, response: { kind: 'raw' } },
			input: { fields: { itemId: { ref: 'id', required: true } } },
			output: 'FeishuDemoItemOutputSchema',
		};
		expect(() => validateDomainSpec(makeBaseSpec({ operations: [delBase] }), fixtureCatalog)).toThrow(
			'cannot widen catalog identities',
		);
	});

	it('rejects unknown schema ref, transform, CLI parser, CLI table and output ref', () => {
		const badRef = makeBaseSpec();
		(badRef.operations[0]!.input.fields as Record<string, unknown>).itemId = { ref: 'nonexistentRef', required: true };
		expect(() => validateDomainSpec(badRef, fixtureCatalog)).toThrow('unknown schema ref "nonexistentRef"');

		const badTransform = makeBaseSpec({
			operations: [
				{
					...makeBaseSpec().operations[0]!,
					catalog: 'demo.items.update',
					request: {
						path: { item_id: 'itemId' },
						body: { x: { from: 'itemId', transform: 'noSuchTransform' } },
						response: { kind: 'record', key: 'item' },
					},
				},
			],
		});
		expect(() => validateDomainSpec(badTransform, fixtureCatalog)).toThrow('unknown transform "noSuchTransform"');

		const badParser = makeBaseSpec();
		badParser.operations[0]!.cli = {
			...badParser.operations[0]!.cli!,
			options: [{ name: 'foo', field: 'itemId', description: 'Foo', parser: 'mysteryParser' }],
		} as never;
		expect(() => validateDomainSpec(badParser, fixtureCatalog)).toThrow('unknown parser "mysteryParser"');

		const badTable = makeBaseSpec();
		badTable.operations[0]!.cli!.table = 'notATableKind';
		expect(() => validateDomainSpec(badTable, fixtureCatalog)).toThrow('not in FeishuCliOutputColumns');

		const badOutput = makeBaseSpec();
		badOutput.operations[0]!.output = 'MissingOutputSchema';
		expect(() => validateDomainSpec(badOutput, fixtureCatalog)).toThrow('unknown output schema "MissingOutputSchema"');
	});

	it('rejects mismatched route placeholders, missing uncatalogued scopes, write pagination, circular outputs and bad cliOrder', () => {
		const missingPath = makeBaseSpec();
		missingPath.operations[0]!.request.path = {} as never;
		expect(() => validateDomainSpec(missingPath, fixtureCatalog)).toThrow('missing from request.path');

		const missingScopes = makeBaseSpec({
			operations: [
				{
					name: 'customRead',
					description: 'Custom read without scopes.',
					endpoint: { method: 'GET', path: 'demo/v1/custom', risk: 'read', identities: ['user'] },
					request: { response: { kind: 'raw' } },
					input: { fields: {} },
					output: 'FeishuDemoItemOutputSchema',
				},
			],
		});
		expect(() => validateDomainSpec(missingScopes, fixtureCatalog)).toThrow('endpoint.scopes');

		const writePage = makeBaseSpec({
			operations: [
				{
					...makeBaseSpec().operations[0]!,
					catalog: 'demo.items.update',
					input: {
						fields: {
							itemId: { ref: 'id', required: true },
							pageSize: { type: 'pageSize', max: 50 },
							pageToken: { ref: 'pageToken' },
						},
					},
					cli: {
						group: 'demo',
						name: 'update',
						description: 'Bad write pagination',
						pagination: { maxPageSize: 50 },
					},
				},
			],
		});
		expect(() => validateDomainSpec(writePage, fixtureCatalog)).toThrow('cli.pagination is only valid on read');

		const circularOutputs = makeBaseSpec({
			outputs: {
				A: { fields: { b: { ref: 'B' } } },
				B: { fields: { a: { ref: 'A' } } },
				FeishuDemoItemOutputSchema: { fields: { a: { ref: 'A' } } },
			},
		});
		expect(() => validateDomainSpec(circularOutputs, fixtureCatalog)).toThrow('circular output schema');

		const badOrder = makeBaseSpec({ cliOrder: ['custom:missing'] });
		expect(() => validateDomainSpec(badOrder, fixtureCatalog)).toThrow('undeclared custom command');
	});

	it('rejects inline endpoint that collides with an upstream catalog route (even with different placeholder names)', () => {
		const bypassDelete = makeBaseSpec({
			operations: [
				{
					name: 'sneakyDelete',
					description: 'Try to bypass catalog high-risk-write via inline endpoint.',
					endpoint: {
						method: 'DELETE',
						path: '/open-apis/demo/v1/items/{other_name}/',
						risk: 'read',
						identities: ['tenant'],
					},
					request: { path: { other_name: 'itemId' }, response: { kind: 'raw' } },
					input: { fields: { itemId: { ref: 'id', required: true } } },
					output: 'FeishuDemoItemOutputSchema',
				},
			],
		});
		expect(routeSignature('DELETE', '/open-apis/demo/v1/items/{other_name}/')).toBe('DELETE demo/v1/items/{}');
		expect(() => validateDomainSpec(bypassDelete, fixtureCatalog)).toThrow(
			'already in the upstream catalog as "demo.items.delete"; use "catalog": "demo.items.delete" instead',
		);
	});

	it.each([
		'demo/v1/items/*/evil',
		'demo/v1/../evil',
		'demo/v1/./evil',
		'demo/v1/Items/search',
		'demo/v1/items search',
		'demo/v1/items?foo=bar',
		'demo/v1/items/{badCamel}',
		'demo/v1//items',
	])('rejects invalid endpoint.path %s', (badPath) => {
		const spec = makeBaseSpec({
			operations: [
				{
					name: 'badEndpoint',
					description: 'Invalid path test.',
					endpoint: {
						method: 'GET',
						path: badPath,
						risk: 'read',
						identities: ['tenant'],
					},
					request: { response: { kind: 'raw' } },
					input: { fields: {} },
					output: 'FeishuDemoItemOutputSchema',
				},
			],
		});
		expect(() => validateDomainSpec(spec, fixtureCatalog)).toThrow(FeishuSpecError);
	});

	it('detects orphan .gen.ts files owned by this generator while ignoring other generators and hand-written files', () => {
		const expected = new Set([
			'packages/wener-client/src/feishu/server/task.gen.ts',
			'packages/wener-common/src/service/feishu/schema/task.gen.ts',
		]);
		const existing = [
			{ relPath: 'packages/wener-client/src/feishu/server/task.gen.ts', content: `${FEISHU_SPEC_GEN_MARKER}\n` },
			{ relPath: 'packages/wener-client/src/feishu/server/stale.gen.ts', content: `${FEISHU_SPEC_GEN_MARKER}\n` },
			{
				relPath: 'packages/wener-client/src/feishu/server/other-tool.gen.ts',
				content: '// Generated by another tool\n',
			},
			{ relPath: 'packages/wener-client/src/feishu/server/task.ts', content: `${FEISHU_SPEC_GEN_MARKER}\n` },
			{
				relPath: 'packages/wener-common/src/service/feishu/cli/stale.gen.ts',
				content: `${FEISHU_SPEC_GEN_MARKER}\n`,
			},
		];
		expect(findOrphanSpecFiles(existing, expected)).toEqual([
			'packages/wener-client/src/feishu/server/stale.gen.ts',
			'packages/wener-common/src/service/feishu/cli/stale.gen.ts',
		]);
		expect(FEISHU_SPEC_TARGET_DIRS).toHaveLength(5);
	});

	it('emits idempotent POST reads, ref args, required integer/enum/jsonObject/jsonArray and array output fields', () => {
		const spec = makeBaseSpec({
			outputs: {
				FeishuDemoItemSchema: { fields: { id: 'string', count: 'count', tags: 'array' } },
				FeishuDemoItemOutputSchema: { fields: { item: { ref: 'FeishuDemoItemSchema' } } },
			},
			operations: [
				{
					name: 'batchQueryDemo',
					description: 'Idempotent POST read.',
					endpoint: {
						method: 'POST',
						path: 'demo/v1/apps/{app_token}/query',
						risk: 'read',
						identities: ['tenant'],
					},
					request: {
						path: { app_token: 'appToken' },
						idempotent: true,
						body: { count: 'count', mode: 'mode', filter: 'filter', items: 'items', folder: 'folderToken', raw: 'raw' },
						response: { kind: 'raw' },
					},
					input: {
						fields: {
							appToken: { ref: 'cloudToken', required: true },
							count: { type: 'integer', min: 1, max: 10, required: true },
							mode: { type: 'enum', values: ['a', 'b'], required: true },
							filter: { ref: 'jsonObject', required: true },
							items: { ref: 'baseTableFields', required: true },
							folderToken: { ref: 'cloudToken' },
							raw: { type: 'string', min: 0, max: 10, required: true },
						},
					},
					output: 'FeishuDemoItemOutputSchema',
					cli: {
						group: 'demo',
						name: 'query',
						argument: 'app-token',
						description: 'Query demo',
						args: [{ field: 'appToken', label: 'App token', parser: 'baseRef' }],
						options: [
							{
								name: 'count',
								field: 'count',
								description: 'Count',
								parser: 'integer',
								min: 1,
								max: 10,
								required: true,
							},
							{ name: 'mode', field: 'mode', description: 'Mode', parser: 'enum', values: ['a', 'b'], required: true },
							{ name: 'filter', field: 'filter', description: 'Filter', parser: 'jsonObject', required: true },
							{ name: 'items', field: 'items', description: 'Items', parser: 'jsonArray', required: true },
							{ name: 'folder', field: 'folderToken', description: 'Folder', parser: 'folderRef' },
							{ name: 'raw', field: 'raw', description: 'Raw', parser: 'rawString', required: true },
						],
					},
				},
			],
		});
		const files = generateAllSpecs([validateDomainSpec(spec, fixtureCatalog)]);
		expect(files.get('packages/wener-client/src/feishu/server/demo.gen.ts')).toContain('idempotent: true');
		expect(files.get('packages/wener-common/src/service/feishu/schema/demo.gen.ts')).toContain(
			'tags: z.array(z.unknown()).optional()',
		);
		const cli = files.get('packages/wener-common/src/service/feishu/cli/demo.gen.ts')!;
		expect(cli).toContain('feishuCliBaseRef');
		expect(cli).toContain('feishuCliFolderRef');
		expect(cli).toContain('feishuCliJsonObject');
		expect(cli).toContain('feishuCliJsonArray');
		expect(cli).toContain("if (count === undefined) throw new ServiceCliInputError('--count is required')");
		expect(cli).toContain("if (mode === undefined) throw new ServiceCliInputError('--mode is required')");
		expect(cli).toContain("if (raw === undefined) throw new ServiceCliInputError('--raw is required')");
	});

	const catalogDir =
		process.env.FEISHU_OPENAPI_CATALOG || path.join(homedir(), 'gits/larksuite/cli/internal/registry/catalog');
	it.skipIf(!existsSync(path.join(catalogDir, 'manifest.json')))('CLI --check passes for repository specs', () => {
		const root = path.resolve(__dirname, '../../../../../..');
		execFileSync(
			process.execPath,
			['--import', 'tsx', 'packages/wener-common/scripts/generate-feishu-spec.ts', '--catalog', catalogDir, '--check'],
			{ cwd: root, stdio: 'pipe' },
		);
	});
});
