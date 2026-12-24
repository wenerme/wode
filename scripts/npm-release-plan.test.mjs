import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { checkReleasePlan } from './npm-release-plan.mjs';

const script = fileURLToPath(new URL('./npm-release-plan.mjs', import.meta.url));
const sha = '1234567890abcdef'.repeat(2) + '12345678';
const release = (short, version = '1.2.3') => ({
	kind: 'publish',
	name: `@wener/${short}`,
	version,
	access: 'public',
	tag: 'latest',
});
const packageJson = ({ name, version }, extra = {}) => ({ name, version, ...extra });
const json = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2));
const sha256 = (bytes, encoding = 'hex') => createHash('sha256').update(bytes).digest(encoding);

function tarEntry(name, contents, { type = '0', prefix = '', gnu = false } = {}) {
	const data = Buffer.from(contents);
	const header = Buffer.alloc(512);
	header.write(name, 0, 100);
	header.write('0000644\0', 100);
	header.write('0000000\0', 108);
	header.write('0000000\0', 116);
	header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124);
	header.write('00000000000\0', 136);
	header.fill(32, 148, 156);
	header.write(type, 156);
	header.write(gnu ? 'ustar  \0' : 'ustar\0' + '00', 257);
	header.write(prefix, 345, 155);
	const sum = header.reduce((total, byte) => total + byte, 0);
	header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
	return Buffer.concat([header, data, Buffer.alloc((512 - (data.length % 512)) % 512)]);
}

const tgz = (...entries) => gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)]));
const tarManifest = (entry, extra, options) =>
	tarEntry('package/package.json', JSON.stringify(packageJson(entry, extra)), options);

function fixture(t, groups = [[release('ai'), release('utils', '2.0.0')], [release('common', '3.4.5')]]) {
	const root = mkdtempSync(join(realpathSync(tmpdir()), 'npm-release-plan-'));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const workspace = join(root, 'workspace');
	const original = join(root, 'original.json');
	const packDir = join(root, 'pack');
	const packed = join(packDir, 'publish-plan.json');
	const manifest = join(packDir, 'release-manifest.json');
	const packagesDir = join(packDir, 'packages');
	const doc = { version: 1, plan: groups };
	const releaseList = groups.flat();
	const expected = releaseList.map(({ name, version }) => `${name}@${version}`).join(',');
	const manifestPath = ({ name }) => join(workspace, 'packages', name.replace('@wener/', 'wener-'), 'package.json');
	mkdirSync(packagesDir, { recursive: true });
	for (const entry of releaseList) {
		const path = manifestPath(entry);
		mkdirSync(dirname(path), { recursive: true });
		json(path, packageJson(entry));
	}
	json(original, doc);

	const packDoc = {
		version: 1,
		plan: groups.map((group) =>
			group.map((entry) => {
				const filename = `${entry.name.replace('@wener/', 'wener-')}-${entry.version}.tgz`;
				return { ...entry, tarball: { path: `packages/${filename}` } };
			}),
		),
	};
	const first = packDoc.plan[0][0];
	const firstFile = join(packDir, first.tarball.path);
	function replaceTar(bytes, entry = first) {
		writeFileSync(join(packDir, entry.tarball.path), bytes);
		entry.tarball.integrity = `sha256-${sha256(bytes, 'base64')}`;
		json(packed, packDoc);
	}
	for (const entry of packDoc.plan.flat()) replaceTar(tgz(tarManifest(entry)), entry);

	function args(mode, options = {}) {
		const flags = { '--workspace': workspace, '--plan': original, '--expected': expected };
		if (mode !== 'plan') Object.assign(flags, { '--pack-dir': packDir, '--sha': sha });
		Object.assign(flags, options);
		return [mode, ...Object.entries(flags).flat()];
	}
	const run =
		(...input) =>
		() =>
			checkReleasePlan(args(...input));
	return {
		root,
		args,
		run,
		doc,
		original,
		packed,
		packDir,
		packagesDir,
		packDoc,
		manifest,
		manifestPath,
		first,
		firstFile,
		replaceTar,
	};
}

function passes(check) {
	assert.doesNotThrow(check);
}

function rejects(check, code) {
	assert.throws(check, { name: 'ReleaseGuardError', code });
}

test('Node CLI returns zero for a valid plan and nonzero with a typed diagnostic for invalid approval', (t) => {
	const f = fixture(t);
	const run = (...args) =>
		spawnSync(process.execPath, [script, ...f.args(...args)], {
			cwd: f.root,
			encoding: 'utf8',
			timeout: 15_000,
		});
	const ok = run('plan');
	assert.ifError(ok.error);
	assert.equal(ok.status, 0, ok.stderr);
	const bad = run('plan', { '--expected': '@wener/ai@1.2.4' });
	assert.ifError(bad.error);
	assert.equal(bad.status, 1, bad.stderr);
	assert.match(bad.stderr, /^npm-release-plan \[EXPECTED\]:/);
});

test('plan accepts reordered explicit approval for the five allowed workspaces', (t) => {
	const f = fixture(t, [
		[release('ai'), release('utils')],
		[release('common'), release('server'), release('console')],
	]);
	json(
		f.manifestPath(release('ai')),
		packageJson(release('ai'), {
			private: false,
			publishConfig: {
				registry: 'https://registry.npmjs.org',
				'@wener:registry': 'https://registry.npmjs.org/',
				access: 'public',
				tag: 'latest',
				exports: {},
			},
		}),
	);
	passes(
		f.run('plan', {
			'--expected': '@wener/console@1.2.3,@wener/server@1.2.3,@wener/common@1.2.3,@wener/utils@1.2.3,@wener/ai@1.2.3',
		}),
	);
	assert.ok(!existsSync(f.manifest));
});

test('pack writes a deterministic digest/identity manifest; verify does not rewrite it', (t) => {
	const f = fixture(t);
	const first = f.packDoc.plan[0][0];
	f.replaceTar(
		tgz(
			tarEntry('package/', '', { type: '5', gnu: true }),
			tarEntry('module.js', 'export {};', { prefix: `package/${'long'.repeat(28)}` }),
			tarManifest(first, { publishConfig: { registry: 'https://registry.npmjs.org/' } }, { gnu: true }),
		),
	);
	// Field order is insignificant within each entry (unlike its group and position).
	f.packDoc.plan[0][0] = {
		tarball: first.tarball,
		tag: first.tag,
		kind: first.kind,
		name: first.name,
		access: first.access,
		version: first.version,
	};
	json(f.packed, f.packDoc);
	passes(f.run('pack'));
	const output = readFileSync(f.manifest, 'utf8');
	assert.deepEqual(JSON.parse(output), {
		version: 1,
		sha,
		originalPlanSha256: sha256(readFileSync(f.original)),
		packedPlanSha256: sha256(readFileSync(f.packed)),
		tarballs: f.packDoc.plan.flat().map(({ name, version, tarball: { path } }) => ({
			name,
			version,
			path,
			sha256: sha256(readFileSync(join(f.packDir, path))),
		})),
	});
	const before = statSync(f.manifest);
	passes(f.run('verify'));
	assert.equal(statSync(f.manifest).mtimeMs, before.mtimeMs);
	assert.equal(readFileSync(f.manifest, 'utf8'), output);
	rmSync(f.manifest);
	passes(f.run('pack'));
	assert.equal(readFileSync(f.manifest, 'utf8'), output);
	rejects(f.run('pack'), 'FILES');
	assert.equal(readFileSync(f.manifest, 'utf8'), output);
	assert.deepEqual(readdirSync(f.packDir).sort(), ['packages', 'publish-plan.json', 'release-manifest.json']);
});

for (const [name, csv] of Object.entries({
	empty: '',
	blank: ' ',
	short: '@wener/ai@1.2',
	prerelease: '@wener/ai@1.2.3-next.1',
	metadata: '@wener/ai@1.2.3+build',
	'leading zero': '@wener/ai@01.2.3',
	newline: '@wener/ai@1.2.3\n',
	'trailing comma': '@wener/ai@1.2.3,',
	duplicate: '@wener/ai@1.2.3,@wener/ai@1.2.4',
	'foreign scope': '@foreign/ai@1.2.3',
	'outside upper bound': '@wener/client@1.2.3',
	'non-exact subset': '@wener/ai@1.2.3',
	'non-exact superset': '@wener/ai@1.2.3,@wener/utils@2.0.0,@wener/common@3.4.5,@wener/server@1.2.3',
	'wrong approved version': '@wener/ai@1.2.4,@wener/utils@2.0.0,@wener/common@3.4.5',
})) {
	test(`plan rejects expected CSV: ${name}`, (t) =>
		rejects(fixture(t).run('plan', { '--expected': csv }), csv ? 'EXPECTED' : 'USAGE'));
}

for (const [name, code, edit] of [
	[
		'no groups',
		'SCHEMA',
		(d) => {
			d.plan = [];
		},
	],
	['empty group', 'SCHEMA', (d) => d.plan.push([])],
	[
		'flat plan',
		'SCHEMA',
		(d) => {
			d.plan = d.plan.flat();
		},
	],
	[
		'null entry',
		'SCHEMA',
		(d) => {
			d.plan[0][0] = null;
		},
	],
	[
		'top-level field',
		'SCHEMA',
		(d) => {
			d.extra = true;
		},
	],
	[
		'unknown version',
		'SCHEMA',
		(d) => {
			d.version = 2;
		},
	],
	[
		'string version',
		'SCHEMA',
		(d) => {
			d.version = '1';
		},
	],
	[
		'unknown release field',
		'SCHEMA',
		(d) => {
			d.plan[0][0].extra = true;
		},
	],
	[
		'missing release field',
		'SCHEMA',
		(d) => {
			delete d.plan[0][0].version;
		},
	],
	[
		'restricted release',
		'RELEASE',
		(d) => {
			d.plan[0][0].access = 'restricted';
		},
	],
	[
		'alternate tag',
		'RELEASE',
		(d) => {
			d.plan[0][0].tag = 'next';
		},
	],
	[
		'tag-only release',
		'SCHEMA',
		(d) => {
			d.plan[0][0] = { kind: 'tag-only', name: '@wener/ai', version: '1.2.3' };
		},
	],
	['duplicate release', 'EXPECTED', (d) => d.plan[1].push(d.plan[0][0])],
	['unapproved member of an otherwise approved group', 'EXPECTED', (d) => d.plan[0].push(release('server'))],
	['foreign member of an otherwise approved group', 'EXPECTED', (d) => d.plan[0].push(release('client'))],
]) {
	test(`plan rejects ${name}`, (t) => {
		const f = fixture(t);
		edit(f.doc);
		json(f.original, f.doc);
		rejects(f.run('plan'), code);
	});
}

test('plan rejects malformed JSON and escaped duplicate JSON keys', (t) => {
	const f = fixture(t);
	writeFileSync(f.original, '{"version":1,');
	rejects(f.run('plan'), 'JSON');
	writeFileSync(f.original, JSON.stringify(f.doc).replace('"version":1', '"versi\\u006fn":2,"version":1'));
	rejects(f.run('plan'), 'JSON');
});

test('plan rejects an oversized input file before parsing it', (t) => {
	const f = fixture(t);
	writeFileSync(f.original, Buffer.alloc(1024 * 1024 + 1));
	rejects(f.run('plan'), 'FILES');
});

for (const [name, overrides] of Object.entries({
	'different package name': { name: '@wener/utils' },
	'stale package version': { version: '1.2.2' },
	private: { private: true },
	'malformed private': { private: 'false' },
	'foreign registry': { publishConfig: { registry: 'https://registry.npmjs.org.example.com/' } },
	'insecure registry': { publishConfig: { registry: 'http://registry.npmjs.org/' } },
	'scoped registry override': { publishConfig: { '@wener:registry': 'https://example.invalid/' } },
	'malformed publishConfig': { publishConfig: null },
	'manifest dist-tag': { publishConfig: { tag: 'next' } },
	'manifest access': { publishConfig: { access: 'restricted' } },
	'manifest pack directory': { publishConfig: { directory: '../utils' } },
})) {
	test(`plan rejects workspace manifest: ${name}`, (t) => {
		const f = fixture(t);
		json(f.manifestPath(f.first), packageJson(f.first, overrides));
		rejects(f.run('plan'), 'PACKAGE');
	});
}

test('plan rejects using a workspace symlink instead of the fixed manifest directory', (t) => {
	const f = fixture(t);
	const dir = dirname(f.manifestPath(f.first));
	const external = join(f.root, 'external');
	renameSync(dir, external);
	symlinkSync(external, dir);
	rejects(f.run('plan'), 'FILES');
});

for (const [name, code, edit] of [
	['changed group order', 'PACK', (d) => d.plan.reverse()],
	[
		'changed group boundary',
		'PACK',
		(d) => {
			d.plan = [d.plan.flat()];
		},
	],
	['changed entry order within group', 'PACK', (d) => d.plan[0].reverse()],
	[
		'changed release tag',
		'RELEASE',
		(d) => {
			d.plan[0][0].tag = 'next';
		},
	],
	['added release', 'EXPECTED', (d) => d.plan[0].push({ ...release('server'), tarball: {} })],
	['removed release', 'EXPECTED', (d) => d.plan[0].pop()],
	[
		'unknown packed version',
		'SCHEMA',
		(d) => {
			d.version = 2;
		},
	],
	[
		'unknown tarball field',
		'SCHEMA',
		(d) => {
			d.plan[0][0].tarball.extra = 'unexpected';
		},
	],
	[
		'missing integrity',
		'SCHEMA',
		(d) => {
			delete d.plan[0][0].tarball.integrity;
		},
	],
	[
		'different integrity',
		'INTEGRITY',
		(d) => {
			d.plan[0][0].tarball.integrity = `sha256-${'a'.repeat(43)}=`;
		},
	],
	[
		'encoded traversal',
		'PACK',
		(d) => {
			d.plan[0][0].tarball.path = 'packages/%2e%2e/wener-ai-1.2.3.tgz';
		},
	],
	[
		'traversal',
		'PACK',
		(d) => {
			d.plan[0][0].tarball.path = 'packages/../packages/wener-ai-1.2.3.tgz';
		},
	],
	[
		'absolute path',
		'PACK',
		(d) => {
			d.plan[0][0].tarball.path = '/packages/wener-ai-1.2.3.tgz';
		},
	],
	[
		'foreign tarball filename',
		'PACK',
		(d) => {
			d.plan[0][0].tarball.path = 'packages/wener-utils-2.0.0.tgz';
		},
	],
]) {
	test(`pack rejects ${name} before writing its manifest`, (t) => {
		const f = fixture(t);
		edit(f.packDoc);
		json(f.packed, f.packDoc);
		rejects(f.run('pack'), code);
		assert.ok(!existsSync(f.manifest));
	});
}

for (const [name, pathFor] of Object.entries({
	tarball: (f) => f.firstFile,
	'packed plan': (f) => f.packed,
	'packages directory': (f) => f.packagesDir,
	'pack directory': (f) => f.packDir,
	'original plan': (f) => f.original,
})) {
	test(`pack rejects symlinked ${name}`, (t) => {
		const f = fixture(t);
		const path = pathFor(f);
		const external = join(f.root, 'external');
		renameSync(path, external);
		symlinkSync(external, path);
		rejects(f.run('pack'), 'FILES');
		assert.ok(!existsSync(f.manifest));
	});
}

for (const [name, edit] of [
	['extra root file', (f) => writeFileSync(join(f.packDir, '.extra'), 'x')],
	['extra foreign tarball', (f) => writeFileSync(join(f.packagesDir, 'foreign-0.0.1.tgz'), 'x')],
	['absent tarball', (f) => rmSync(f.firstFile)],
	[
		'directory masquerading as a tarball',
		(f) => {
			rmSync(f.firstFile);
			mkdirSync(f.firstFile);
		},
	],
]) {
	test(`pack rejects ${name}`, (t) => {
		const f = fixture(t);
		edit(f);
		rejects(f.run('pack'), 'FILES');
		assert.ok(!existsSync(f.manifest));
	});
}

for (const [name, code, tar] of [
	['invalid gzip', 'TAR', () => Buffer.from('not gzip')],
	['unconsumed gzip suffix', 'TAR', (f) => Buffer.concat([tgz(tarManifest(f.first)), Buffer.from([0, 1, 2, 3])])],
	['unconsumed gzip zero padding', 'TAR', (f) => Buffer.concat([tgz(tarManifest(f.first)), Buffer.alloc(8)])],
	['truncated tar', 'TAR', (f) => gzipSync(tarManifest(f.first))],
	['trailing archive', 'TAR', (f) => Buffer.concat([tgz(tarManifest(f.first)), tgz(tarManifest(f.first))])],
	['missing tar manifest', 'TAR', () => tgz(tarEntry('package/index.js', 'x'))],
	['duplicate tar manifest', 'TAR', (f) => tgz(tarManifest(f.first), tarManifest(f.first))],
	[
		'file followed by a descendant',
		'TAR',
		(f) => tgz(tarManifest(f.first), tarEntry('package/lib', 'file'), tarEntry('package/lib/index.js', 'child')),
	],
	[
		'descendant followed by its file ancestor',
		'TAR',
		(f) => tgz(tarManifest(f.first), tarEntry('package/lib/index.js', 'child'), tarEntry('package/lib', 'file')),
	],
	['tar manifest symlink', 'TAR', () => tgz(tarEntry('package/package.json', '', { type: '2' }))],
	['tar relative path traversal', 'TAR', (f) => tgz(tarManifest(f.first), tarEntry('package/../outside', 'x'))],
	['tar absolute path', 'TAR', (f) => tgz(tarManifest(f.first), tarEntry('/package/outside', 'x'))],
	[
		'tar unsupported extension',
		'TAR',
		(f) => tgz(tarEntry('package/PaxHeader', '', { type: 'x' }), tarManifest(f.first)),
	],
	['invalid tar manifest JSON', 'JSON', () => tgz(tarEntry('package/package.json', '{'))],
	['foreign tar package', 'PACKAGE', () => tgz(tarManifest(release('console')))],
	['wrong tar version', 'PACKAGE', () => tgz(tarManifest(release('ai', '1.2.4')))],
	['private tar package', 'PACKAGE', (f) => tgz(tarManifest(f.first, { private: true }))],
	[
		'foreign tar registry',
		'PACKAGE',
		(f) => tgz(tarManifest(f.first, { publishConfig: { registry: 'https://example.invalid/' } })),
	],
]) {
	test(`pack rejects ${name} even with matching SHA-256`, (t) => {
		const f = fixture(t);
		f.replaceTar(tar(f));
		rejects(f.run('pack'), code);
		assert.ok(!existsSync(f.manifest));
	});
}

test('pack accepts an explicit directory entry after its children', (t) => {
	const f = fixture(t);
	f.replaceTar(
		tgz(tarManifest(f.first), tarEntry('package/lib/index.js', 'child'), tarEntry('package/lib/', '', { type: '5' })),
	);
	passes(f.run('pack'));
	passes(f.run('verify'));
});

test('pack refuses changed tarball bytes and malformed SHA', (t) => {
	const f = fixture(t);
	for (const value of [sha.slice(1), sha.toUpperCase(), `${sha.slice(1)}\n`, `${sha}\n`]) {
		rejects(f.run('pack', { '--sha': value }), 'SHA');
	}
	writeFileSync(f.firstFile, 'changed');
	rejects(f.run('pack'), 'INTEGRITY');
	assert.ok(!existsSync(f.manifest));
});

test('pack requires the original plan as a separate file outside the pack directory', (t) => {
	const f = fixture(t);
	const nested = join(f.packDir, 'original.json');
	renameSync(f.original, nested);
	rejects(f.run('pack', { '--plan': nested }), 'FILES');
	assert.ok(!existsSync(f.manifest));
});

test('verify rejects a missing, symlinked, or edited manifest without creating or replacing it', (t) => {
	const f = fixture(t);
	rejects(f.run('verify'), 'FILES');
	assert.ok(!existsSync(f.manifest));
	passes(f.run('pack'));
	const external = join(f.root, 'external.json');
	renameSync(f.manifest, external);
	symlinkSync(external, f.manifest);
	rejects(f.run('verify'), 'FILES');
	rmSync(f.manifest);
	writeFileSync(f.manifest, '{}');
	rejects(f.run('verify'), 'MANIFEST');
	assert.equal(readFileSync(f.manifest, 'utf8'), '{}');
});

test('verify binds the approval SHA and raw bytes of both saved plans', (t) => {
	const f = fixture(t);
	passes(f.run('pack'));
	rejects(f.run('verify', { '--sha': '0'.repeat(40) }), 'MANIFEST');
	for (const path of [f.original, f.packed]) {
		const before = readFileSync(path, 'utf8');
		writeFileSync(path, `${before}\n`);
		rejects(f.run('verify'), 'MANIFEST');
		writeFileSync(path, before);
	}
	passes(f.run('verify'));
});

test('verify rechecks tarball integrity, package manifests, and exact pack contents', (t) => {
	const f = fixture(t);
	passes(f.run('pack'));
	const before = readFileSync(f.firstFile);
	writeFileSync(f.firstFile, 'different bytes');
	rejects(f.run('verify'), 'INTEGRITY');
	writeFileSync(f.firstFile, before);
	json(f.manifestPath(f.first), packageJson(f.first, { private: true }));
	rejects(f.run('verify'), 'PACKAGE');
	json(f.manifestPath(f.first), packageJson(f.first));
	writeFileSync(join(f.packagesDir, 'extra.tgz'), 'x');
	rejects(f.run('verify'), 'FILES');
});

test('verify rejects a valid replacement tarball even if the packed plan integrity was updated', (t) => {
	const f = fixture(t);
	passes(f.run('pack'));
	f.replaceTar(tgz(tarManifest(f.first), tarEntry('package/index.js', 'new bytes')));
	rejects(f.run('verify'), 'MANIFEST');
});
