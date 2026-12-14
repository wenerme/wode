#!/usr/bin/env node
/**
 * Generate Linear client operations, schemas, contracts, handlers, CLI commands, and metadata from JSON specs.
 *
 * Source: `packages/wener-common/src/service/linear/specs/<domain>.json` + `specs/schema-snapshot.json`.
 *
 * Usage:
 *   node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
 *   node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --check
 *   node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --update-snapshot [--sdl <path>]
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	extractLinearSchemaSnapshot,
	findOrphanLinearSpecFiles,
	generateAllLinearSpecs,
	LINEAR_SPEC_TARGET_DIRS,
	type LinearSchemaSnapshot,
	LinearSchemaSnapshotSchema,
	LinearSpecError,
	validateLinearDomainSpec,
} from '../src/service/linear/specs/codegen';

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const DEFAULT_SDL_SOURCE_LABEL = 'schpet/linear-cli/graphql/schema.graphql';

function sha256Hex(content: string): string {
	return createHash('sha256').update(content, 'utf8').digest('hex');
}

function parseArgs(argv: string[]) {
	let mode: 'write' | 'check' | 'update-snapshot' | undefined;
	let sdl: string | undefined;
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i]!;
		if (arg === '--write') mode = 'write';
		else if (arg === '--check') mode = 'check';
		else if (arg === '--update-snapshot') mode = 'update-snapshot';
		else if (arg === '--sdl') sdl = argv[++i];
		else if (arg.startsWith('--sdl=')) sdl = arg.slice('--sdl='.length);
		else throw new Error(`Unknown argument: ${arg}`);
	}
	if (!mode) throw new Error('Usage: generate-linear-spec.ts --write|--check|--update-snapshot [--sdl <path>]');
	const defaultSdl = path.join(homedir(), 'gits/schpet/linear-cli/graphql/schema.graphql');
	const envSdl = process.env.LINEAR_GRAPHQL_SCHEMA || process.env.LINEAR_GRAPHQL_SDL;
	return {
		mode,
		sdlExplicit: Boolean(sdl || envSdl),
		sdl: path.resolve(sdl || envSdl || defaultSdl),
	};
}

function buildSnapshotWithMeta(sdlPath: string, sdlContent: string): LinearSchemaSnapshot {
	const extracted = extractLinearSchemaSnapshot(sdlContent);
	const source = sdlPath.endsWith(DEFAULT_SDL_SOURCE_LABEL) ? DEFAULT_SDL_SOURCE_LABEL : path.basename(sdlPath);
	return {
		meta: {
			source,
			sha256: sha256Hex(sdlContent),
		},
		...extracted,
	};
}

function main() {
	const args = parseArgs(process.argv.slice(2));
	const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
	const specsDir = path.join(repoRoot, 'packages/wener-common/src/service/linear/specs');
	const snapshotPath = path.join(specsDir, 'schema-snapshot.json');

	if (args.mode === 'update-snapshot') {
		if (!existsSync(args.sdl)) {
			throw new Error(`GraphQL SDL not found at ${args.sdl}: pass --sdl <path> or set LINEAR_GRAPHQL_SCHEMA`);
		}
		const sdlContent = readFileSync(args.sdl, 'utf8');
		const snapshot = buildSnapshotWithMeta(args.sdl, sdlContent);
		mkdirSync(specsDir, { recursive: true });
		writeFileSync(snapshotPath, `${JSON.stringify(snapshot, null, '\t')}\n`, 'utf8');
		console.log(
			`Updated schema-snapshot.json (${Object.keys(snapshot.query).length} queries, ${Object.keys(snapshot.mutation).length} mutations, sha256=${snapshot.meta!.sha256.slice(0, 12)})`,
		);
		return;
	}

	if (!existsSync(snapshotPath)) {
		throw new Error(`Missing ${snapshotPath}; run with --update-snapshot first`);
	}
	const snapshot = LinearSchemaSnapshotSchema.parse(JSON.parse(readFileSync(snapshotPath, 'utf8')));

	// In --check mode, verify snapshot freshness against local SDL when available; skip gracefully in CI without SDL.
	if (args.mode === 'check' && existsSync(args.sdl)) {
		const sdlContent = readFileSync(args.sdl, 'utf8');
		const actualHash = sha256Hex(sdlContent);
		const fresh = extractLinearSchemaSnapshot(sdlContent);
		const sameFields =
			JSON.stringify(snapshot.query) === JSON.stringify(fresh.query) &&
			JSON.stringify(snapshot.mutation) === JSON.stringify(fresh.mutation);
		if (snapshot.meta?.sha256 !== actualHash || !sameFields) {
			console.error(
				'Linear schema-snapshot.json is out of date with local GraphQL SDL; run generate-linear-spec.ts --update-snapshot',
			);
			process.exit(1);
		}
	} else if (args.mode === 'check' && args.sdlExplicit) {
		throw new Error(`GraphQL SDL not found at ${args.sdl}`);
	}

	const specFiles = existsSync(specsDir)
		? readdirSync(specsDir)
				.filter((f) => f.endsWith('.json') && f !== 'schema-snapshot.json')
				.sort(cmp)
		: [];

	const resolvedSpecs = specFiles.map((file) => {
		const fullPath = path.join(specsDir, file);
		const raw = JSON.parse(readFileSync(fullPath, 'utf8'));
		const resolved = validateLinearDomainSpec(raw, snapshot);
		const expectedFile = `${resolved.domain}.json`;
		if (file !== expectedFile) {
			throw new LinearSpecError(
				`Spec file "${file}" declares domain "${resolved.domain}" (expected "${expectedFile}")`,
			);
		}
		return resolved;
	});

	const files = generateAllLinearSpecs(resolvedSpecs);
	const expected = new Set(files.keys());
	const existingGen: { relPath: string; content: string }[] = [];
	for (const relDir of LINEAR_SPEC_TARGET_DIRS) {
		const absDir = path.join(repoRoot, relDir);
		if (!existsSync(absDir)) continue;
		for (const name of readdirSync(absDir)) {
			if (!name.endsWith('.gen.ts')) continue;
			const absPath = path.join(absDir, name);
			existingGen.push({ relPath: `${relDir}/${name}`, content: readFileSync(absPath, 'utf8') });
		}
	}
	const orphans = findOrphanLinearSpecFiles(existingGen, expected);

	if (args.mode === 'check') {
		const diffs: string[] = [];
		for (const orphan of orphans) diffs.push(`orphan: ${orphan}`);
		for (const [relPath, content] of files) {
			const absPath = path.join(repoRoot, relPath);
			if (!existsSync(absPath) || readFileSync(absPath, 'utf8') !== content) {
				diffs.push(`outdated: ${relPath}`);
			}
		}
		if (diffs.length) {
			console.error(`Linear spec generated files are out of date:\n${diffs.join('\n')}`);
			process.exit(1);
		}
		console.log(`Linear spec generated files up to date (${resolvedSpecs.length} domains, ${files.size} files)`);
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
