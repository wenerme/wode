import { createHash } from 'node:crypto';
import {
	closeSync,
	constants,
	fstatSync,
	linkSync,
	lstatSync,
	mkdtempSync,
	openSync,
	readdirSync,
	readSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';

const workspaces = new Map(
	['ai', 'utils', 'common', 'server', 'console'].map((name) => [`@wener/${name}`, `wener-${name}`]),
);
const packedPlanName = 'publish-plan.json';
const manifestName = 'release-manifest.json';
const releaseKeys = ['kind', 'name', 'version', 'access', 'tag'];
const jsonLimit = 1024 * 1024;
const tarballLimit = 64 * 1024 * 1024;
const tarLimit = 128 * 1024 * 1024;
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

class ReleaseGuardError extends Error {
	constructor(code, message) {
		super(message);
		this.name = 'ReleaseGuardError';
		this.code = code;
	}
}

function requireThat(condition, code, message) {
	if (!condition) throw new ReleaseGuardError(code, message);
}

function isObject(value) {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function exactKeys(value, keys, label) {
	requireThat(
		isObject(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key)),
		'SCHEMA',
		`Unexpected fields in ${label}`,
	);
}

function readJson(bytes, label) {
	let text;
	let value;
	try {
		text = utf8.decode(bytes);
		value = JSON.parse(text);
	} catch {
		throw new ReleaseGuardError('JSON', `Invalid JSON in ${label}`);
	}
	// JSON.parse accepts repeated keys. Scan the already validated tokens so an
	// ambiguous approval or manifest is never accepted (including escaped keys).
	const objects = [];
	for (const [token, key] of text.matchAll(/("(?:[^"\\]|\\.)*")\s*:|"(?:[^"\\]|\\.)*"|[{}]/gs)) {
		if (token === '{') objects.push(new Set());
		else if (token === '}') objects.pop();
		else if (key) {
			const object = objects.at(-1);
			const name = JSON.parse(key);
			requireThat(!object.has(name), 'JSON', `Duplicate JSON key in ${label}`);
			object.add(name);
		}
	}
	return value;
}

function directory(path) {
	requireThat(
		lstatSync(path).isDirectory() && realpathSync(path) === path,
		'FILES',
		`Not a directory without symlinks: ${path}`,
	);
	return path;
}

function regularBytes(path, limit) {
	requireThat(
		lstatSync(path).isFile() && realpathSync(path) === path,
		'FILES',
		`Not a regular file without symlinks: ${path}`,
	);
	const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		const stat = fstatSync(fd);
		const { size } = stat;
		requireThat(stat.isFile(), 'FILES', `Not a regular file: ${path}`);
		requireThat(size <= limit, 'FILES', `File exceeds size limit: ${path}`);
		const bytes = Buffer.alloc(size + 1);
		let offset = 0;
		while (offset < bytes.length) {
			const length = readSync(fd, bytes, offset, bytes.length - offset, offset);
			if (length === 0) break;
			offset += length;
		}
		requireThat(offset === size, 'FILES', `File size changed while reading: ${path}`);
		return bytes.subarray(0, size);
	} finally {
		closeSync(fd);
	}
}

function sha256(bytes, encoding = 'hex') {
	return createHash('sha256').update(bytes).digest(encoding);
}

function parseExpected(csv) {
	const expected = new Map();
	for (const token of csv.split(',')) {
		const match = /^(@wener\/[a-z]+)@((?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*))$/.exec(token);
		requireThat(
			match?.[0] === token && workspaces.has(match[1]),
			'EXPECTED',
			'Expected exact @wener/name@x.y.z entries for approved workspaces',
		);
		const [, name, version] = match;
		requireThat(!expected.has(name), 'EXPECTED', `Duplicate expected package: ${name}`);
		expected.set(name, version);
	}
	return expected;
}

function validatePackage(pkg, name, version, label) {
	requireThat(
		isObject(pkg) && pkg.name === name && pkg.version === version,
		'PACKAGE',
		`Package identity mismatch in ${label}: expected ${name}@${version}`,
	);
	requireThat(
		!Object.hasOwn(pkg, 'private') || pkg.private === false,
		'PACKAGE',
		`Private or invalid package in ${label}`,
	);
	const config = Object.hasOwn(pkg, 'publishConfig') ? pkg.publishConfig : {};
	requireThat(isObject(config), 'PACKAGE', `Invalid publishConfig in ${label}`);
	for (const source of [pkg, config]) {
		for (const [key, value] of Object.entries(source)) {
			if (!/^(?:@[^:]+:)?registry$/i.test(key)) continue;
			requireThat(
				value === 'https://registry.npmjs.org' || value === 'https://registry.npmjs.org/',
				'PACKAGE',
				`Non-npm registry in ${label}`,
			);
		}
	}
	requireThat(
		(!Object.hasOwn(config, 'access') || config.access === 'public') &&
			(!Object.hasOwn(config, 'tag') || config.tag === 'latest') &&
			!Object.hasOwn(config, 'directory'),
		'PACKAGE',
		`Unsupported publishConfig in ${label}`,
	);
}

function validatePlan(bytes, expected, packed) {
	const label = packed ? 'packed plan' : 'original plan';
	const doc = readJson(bytes, label);
	exactKeys(doc, ['version', 'plan'], label);
	requireThat(doc.version === 1, 'SCHEMA', `Unsupported ${label} version`);
	requireThat(Array.isArray(doc.plan) && doc.plan.length > 0, 'SCHEMA', `Empty or malformed ${label}`);
	const seen = new Set();
	const keys = packed ? [...releaseKeys, 'tarball'] : releaseKeys;
	const groups = doc.plan.map((group) => {
		requireThat(Array.isArray(group) && group.length > 0, 'SCHEMA', `Expected nonempty groups in ${label}`);
		return group.map((entry) => {
			requireThat(
				isObject(entry) && entry.kind === 'publish',
				'SCHEMA',
				`Only publish entries are allowed in ${label}`,
			);
			exactKeys(entry, keys, `${label} entry`);
			const { kind, name, version, access, tag, tarball } = entry;
			requireThat(
				access === 'public' && tag === 'latest',
				'RELEASE',
				`Only public latest entries are allowed in ${label}`,
			);
			requireThat(expected.has(name) && version === expected.get(name), 'EXPECTED', `Unapproved release in ${label}`);
			requireThat(!seen.has(name), 'EXPECTED', `Duplicate release for ${name} in ${label}`);
			seen.add(name);
			if (packed) exactKeys(tarball, ['path', 'integrity'], 'tarball');
			return { release: { kind, name, version, access, tag }, tarball };
		});
	});
	requireThat(seen.size === expected.size, 'EXPECTED', `Missing expected release in ${label}`);
	return groups;
}

// Read only the normal USTAR/GNU file and directory entries produced by pack.
// Reject extension headers (which can change paths/sizes), links and aliases;
// never extract an archive or let it choose any filesystem path.
function tarPackageJson(compressed, label) {
	let tar;
	try {
		const result = gunzipSync(compressed, { maxOutputLength: tarLimit, info: true });
		// zlib may stop at zero padding and silently ignore everything after it.
		// An npm artifact must be completely consumed, not just have a valid prefix.
		requireThat(result.engine.bytesWritten === compressed.length, 'TAR', `Unconsumed gzip bytes in ${label}`);
		tar = result.buffer;
	} catch {
		throw new ReleaseGuardError('TAR', `Invalid or oversized gzip in ${label}`);
	}
	const check = (ok) => requireThat(ok, 'TAR', `Unsupported or malformed tar in ${label}`);
	const number = (bytes) => {
		const match = /^ *([0-7]+)[\0 ]*$/.exec(bytes.toString('latin1'));
		check(match);
		return Number.parseInt(match[1], 8);
	};
	const text = (bytes) => {
		const nul = bytes.indexOf(0);
		check(nul === -1 || bytes.subarray(nul).every((byte) => byte === 0));
		try {
			return utf8.decode(nul === -1 ? bytes : bytes.subarray(0, nul));
		} catch {
			throw new ReleaseGuardError('TAR', `Invalid tar pathname encoding in ${label}`);
		}
	};
	let pkg;
	let offset = 0;
	const paths = new Map();
	const impliedDirs = new Set();
	check(tar.length % 512 === 0);
	while (offset + 512 <= tar.length) {
		const header = tar.subarray(offset, offset + 512);
		if (header.every((byte) => byte === 0)) break;
		const magic = header.toString('latin1', 257, 265);
		check(magic === 'ustar\0' + '00' || magic === 'ustar  \0');
		const checksum = header.reduce((sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte), 0);
		check(checksum === number(header.subarray(148, 156)));
		const type = header[156];
		check(type === 0 || type === 48 || type === 53); // regular file or directory
		const size = number(header.subarray(124, 136));
		check(type !== 53 || size === 0);
		const prefix = magic === 'ustar\0' + '00' ? text(header.subarray(345, 500)) : '';
		const name = text(header.subarray(0, 100));
		let path = prefix ? `${prefix}/${name}` : name;
		if (type === 53 && path.endsWith('/')) path = path.slice(0, -1);
		check(
			(path.startsWith('package/') || (type === 53 && path === 'package')) &&
				!/[\x00-\x1f\x7f\\]/.test(path) &&
				path.split('/').every((part) => part && part !== '.' && part !== '..') &&
				!paths.has(path),
		);
		const isDirectory = type === 53;
		// Reject file/directory collisions regardless of arrival order. Explicit
		// directory entries may legitimately appear after their children.
		check(isDirectory || !impliedDirs.has(path));
		for (let i = path.indexOf('/'); i !== -1; i = path.indexOf('/', i + 1)) {
			const ancestor = path.slice(0, i);
			check(paths.get(ancestor) !== false);
			impliedDirs.add(ancestor);
		}
		paths.set(path, isDirectory);
		const start = offset + 512;
		offset = start + Math.ceil(size / 512) * 512;
		check(offset <= tar.length);
		if (path === 'package/package.json') {
			check(type !== 53 && size > 0 && size <= jsonLimit);
			pkg = tar.subarray(start, start + size);
		}
	}
	check(tar.length - offset >= 1024 && tar.subarray(offset).every((byte) => byte === 0));
	requireThat(pkg, 'TAR', `Missing package/package.json in ${label}`);
	return readJson(pkg, label);
}

function exactContents(path, names) {
	const files = readdirSync(path);
	requireThat(
		files.length === names.size && files.every((file) => names.has(file)),
		'FILES',
		`Unexpected or missing pack files in ${path}`,
	);
}

function writeManifest(packDir, bytes) {
	// Publish the local manifest atomically without replacing an existing file.
	const tmpDir = mkdtempSync(join(packDir, '.release-manifest-'));
	try {
		const tmpFile = join(tmpDir, manifestName);
		writeFileSync(tmpFile, bytes, { flag: 'wx' });
		linkSync(tmpFile, join(packDir, manifestName));
	} finally {
		rmSync(tmpDir, { recursive: true, force: true });
	}
}

function parseArgs([mode, ...args]) {
	const flags = ['--workspace', '--plan', '--expected'];
	if (mode === 'pack' || mode === 'verify') flags.push('--pack-dir', '--sha');
	requireThat(
		['plan', 'pack', 'verify'].includes(mode) && args.length === flags.length * 2,
		'USAGE',
		'Usage: npm-release-plan.mjs plan|pack|verify --workspace DIR --plan FILE --expected CSV [--pack-dir DIR --sha SHA]',
	);
	const values = new Map();
	for (let i = 0; i < args.length; i += 2) {
		const [flag, value] = [args[i], args[i + 1]];
		requireThat(
			flags.includes(flag) && !values.has(flag) && value && !value.startsWith('--'),
			'USAGE',
			'Unknown, duplicate or missing option',
		);
		values.set(flag, value);
	}
	return { mode, values };
}

export function checkReleasePlan(args) {
	const { mode, values } = parseArgs(args);
	const expected = parseExpected(values.get('--expected'));
	const workspace = directory(resolve(values.get('--workspace')));
	const originalPath = resolve(values.get('--plan'));
	const originalBytes = regularBytes(originalPath, jsonLimit);
	const original = validatePlan(originalBytes, expected, false);
	const packagesDir = directory(join(workspace, 'packages'));
	for (const [name, version] of expected) {
		const path = join(directory(join(packagesDir, workspaces.get(name))), 'package.json');
		validatePackage(readJson(regularBytes(path, jsonLimit), path), name, version, path);
	}
	if (mode === 'plan') return;

	const sha = values.get('--sha');
	requireThat(sha.length === 40 && !/[^a-f0-9]/.test(sha), 'SHA', 'Expected a 40-character lowercase hexadecimal SHA');
	const packDir = directory(resolve(values.get('--pack-dir')));
	requireThat(!originalPath.startsWith(`${packDir}/`), 'FILES', 'Keep the original plan outside the pack directory');
	const rootNames = new Set([packedPlanName, 'packages']);
	if (mode === 'verify') rootNames.add(manifestName);
	exactContents(packDir, rootNames);
	const packedBytes = regularBytes(join(packDir, packedPlanName), jsonLimit);
	const packed = validatePlan(packedBytes, expected, true);
	const releasesOnly = (groups) => groups.map((group) => group.map(({ release }) => release));
	requireThat(
		JSON.stringify(releasesOnly(packed)) === JSON.stringify(releasesOnly(original)),
		'PACK',
		'Packed plan differs from original release fields, groups or order',
	);

	const packPackagesDir = directory(join(packDir, 'packages'));
	const entries = packed.flat().map(({ release: { name, version }, tarball }) => {
		const filename = `${workspaces.get(name)}-${version}.tgz`;
		const path = `packages/${filename}`;
		requireThat(tarball.path === path, 'PACK', `Noncanonical tarball path for ${name}`);
		return { name, version, filename, path, integrity: tarball.integrity };
	});
	exactContents(packPackagesDir, new Set(entries.map(({ filename }) => filename)));
	const tarballs = entries.map(({ name, version, filename, path, integrity }) => {
		const bytes = regularBytes(join(packPackagesDir, filename), tarballLimit);
		const digest = createHash('sha256').update(bytes).digest();
		requireThat(
			integrity === `sha256-${digest.toString('base64')}`,
			'INTEGRITY',
			`Tarball integrity mismatch for ${name}`,
		);
		validatePackage(tarPackageJson(bytes, path), name, version, path);
		return { name, version, path, sha256: digest.toString('hex') };
	});
	const manifest = Buffer.from(
		`${JSON.stringify(
			{
				version: 1,
				sha,
				originalPlanSha256: sha256(originalBytes),
				packedPlanSha256: sha256(packedBytes),
				tarballs,
			},
			null,
			2,
		)}\n`,
	);
	if (mode === 'pack') writeManifest(packDir, manifest);
	else
		requireThat(
			regularBytes(join(packDir, manifestName), jsonLimit).equals(manifest),
			'MANIFEST',
			'Release manifest does not match the supplied SHA, plans and tarballs',
		);
}

if (import.meta.main ?? true) {
	try {
		checkReleasePlan(process.argv.slice(2));
	} catch (error) {
		console.error(`npm-release-plan [${error.code ?? 'ERROR'}]: ${error.message}`);
		process.exitCode = 1;
	}
}
