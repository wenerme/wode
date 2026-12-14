#!/usr/bin/env node
/**
 * Generate Feishu domain client, schemas, contract, handlers, CLI commands and shared metadata from JSON specs.
 *
 * Source: `packages/wener-common/src/service/feishu/specs/<domain>.json` + lark-cli catalog snapshot.
 *
 * Usage:
 *   node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
 *   node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --check
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCatalog } from '../../wener-client/scripts/generate-feishu-openapi';
import {
	type CatalogMethodFact,
	FEISHU_SPEC_TARGET_DIRS,
	FeishuSpecError,
	type FeishuSpecHttpMethod,
	type FeishuSpecIdentity,
	type FeishuSpecRisk,
	findOrphanSpecFiles,
	generateAllSpecs,
	normalizeRouteTemplate,
	validateDomainSpec,
} from '../src/service/feishu/specs/codegen';

const HTTP_METHODS = new Set<string>(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const RISK_LEVELS = new Set<string>(['read', 'write', 'high-risk-write']);
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Load upstream lark-cli catalog snapshot into a lookup map by `<service>.<resource>.<method>`. */
export function readCatalogMap(catalogDir: string): Map<string, CatalogMethodFact> {
	const catalog = readCatalog(catalogDir);
	const map = new Map<string, CatalogMethodFact>();
	for (const svc of catalog.services) {
		for (const [resName, res] of Object.entries(svc.resources)) {
			for (const [methodName, method] of Object.entries(res.methods)) {
				const id = `${svc.name}.${resName}.${methodName}`;
				const fullPath = `${svc.servicePath.replace(/\/+$/u, '')}/${method.path.replace(/^\/+/u, '')}`.replace(
					/\/+$/u,
					'',
				);
				const httpMethod = method.httpMethod.toUpperCase();
				if (!HTTP_METHODS.has(httpMethod) || !RISK_LEVELS.has(method.risk)) continue;
				const accessTokens = [...(method.accessTokens ?? [])]
					.filter((token): token is FeishuSpecIdentity => token === 'tenant' || token === 'user')
					.sort(cmp);
				const scopes = [...new Set([...(method.scopes ?? []), ...(method.requiredScopes ?? [])])];
				map.set(id, {
					id,
					httpMethod: httpMethod as FeishuSpecHttpMethod,
					path: fullPath,
					routeTemplate: normalizeRouteTemplate(fullPath),
					risk: method.risk as FeishuSpecRisk,
					accessTokens,
					scopes,
				});
			}
		}
	}
	return map;
}

function parseArgs(argv: string[]) {
	let mode: 'write' | 'check' | undefined;
	let catalog: string | undefined;
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i]!;
		if (arg === '--write') mode = 'write';
		else if (arg === '--check') mode = 'check';
		else if (arg === '--catalog') catalog = argv[++i];
		else if (arg.startsWith('--catalog=')) catalog = arg.slice('--catalog='.length);
		else throw new Error(`Unknown argument: ${arg}`);
	}
	if (!mode) throw new Error('Usage: generate-feishu-spec.ts --write|--check [--catalog <dir>]');
	const defaultCatalog = path.join(homedir(), 'gits/larksuite/cli/internal/registry/catalog');
	return {
		mode,
		catalog: path.resolve(catalog || process.env.FEISHU_OPENAPI_CATALOG || defaultCatalog),
	};
}

function main() {
	const args = parseArgs(process.argv.slice(2));
	const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
	const specsDir = path.join(repoRoot, 'packages/wener-common/src/service/feishu/specs');

	if (!existsSync(path.join(args.catalog, 'manifest.json'))) {
		throw new Error(
			`No lark-cli catalog at ${args.catalog}: pass --catalog <internal/registry/catalog> or set FEISHU_OPENAPI_CATALOG`,
		);
	}
	const catalog = readCatalogMap(args.catalog);
	const specFiles = existsSync(specsDir)
		? readdirSync(specsDir)
				.filter((f) => f.endsWith('.json'))
				.sort(cmp)
		: [];

	const resolvedSpecs = specFiles.map((file) => {
		const fullPath = path.join(specsDir, file);
		const raw = JSON.parse(readFileSync(fullPath, 'utf8'));
		const resolved = validateDomainSpec(raw, catalog);
		const expectedFile = `${resolved.domain}.json`;
		if (file !== expectedFile) {
			throw new FeishuSpecError(
				`Spec file "${file}" declares domain "${resolved.domain}" (expected "${expectedFile}")`,
			);
		}
		return resolved;
	});

	const files = generateAllSpecs(resolvedSpecs);
	const expected = new Set(files.keys());
	const existingGen: { relPath: string; content: string }[] = [];
	for (const relDir of FEISHU_SPEC_TARGET_DIRS) {
		const absDir = path.join(repoRoot, relDir);
		if (!existsSync(absDir)) continue;
		for (const name of readdirSync(absDir)) {
			if (!name.endsWith('.gen.ts')) continue;
			const absPath = path.join(absDir, name);
			existingGen.push({ relPath: `${relDir}/${name}`, content: readFileSync(absPath, 'utf8') });
		}
	}
	const orphans = findOrphanSpecFiles(existingGen, expected);

	if (args.mode === 'check') {
		const diffs: string[] = [];
		for (const orphan of orphans) {
			diffs.push(`orphan: ${orphan}`);
		}
		for (const [relPath, content] of files) {
			const absPath = path.join(repoRoot, relPath);
			if (!existsSync(absPath) || readFileSync(absPath, 'utf8') !== content) {
				diffs.push(`outdated: ${relPath}`);
			}
		}
		if (diffs.length) {
			console.error(`Feishu spec generated files are out of date:\n${diffs.join('\n')}`);
			process.exit(1);
		}
		console.log(`Feishu spec generated files up to date (${resolvedSpecs.length} domains, ${files.size} files)`);
		return;
	}

	for (const orphan of orphans) {
		rmSync(path.join(repoRoot, orphan));
	}
	for (const [relPath, content] of files) {
		const absPath = path.join(repoRoot, relPath);
		mkdirSync(path.dirname(absPath), { recursive: true });
		writeFileSync(absPath, content, 'utf8');
	}
	const removedNote = orphans.length ? `, removed ${orphans.length} orphan(s)` : '';
	console.log(`Wrote ${files.size} files for ${resolvedSpecs.length} domain(s)${removedNote}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
