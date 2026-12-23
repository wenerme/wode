import { chmod, lstat, mkdtemp, readdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeMixins, listCommonFields, type RegionArgs, type RegionValue, renderMixin } from './mixins.ts';

export const DEFAULT_SCHEMA_DIR = fileURLToPath(new URL('../schemas/', import.meta.url));

export interface RenderResult {
	output: string;
	changed: boolean;
	matched: number;
	drift: { line: number; mixin: string }[];
}

// Only the documented SQL arguments are interpreted: key=value, flag, !flag,
// and positional flags. Quotes can contain separators and parentheses.
export function parseRegionArgs(raw = ''): RegionArgs {
	const args: Record<string, RegionValue> = Object.create(null);
	const flags: string[] = [];
	let pos = 0;
	const skipSpace = () => {
		const previous = pos;
		while (pos < raw.length && /\s/u.test(raw[pos])) pos++;
		return pos !== previous;
	};
	const readValue = (): RegionValue => {
		const quote = raw[pos];
		if (quote === "'" || quote === '"') {
			pos++;
			let value = '';
			while (pos < raw.length) {
				const ch = raw[pos++];
				if (ch === quote) {
					if (raw[pos] !== quote) return value;
					pos++;
				} else if (ch === '\\' && (raw[pos] === quote || raw[pos] === '\\')) {
					value += raw[pos++];
					continue;
				}
				value += ch;
			}
			throw new Error('Unterminated quoted argument');
		}
		const value = /^[^\s,="'()[\]{}]+/u.exec(raw.slice(pos))?.[0];
		if (!value) throw new Error(`Expected an argument value at character ${pos + 1}`);
		pos += value.length;
		if (value === 'true' || value === 'false') return value === 'true';
		if (value === 'null') return null;
		if (/^-?\d+(?:\.\d+)?$/u.test(value)) return { decimal: value };
		return value;
	};

	skipSpace();
	while (pos < raw.length) {
		const negated = raw[pos] === '!';
		if (negated) pos++;
		const key = /^[A-Za-z_][A-Za-z0-9_-]*/u.exec(raw.slice(pos))?.[0];
		if (!key) throw new Error(`Expected an argument name at character ${pos + 1}`);
		if (Object.hasOwn(args, key)) throw new Error(`Duplicate argument "${key}"`);
		pos += key.length;
		const afterKey = pos;
		skipSpace();
		if (raw[pos] === '=') {
			if (negated) throw new Error(`Negated argument "${key}" cannot take a value`);
			pos++;
			skipSpace();
			args[key] = readValue();
		} else {
			pos = afterKey;
			args[key] = !negated;
			if (!negated) flags.push(key);
		}
		const separated = skipSpace();
		if (pos >= raw.length) break;
		if (raw[pos] === ',') {
			pos++;
			skipSpace();
			if (pos >= raw.length) throw new Error('Trailing comma in region arguments');
		} else if (!separated) {
			throw new Error(`Expected an argument separator at character ${pos + 1}`);
		}
	}
	return { args, flags };
}

interface QuoteContinuation {
	escapes: boolean;
	newline: boolean;
}

type SqlState =
	| { kind: 'code'; continuation?: QuoteContinuation }
	| { kind: 'string'; escapes: boolean }
	| { kind: 'identifier' }
	| { kind: 'dollar'; tag: string }
	| { kind: 'comment'; depth: number; continuation?: QuoteContinuation };

const CODE: SqlState = { kind: 'code' };
const identifierPart = (char: string | undefined) => char !== undefined && /[\w$\u{80}-\u{10FFFF}]/u.test(char);

// PostgreSQL lexical boundaries, not a SQL parser. In particular a region-like
// line inside a multiline string, dollar quote or nested block comment is data.
function scanSqlLine(text: string, initial: SqlState): { state: SqlState; firstCode?: string } {
	let state = initial;
	let firstCode: string | undefined;
	for (let i = 0; i < text.length; ) {
		const ch = text[i];
		if (state.kind === 'comment') {
			if (text.startsWith('/*', i)) {
				state = { ...state, depth: state.depth + 1 };
				i += 2;
			} else if (text.startsWith('*/', i)) {
				state =
					state.depth === 1 ? { kind: 'code', continuation: state.continuation } : { ...state, depth: state.depth - 1 };
				i += 2;
			} else i++;
			continue;
		}
		if (state.kind === 'dollar') {
			const end = text.indexOf(state.tag, i);
			if (end < 0) break;
			i = end + state.tag.length;
			state = CODE;
			continue;
		}
		if (state.kind === 'string' || state.kind === 'identifier') {
			const quote = state.kind === 'string' ? "'" : '"';
			if (state.kind === 'string' && state.escapes && ch === '\\') i += 2;
			else if (ch === quote && text[i + 1] === quote) i += 2;
			else if (ch === quote) {
				// PostgreSQL concatenates quoted strings separated by a newline.
				// E'...' continuations omit E but retain the original escape mode.
				state =
					state.kind === 'string' ? { kind: 'code', continuation: { escapes: state.escapes, newline: false } } : CODE;
				i++;
			} else i++;
			continue;
		}
		if (text.startsWith('--', i)) break;
		if (text.startsWith('/*', i)) {
			state = { kind: 'comment', depth: 1, continuation: state.continuation };
			i += 2;
			continue;
		}
		if (/[ \t\f\v]/u.test(ch)) {
			i++;
			continue;
		}
		firstCode ??= ch;
		const continued = state.continuation;
		state = CODE; // Any non-whitespace token other than a continuing quote clears the candidate.
		if (ch === "'") {
			const escapes =
				!!(continued?.newline && continued.escapes) ||
				((text[i - 1] === 'E' || text[i - 1] === 'e') && !identifierPart(text[i - 2]));
			state = { kind: 'string', escapes };
		} else if (ch === '"') state = { kind: 'identifier' };
		else if (ch === '$' && !identifierPart(text[i - 1])) {
			const tag = /^\$(?:[A-Za-z_\u{80}-\u{10FFFF}][A-Za-z0-9_\u{80}-\u{10FFFF}]*)?\$/u.exec(text.slice(i))?.[0];
			if (tag) {
				state = { kind: 'dollar', tag };
				i += tag.length;
				continue;
			}
		}
		i++;
	}
	if ((state.kind === 'code' || state.kind === 'comment') && state.continuation) {
		state = { ...state, continuation: { ...state.continuation, newline: true } };
	}
	return { state, firstCode };
}

interface SourceLine {
	text: string;
	eol: string;
	raw: string;
	firstCode?: string;
}

interface Directive {
	name: string;
	indent: string;
	parsed: RegionArgs;
}

interface Region {
	start: number;
	end: number;
	directive: Directive;
}

function atLine(filePath: string, line: number, message: string): Error {
	return new Error(`${filePath || '<input>'}:${line}: ${message}`);
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function parseDirective(body: string, indent: string): Directive | undefined {
	const include = /(?:^|[ \t])include\b/u.exec(body);
	if (!include) return; // Plain editor-folding / unlisted region.
	const call = /^include[ \t]*\((.*)\)[ \t]*$/u.exec(body.slice(include.index).trimStart());
	const parsedName = call && /^([A-Za-z_][A-Za-z0-9_.-]*)[ \t]*(?:,(.*))?$/u.exec(call[1].trim());
	if (!parsedName) throw new Error('Malformed region directive; expected include(mixin[, options...])');
	const rawArgs = parsedName[2];
	if (rawArgs !== undefined && !rawArgs.trim()) throw new Error('Trailing comma after mixin name');
	return { name: parsedName[1], indent, parsed: parseRegionArgs(rawArgs) };
}

function collectRegions(input: string, filePath: string): { lines: SourceLine[]; regions: Region[] } {
	// Keep each original line ending, including mixed LF/CRLF and missing final newline.
	const lines: SourceLine[] = [];
	for (const match of input.matchAll(/([^\r\n]*)(\r\n|\n|\r|$)/gu)) {
		if (match[0]) lines.push({ raw: match[0], text: match[1], eol: match[2] });
	}
	const regions: Region[] = [];
	let open: { start: number; directive?: Directive } | undefined;
	let state = CODE;
	for (const [index, line] of lines.entries()) {
		const text = index === 0 ? line.text.replace(/^\uFEFF/u, '') : line.text;
		if (state.kind === 'code') {
			const start = /^([ \t]*)--[ \t]*region\b(.*)$/u.exec(text);
			if (start) {
				if (open) throw atLine(filePath, index + 1, `Overlapping region (opened at line ${open.start + 1})`);
				try {
					open = { start: index, directive: parseDirective(start[2], start[1]) };
				} catch (error) {
					throw atLine(filePath, index + 1, errorMessage(error));
				}
			} else if (/^[ \t]*--[ \t]*endregion\b/u.test(text)) {
				if (!open) throw atLine(filePath, index + 1, 'Unexpected --endregion without a matching --region');
				if (open.directive) regions.push({ start: open.start, end: index, directive: open.directive });
				open = undefined;
			}
		}
		const scanned = scanSqlLine(text, state);
		state = scanned.state;
		line.firstCode = scanned.firstCode;
	}
	if (open) throw atLine(filePath, open.start + 1, 'Unclosed region; expected --endregion outside strings/comments');
	return { lines, regions };
}

function closesTableNext(lines: SourceLine[], starts: Set<number>, from: number): boolean {
	for (let i = from; i < lines.length; i++) {
		// Adjacent managed regions may still be empty before the first render.
		if (starts.has(i)) return false;
		if (lines[i].firstCode !== undefined) return lines[i].firstCode === ')';
	}
	return false;
}

export function renderRegionTemplate({ input, filePath = '' }: { input: string; filePath?: string }): RenderResult {
	const { lines, regions } = collectRegions(input, filePath);
	const starts = new Set(regions.map((r) => r.start));
	const drift: RenderResult['drift'] = [];
	const parts: string[] = [];
	let from = 0;
	for (const { start, end, directive } of regions) {
		const { name, indent, parsed } = directive;
		let rendered: string;
		try {
			rendered = renderMixin(name, parsed).trimEnd();
			if (!rendered) throw new Error(`Mixin "${name}" rendered an empty region`);
		} catch (error) {
			throw atLine(filePath, start + 1, errorMessage(error));
		}
		const keepComma =
			typeof parsed.args.comma === 'boolean' ? parsed.args.comma : !closesTableNext(lines, starts, end + 1);
		rendered = keepComma ? (rendered.endsWith(',') ? rendered : `${rendered},`) : rendered.replace(/,$/u, '');
		const generated = rendered.split('\n').map((text) => `${text ? indent + text : ''}${lines[start].eol}`);
		const original = lines.slice(start + 1, end).map((line) => line.raw);
		if (original.join('') !== generated.join('')) {
			let first = 0;
			while (first < original.length && first < generated.length && original[first] === generated[first]) first++;
			drift.push({ line: start + 2 + first, mixin: name });
		}
		// Preserve both markers and every byte of the surrounding hand-written SQL.
		parts.push(
			lines
				.slice(from, start + 1)
				.map((line) => line.raw)
				.join(''),
			generated.join(''),
		);
		from = end;
	}
	parts.push(
		lines
			.slice(from)
			.map((line) => line.raw)
			.join(''),
	);
	const output = parts.join('');
	return { output, matched: regions.length, changed: output !== input, drift };
}

async function resolveTargetFiles(targets: string[]): Promise<string[]> {
	const files = new Set<string>();
	async function walk(dir: string): Promise<void> {
		for (const entry of await readdir(dir, { withFileTypes: true })) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) await walk(path);
			else if (entry.isFile() && extname(entry.name) === '.sql') files.add(path);
		}
	}
	for (const target of targets.length ? targets : [DEFAULT_SCHEMA_DIR]) {
		const path = resolve(target);
		const stat = await lstat(path);
		if (stat.isSymbolicLink()) throw new Error(`Refusing symbolic link target: ${path}`);
		const canonical = await realpath(path);
		if (stat.isDirectory()) await walk(canonical);
		else if (stat.isFile() && extname(path) === '.sql') files.add(canonical);
		else throw new Error(`Expected a SQL file or directory: ${path}`);
	}
	return [...files].sort();
}

async function readSql(file: string): Promise<string> {
	// Reject non-UTF-8 input instead of rewriting unrelated bytes as U+FFFD.
	try {
		return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await readFile(file));
	} catch (error) {
		throw atLine(file, 1, errorMessage(error));
	}
}

async function writeAtomically(file: string, output: string): Promise<void> {
	const stat = await lstat(file);
	if (!stat.isFile()) throw new Error(`Not a regular file: ${file}`);
	const dir = await mkdtemp(join(dirname(file), '.render-region-'));
	const temp = join(dir, 'output.sql');
	try {
		await writeFile(temp, output, { encoding: 'utf8', flag: 'wx', mode: stat.mode & 0o777 });
		await chmod(temp, stat.mode & 0o777);
		await rename(temp, file);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

async function main(argv: string[]): Promise<number> {
	let check = false;
	let list = false;
	let positional = false;
	const targets: string[] = [];
	for (const arg of argv) {
		if (positional) targets.push(arg);
		else if (arg === '--') positional = true;
		else if (arg === '--check') check = true;
		else if (arg === '--list') list = true;
		else if (arg === '--help' || arg === '-h') {
			console.log(
				'Usage: bun render-region.ts [--check | --list] [files or directories...]\nDefaults to db/schemas. Without --check, render changed regions in place.',
			);
			return 0;
		} else if (arg.startsWith('-')) throw new Error(`Unknown option: ${arg}`);
		else targets.push(arg);
	}
	if (list) {
		if (check || targets.length) throw new Error('--list does not accept --check or file targets');
		for (const { name, options, positional: params, note } of describeMixins()) {
			console.log(
				`${name}: ${[params, ...options].filter(Boolean).join(', ') || '(no mixin parameters)'}${note ? ` (${note})` : ''}`,
			);
		}
		console.log(`fields: ${listCommonFields().join(', ')}`);
		return 0;
	}
	const files = await resolveTargetFiles(targets);
	const pending: { file: string; input: string; result: RenderResult }[] = [];
	let matched = 0;
	// Preflight *all* selected files before writing any. A malformed later file
	// must not leave earlier files updated and the operation half rendered.
	for (const file of files) {
		const input = await readSql(file);
		const result = renderRegionTemplate({ input, filePath: file });
		matched += result.matched;
		if (result.changed) pending.push({ file, input, result });
	}
	if (check) {
		for (const { file, result } of pending) {
			for (const { line, mixin } of result.drift)
				console.error(`${file}:${line}: Out of date: include(${mixin}); run just render`);
		}
		console.log(`Checked ${files.length} SQL file(s), ${matched} region(s), ${pending.length} outdated file(s).`);
		return pending.length > 0 ? 1 : 0;
	}
	for (const { file, input } of pending) {
		if (!(await lstat(file)).isFile() || (await readSql(file)) !== input)
			throw new Error(`File changed during render preflight: ${file}`);
	}
	for (const { file, result } of pending) {
		await writeAtomically(file, result.output);
		console.log(`Rendered ${file} (${result.matched} region(s))`);
	}
	console.log(`Checked ${files.length} SQL file(s), ${matched} region(s), ${pending.length} updated file(s).`);
	return 0;
}

if (import.meta.main) {
	try {
		process.exitCode = await main(process.argv.slice(2));
	} catch (error) {
		console.error(errorMessage(error));
		process.exitCode = 1;
	}
}
