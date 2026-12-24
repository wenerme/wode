import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeMixins, listCommonFields, listMixins, renderMixin } from './mixins.ts';
import { parseRegionArgs, renderRegionTemplate } from './render-region.ts';

const script = fileURLToPath(new URL('./render-region.ts', import.meta.url));
const render = (input: string, filePath = 'fixture.sql') => renderRegionTemplate({ input, filePath });
const fragment = (name: string, args = '') => renderMixin(name, parseRegionArgs(args));

function withTempDir(run: (dir: string) => void): void {
	const dir = mkdtempSync(join(tmpdir(), 'wode-region-'));
	try {
		run(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

function cli(cwd: string, ...args: string[]) {
	return spawnSync(process.execPath, ['--no-env-file', script, ...args], {
		cwd,
		env: { PATH: process.env.PATH ?? '', HOME: cwd, TMPDIR: cwd, NO_COLOR: '1' },
		encoding: 'utf8',
		timeout: 5000,
	});
}

describe('region arguments', () => {
	test('comma/space separators, named values, flags and quoted delimiters', () => {
		const { args, flags } = parseRegionArgs(
			`prefix = 'usr', vendor !tid, uid=v7, values="A|B, C", default="nextval('seq_demo')", comma=false`,
		);
		expect({ ...args }).toEqual({
			prefix: 'usr',
			vendor: true,
			tid: false,
			uid: 'v7',
			values: 'A|B, C',
			default: "nextval('seq_demo')",
			comma: false,
		});
		expect(flags).toEqual(['vendor']);
		expect(parseRegionArgs(`value='O''Brien', count=12, empty=null`).args.value).toBe("O'Brien");
		expect(parseRegionArgs('default=9007199254740993').args.default).toEqual({ decimal: '9007199254740993' });
	});
	for (const args of [
		'tid,!tid',
		'prefix=x,prefix=y',
		'prefix=',
		'!tid=true',
		'prefix="unterminated',
		'prefix=x,,eid',
		'eid,',
		'uid=v7!tid',
		"prefix='ok'uid=false",
		'{ prefix: x }',
	]) {
		test(`reject malformed/duplicate arguments: ${args}`, () => {
			if (args === 'uid=v7!tid') {
				// The contiguous token is a scalar, but not an accepted value for uid.
				expect(() => fragment('id', args)).toThrow();
			} else expect(() => parseRegionArgs(args)).toThrow();
		});
	}
});

describe('Wode mixins', () => {
	test('default tid and explicit placeholders use the Wode ID and FK definitions', () => {
		const sql = fragment('id', "prefix='demo', eid, vendor, uid=v7");
		expect(sql).toContain("not null default 'demo_' || public.gen_ulid() primary key,");
		expect(sql).toContain('not null default uuidv7() unique,');
		expect(sql).toContain('not null default public.current_tenant_id() references public.tenant (tid),');
		expect(sql).not.toContain('on delete cascade');
		expect(sql).toMatch(/^eid\s+text,$/mu);
		expect(sql).toMatch(/^cid\s+text,\nrid\s+text,$/mu);
		expect(fragment('id', 'prefix=other')).toContain("default 'other_' || public.gen_ulid()");
	});
	test('SID opts in and uses the type name or ID prefix in the current tenant', () => {
		expect(fragment('id', 'sid')).toMatch(/^sid\s+bigint\s+not null default public\.next_entity_sid\('ent'\),$/mu);
		expect(fragment('id', 'prefix=project,sid')).toContain("default public.next_entity_sid('project')");
		expect(fragment('id', 'prefix=project,!tid,sid,seq=Named')).toContain("default public.next_entity_sid('Named')");
		expect(fragment('id')).not.toMatch(/^sid\s/mu);
		expect(fragment('id', '!sid')).not.toMatch(/^sid\s/mu);
	});
	test('SID sequence names are SQL literals and require explicit SID opt-in', () => {
		expect(fragment('id', String.raw`sid,seq="O'Brien\\team"`)).toContain(
			String.raw`default public.next_entity_sid(E'O''Brien\\team')`,
		);
		expect(() => fragment('id', 'seq=project')).toThrow('seq requires sid');
		expect(() => fragment('id', '!sid,seq=project')).toThrow('seq requires sid');
		expect(() => fragment('id', 'sid,seq="  "')).toThrow('Invalid option seq');
	});
	test('order defaults retain decimal precision and check integer syntax and bounds', () => {
		expect(fragment('order', 'type=numeric,default=9007199254740993')).toContain('default 9007199254740993,');
		expect(fragment('order', 'type=numeric,default=1.0000000000000001')).toContain('default 1.0000000000000001,');
		for (const [type, low, high] of [
			['smallint', '-32768', '32767'],
			['integer', '-2147483648', '2147483647'],
			['bigint', '-9223372036854775808', '9223372036854775807'],
		]) {
			for (const valid of [low, high])
				expect(fragment('order', `type=${type},default=${valid}`)).toContain(`default ${valid},`);
			for (const invalid of [(BigInt(low) - 1n).toString(), (BigInt(high) + 1n).toString(), '1.0000000000000001']) {
				expect(() => fragment('order', `type=${type},default=${invalid}`)).toThrow();
			}
		}
		const lossy =
			'create table t (\n--region include(order, type=numeric,default=9007199254740993)\ndisplay_order numeric not null default 9007199254740992\n--endregion\n);';
		const corrected = render(lossy);
		expect(corrected.changed).toBe(true);
		expect(corrected.output).toContain('default 9007199254740993');
		expect(render(corrected.output).changed).toBe(false);
	});
	test('explicit !tid and !uid, and index-backed constraint scope', () => {
		const sql = fragment('id', 'prefix=single, !tid, !uid, eid, vendor');
		expect(sql).not.toMatch(/\b(?:tid|uid)\b/u);
		expect(sql).not.toContain('public.tenant');
		expect(sql).toMatch(/^eid\s+text\s+unique,$/mu);
		expect(fragment('constraints', 'eid, vendor, entity')).toBe(
			'unique (tid, eid),\nunique (tid, cid, rid),\nunique (tid, entity_type, entity_id),',
		);
		expect(fragment('constraints', '!tid, eid, vendor, entity')).toBe(
			'unique (eid),\nunique (cid, rid),\nunique (entity_type, entity_id),',
		);
		expect(fragment('id', '!tid_required,!tid_fk')).toMatch(/^tid\s+text,$/mu);
	});
	test('opt-in timestamps preserve Foundation column order; extensible JSONB defaults', () => {
		const sql = fragment('id', 'prefix=set,timestamps,eid');
		expect(sql.split('\n').map((line) => line.split(/\s+/u)[0])).toEqual([
			'id',
			'uid',
			'created_at',
			'updated_at',
			'deleted_at',
			'tid',
			'eid',
		]);
		expect(fragment('timestamps', '!soft_delete')).not.toContain('deleted_at');
		for (const column of ['attributes', 'properties', 'extensions'])
			expect(fragment('extensible')).toMatch(new RegExp(`^${column}\\s+jsonb\\s+not null default '\\{\\}',$`, 'm'));
	});
	test('reference family inventory and safe explicit values', () => {
		const samples: Record<string, string> = {
			id: '',
			fields: 'metadata,revision',
			timestamps: '',
			audit: 'user,!delete',
			extensible: '',
			meta: 'metadata,raw',
			idempotency: 'required,unique',
			error: '',
			schedule: '!strict,timezone=Asia/Shanghai,exdates',
			content: 'values="PlainText|Markdown",required,!html',
			user: 'on_delete="set null",!required',
			entity: 'User,Team,required',
			customer: '',
			owner: 'generated,User,Team',
			visibility: 'sensitivity',
			state: 'Active,Archived,default=Archived',
			status: 'Pending,Done,meta',
			constraints: 'vendor',
			vendor: '',
			import: 'sync',
			order: 'pinned',
		};
		expect(listMixins()).toEqual(Object.keys(samples).sort());
		expect(describeMixins().map((entry) => entry.name)).toEqual(listMixins());
		expect(listCommonFields()).toContain('metadata');
		for (const name of listMixins()) expect(fragment(name, samples[name]).endsWith(',')).toBe(true);
		expect(fragment('state', 'values="Active|O\'Brien", default="O\'Brien"')).toContain("'O''Brien'");
		expect(fragment('order', `default="nextval('public.seq_display_order')"`)).toContain(
			"default nextval('public.seq_display_order')",
		);
		expect(() => fragment('order', `default="nextval('seq'); select 1"`)).toThrow();
		expect(fragment('fields', 'raw')).toBe('raw jsonb,');
	});
});

describe('deterministic SQL rendering', () => {
	test('golden expansion, adjacent empty regions, last comma and idempotence', () => {
		const source = [
			'create table demo (',
			"  --region include(id, prefix='demo', eid, vendor)",
			'  --endregion',
			'  payload jsonb,',
			'  --region include(constraints, eid, vendor)',
			'  --endregion',
			'  /* trailing comment */',
			');',
			'',
		].join('\n');
		const expected = [
			'create table demo (',
			"  --region include(id, prefix='demo', eid, vendor)",
			"  id  text not null default 'demo_' || public.gen_ulid() primary key,",
			'  uid uuid not null default gen_random_uuid() unique,',
			'  tid text not null default public.current_tenant_id() references public.tenant (tid),',
			'  eid text,',
			'  cid text,',
			'  rid text,',
			'  --endregion',
			'  payload jsonb,',
			'  --region include(constraints, eid, vendor)',
			'  unique (tid, eid),',
			'  unique (tid, cid, rid)',
			'  --endregion',
			'  /* trailing comment */',
			');',
			'',
		].join('\n');
		const first = render(source);
		expect(first.output).toBe(expected);
		expect(first.changed).toBe(true);
		expect(first.drift).toEqual([
			{ line: 3, mixin: 'id' },
			{ line: 6, mixin: 'constraints' },
		]);
		expect(render(first.output)).toEqual({ output: expected, changed: false, matched: 2, drift: [] });
		const adjacent = render(
			'create table t (\n--region include(error)\n--endregion\n--region include(fields,metadata)\n--endregion\n);',
		);
		expect(adjacent.output).toMatch(/error_message\s+text,\n--endregion/u);
		expect(adjacent.output).toMatch(/metadata\s+jsonb\s+not null default '\{\}'\n--endregion/u);
	});
	test('preserve exact hand-written regions, notes/indentation, EOLs and missing final newline', () => {
		const head =
			"\uFEFF-- handwritten  \r\ncreate table demo (\n\t--region unlisted\r\n\tfield text default 'x  y', -- 手写\n\t--endregion\r\n\t-- region reusable include(error)  \r\n";
		const foot = '\t--endregion reusable  \n\t/* before close\r\n\t * still manual */);\n-- trailing comment  ';
		const once = render(`${head}\told text,\r\n${foot}`);
		expect(once.output).toBe(
			`${head}\terror_code    text,\r\n\terror_type    text,\r\n\terror_message text\r\n${foot}`,
		);
		expect(render(once.output).changed).toBe(false);
	});
	test('ignore marker lookalikes in all supported PostgreSQL lexical contexts', () => {
		const handwritten = [
			"select 'multiline '" + "'text",
			'--region include(unknown)',
			'--endregion',
			"still text';",
			"select E'escaped \\'",
			'--endregion',
			"continued';",
			'select "quoted',
			'--region include(fake)',
			'identifier";',
			'do $routine$',
			'begin',
			'--region include(not_a_mixin)',
			'--endregion',
			'end;',
			'$routine$;',
			'do $$',
			'--endregion',
			'$$;',
			'/* outer',
			'/* nested */',
			'--region include(fake)',
			'--endregion',
			'*/',
			'',
		].join('\n');
		expect(render(handwritten)).toEqual({ output: handwritten, changed: false, matched: 0, drift: [] });
		const sql = `${handwritten}create table t (\n--region include(error)\n--endregion\n);`;
		const result = render(sql);
		expect(result.output.startsWith(handwritten)).toBe(true);
		expect(result.matched).toBe(1);
		expect(result.output).toContain('error_message text\n--endregion');
	});
	test('E-string newline continuation inherits escaping, including across line comments', () => {
		const fake = [
			"select E'first' -- comment",
			'-- ordinary comment',
			"'second \\'",
			'--region include(error)',
			'manual data',
			'--endregion',
			"last';",
			'',
		].join('\n');
		expect(render(fake)).toEqual({ output: fake, matched: 0, changed: false, drift: [] });
		const prefix = `${fake}select E'a'\n'b\\'c';\nselect E'z';\nselect 'ordinary \\';\n`;
		const withReal = `${prefix}create table t (\n--region include(error)\nwrong text\n--endregion\n);`;
		const result = render(withReal);
		expect(result.matched).toBe(1);
		expect(result.changed).toBe(true);
		expect(result.output.startsWith(prefix)).toBe(true);
		expect(result.drift).toHaveLength(1);
		expect(render(result.output).changed).toBe(false);
	});
	for (const tag of ['𠀀', '💬']) {
		test(`ignore marker lookalikes in non-BMP dollar tag ${tag}`, () => {
			const fake = `select $${tag}$\n--region include(error)\nmanual data\n--endregion\n$${tag}$;\n`;
			expect(render(fake)).toEqual({ output: fake, matched: 0, changed: false, drift: [] });
			const result = render(`${fake}create table t (\n--region include(error)\n--endregion\n);`);
			expect(result.output.startsWith(fake)).toBe(true);
			expect(result.matched).toBe(1);
			expect(render(result.output).changed).toBe(false);
		});
	}
	test('a pseudo footer inside generated-body SQL cannot close a real region', () => {
		const sql =
			'create table t (\n--region include(error)\nvalue text default $tag$\n--endregion\n$tag$,\n--endregion\n);';
		const result = render(sql);
		expect(result.output).not.toContain('$tag$');
		expect(result.matched).toBe(1);
		expect(result.output.match(/--endregion/gu)).toHaveLength(1);
	});
	test('explicit comma override and annotation preserved', () => {
		const sql = 'create table t (\n--region include(error, comma=false)\n--endregion\n, enabled boolean\n);';
		expect(render(sql).output).toContain('error_message text\n--endregion\n, enabled');
	});
	for (const [header, label] of [
		['include(missing)', 'unknown mixin'],
		['include(id,typo)', 'unknown positive option'],
		['include(id,!typo)', 'unknown negative option'],
		['include(id,typo=1)', 'unknown named parameter'],
		['include(id,prefix=42)', 'wrong type'],
		['include(id,uid=v8)', 'wrong value'],
		['include(id,seq=project)', 'sequence without SID opt-in'],
		['include(order,type=integer,default=1.0000000000000001)', 'lossy integer default'],
		['include(id,tid,!tid)', 'duplicate'],
		['include(id,comma="no")', 'invalid comma'],
		['include(error,extra)', 'parameterless mixin'],
		['include(fields,does_not_exist)', 'unknown field'],
		['include(status,Pending,values=Done)', 'conflicting positional and named enum'],
		['include(id,)', 'dangling comma'],
		['include(id', 'missing parenthesis'],
		['include(id) trailing', 'trailing junk'],
	]) {
		test(`report ${label} with filename and opening line`, () => {
			expect(() => render(`create table t (\n--region ${header}\n--endregion\n);`)).toThrow(/fixture\.sql:2:/u);
		});
	}
	for (const [sql, line] of [
		['create table t (\n--region include(error)\n);', 2],
		['create table t (\n--endregion\n);', 2],
		['create table t (\n--region include(error)\n--region include(id)\n--endregion\n--endregion\n);', 3],
		['--region unlisted\n--region include(id)\n--endregion\n--endregion', 2],
		["create table t (\n--region include(error)\nvalue text default 'unterminated\n--endregion\n);", 2],
	] as const) {
		test(`reject unmatched/overlapping real markers (line ${line})`, () => {
			expect(() => render(sql)).toThrow(`fixture.sql:${line}:`);
		});
	}
});

describe('real Bun CLI', () => {
	test('--check is nonzero and read-only for drift; render is atomic, preserves mode and becomes a no-op', () =>
		withTempDir((dir) => {
			const file = join(dir, 'file with spaces.sql');
			const input =
				"create table demo (\n--region include(id, prefix='expected', !tid)\nid text not null default 'wrong_' || public.gen_ulid() primary key\n--endregion\n);";
			writeFileSync(file, input);
			chmodSync(file, 0o640);
			const check = cli(dir, '--check', file);
			expect(check.status).toBe(1);
			expect(check.stderr).toContain(`${file}:3:`);
			expect(readFileSync(file, 'utf8')).toBe(input);
			expect(cli(dir, file).status).toBe(0);
			const output = readFileSync(file, 'utf8');
			expect(output).toContain("'expected_' || public.gen_ulid()");
			expect(statSync(file).mode & 0o777).toBe(0o640);
			expect(cli(dir, '--check', file).status).toBe(0);
			const rerender = cli(dir, file);
			expect(rerender.status).toBe(0);
			expect(rerender.stdout).toContain('0 updated file(s)');
			expect(readFileSync(file, 'utf8')).toBe(output);
		}));
	test('whole target set is validated before any write, even when an invalid file sorts last', () =>
		withTempDir((dir) => {
			const first = join(dir, 'a.sql');
			const last = join(dir, 'z.sql');
			const stale = 'create table t (\n--region include(error)\n--endregion\n);';
			const malformed = 'create table t (\n--region include(unknown)\n--endregion\n);';
			writeFileSync(first, stale);
			writeFileSync(last, malformed);
			const result = cli(dir, dir);
			expect(result.status).toBe(1);
			expect(result.stderr).toContain(`${last}:2:`);
			expect(readFileSync(first, 'utf8')).toBe(stale);
			expect(readFileSync(last, 'utf8')).toBe(malformed);
			expect(cli(dir, '--check', dir).status).toBe(1);
			expect(readFileSync(first, 'utf8')).toBe(stale);
		}));
	test('scan SQL files only, skip symlink entries; explicit symlink and invalid UTF-8 fail', () =>
		withTempDir((dir) => {
			const outside = join(dir, 'outside.sql');
			const inside = join(dir, 'targets');
			mkdirSync(inside);
			const sql = '--region include(error)\n--endregion\n';
			writeFileSync(outside, sql);
			symlinkSync(outside, join(inside, 'link.sql'));
			writeFileSync(join(inside, 'not-sql.ts'), '--region include(unknown)');
			expect(cli(dir, inside).status).toBe(0);
			expect(readFileSync(outside, 'utf8')).toBe(sql);
			expect(cli(dir, join(inside, 'link.sql')).status).toBe(1);
			const invalid = join(inside, 'invalid.sql');
			writeFileSync(invalid, Buffer.from([0xff]));
			expect(cli(dir, invalid).status).toBe(1);
			expect(readFileSync(invalid)).toEqual(Buffer.from([0xff]));
		}));
	test('--list is stable and default --check is relative to the script, not cwd', () =>
		withTempDir((dir) => {
			const first = cli(dir, '--list');
			expect(first.status).toBe(0);
			expect(first.stdout).toContain('id:');
			expect(first.stdout).toContain('fields:');
			expect(cli(dir, '--list').stdout).toBe(first.stdout);
			const check = cli(dir, '--check');
			expect(check.stderr).toBe('');
			expect(check.status).toBe(0);
			expect(check.stdout).toMatch(/Checked [1-9][0-9]* SQL file\(s\)/u);
		}));
});

test('pilot table id prefix is a business contract independent of template drift', () => {
	for (const [table, prefix] of [
		['setting', 'set'],
		['kv', 'kv'],
	]) {
		const input = readFileSync(new URL(`../schemas/tables/${table}.sql`, import.meta.url), 'utf8');
		expect(input).toContain(`'${prefix}_' || public.gen_ulid() primary key`);
		expect(render(input, `${table}.sql`).changed).toBe(false);
	}
});
