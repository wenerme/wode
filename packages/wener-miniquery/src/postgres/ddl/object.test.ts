import { expect, test, vi } from 'vitest';
import { formatPostgres, parsePostgres, visitPostgres } from '..';
import { createPostgresDataFormatter } from '../formatDataStatement';
import { createPostgresLayout } from '../formatLayout';
import { formatPostgresObjectDdl } from './object';

test('keeps function signatures, attributes and the full body literal', () => {
	const body = '\nBEGIN\n  -- The inner delimiter is data.\n  RETURN $inner$a;b$inner$;\nEND;\n';
	const sql = `CREATE OR REPLACE FUNCTION app.lookup(IN key text DEFAULT 'x', item app.items.id%TYPE, double precision)
RETURNS TABLE (name text, count bigint) STABLE SET search_path TO app, public
AS $fn$${body}$fn$ LANGUAGE plpgsql SECURITY DEFINER PARALLEL SAFE`;
	const statements = parsePostgres(sql);
	expect(statements).toEqual([
		{
			type: 'CreateFunction',
			replace: true,
			name: ['app', 'lookup'],
			parameters: [
				{
					type: 'FunctionParameter',
					mode: 'IN',
					name: 'key',
					dataType: { type: 'TypeName', name: ['text'] },
					default: { type: 'Literal', kind: 'string', value: 'x' },
				},
				{
					type: 'FunctionParameter',
					name: 'item',
					dataType: { type: 'FunctionColumnType', column: ['app', 'items', 'id'] },
				},
				{ type: 'FunctionParameter', dataType: { type: 'TypeName', name: 'DOUBLE PRECISION' } },
			],
			returns: {
				kind: 'table',
				columns: [
					{ name: 'name', dataType: { type: 'TypeName', name: ['text'] } },
					{ name: 'count', dataType: { type: 'TypeName', name: 'BIGINT' } },
				],
			},
			body,
			attributes: [
				{ kind: 'volatility', value: 'STABLE' },
				{
					kind: 'set',
					setting: {
						kind: 'value',
						name: ['search_path'],
						value: [
							{ kind: 'identifier', value: 'app' },
							{ kind: 'identifier', value: 'public' },
						],
					},
				},
				{ kind: 'language', name: 'plpgsql' },
				{ kind: 'security', value: 'DEFINER' },
				{ kind: 'parallel', value: 'SAFE' },
			],
		},
	]);
	const located: string[] = [];
	visitPostgres(parsePostgres(sql, { locations: true }), (node, parent) => {
		if (node.type === 'FunctionColumnType' && node.loc && parent?.type === 'FunctionParameter') {
			located.push(sql.slice(node.loc.start, node.loc.end));
		}
	});
	expect(located).toEqual(['app.items.id%TYPE']);
	expect(parsePostgres(formatPostgres(statements))).toEqual(statements);
});

test('indents function result and attributes in pretty mode without changing the body', () => {
	const body = '\nBEGIN\n  RETURN NEW;\nEND;\n';
	const ast = parsePostgres(`CREATE FUNCTION f() RETURNS trigger LANGUAGE plpgsql VOLATILE AS $$${body}$$;`);
	const pretty = formatPostgres(ast, { layout: 'pretty', indent: '\t', trailingSemicolon: true });
	expect(pretty).toBe(`CREATE FUNCTION f()
	RETURNS trigger
	LANGUAGE 'plpgsql'
	VOLATILE
AS $$${body}$$;`);
	expect(parsePostgres(pretty)).toEqual(ast);
	expect(formatPostgres(ast)).toBe(`CREATE FUNCTION f() RETURNS trigger LANGUAGE 'plpgsql' VOLATILE AS $$${body}$$`);
});

test('keeps DO bodies intact across script delimiters and dollar-tag collisions', () => {
	const sql = `DO $source$begin perform '$$'; end; -- end $body1$$source$ LANGUAGE plpgsql;
DO 'the decoded body ends with a dollar$';
COMMENT ON COLUMN app.items.id IS NULL;`;
	const statements = parsePostgres(sql);
	expect(statements).toEqual([
		{ type: 'Do', language: 'plpgsql', body: "begin perform '$$'; end; -- end $body1$" },
		{ type: 'Do', body: 'the decoded body ends with a dollar$' },
		{ type: 'Comment', target: { kind: 'COLUMN', name: ['app', 'items', 'id'] }, value: null },
	]);
	expect(parsePostgres(formatPostgres(statements))).toEqual(statements);
});

test('models view queries and trigger events as structured AST', () => {
	const statements = parsePostgres(`CREATE OR REPLACE VIEW app.open_items (id) WITH (security_invoker = true)
AS SELECT id FROM app.items WHERE active WITH LOCAL CHECK OPTION;
CREATE OR REPLACE TRIGGER audit BEFORE UPDATE OF id, title OR INSERT ON app.items
FOR EACH ROW WHEN (new.id > 0) EXECUTE FUNCTION app.audit('a;b', 5);`);
	expect(statements).toMatchObject([
		{
			type: 'CreateView',
			replace: true,
			name: ['app', 'open_items'],
			columns: ['id'],
			options: [{ name: 'security_invoker', value: { kind: 'keyword', value: 'TRUE' } }],
			query: { type: 'Select', where: { type: 'Column', name: ['active'] } },
			checkOption: 'LOCAL',
		},
		{
			type: 'CreateTrigger',
			replace: true,
			timing: 'BEFORE',
			events: [{ kind: 'UPDATE', columns: ['id', 'title'] }, { kind: 'INSERT' }],
			table: ['app', 'items'],
			each: 'ROW',
			when: { type: 'Binary', operator: '>' },
			function: ['app', 'audit'],
			args: [
				{ kind: 'string', value: 'a;b' },
				{ kind: 'number', value: '5' },
			],
		},
	]);
	expect(parsePostgres(formatPostgres(statements))).toEqual(statements);
});

test('uses the pretty context to format function defaults and trigger WHEN conditions', () => {
	const [fn, trigger] = parsePostgres(`
		CREATE FUNCTION f(a int DEFAULT CASE WHEN TRUE THEN 1 ELSE 0 END) RETURNS int LANGUAGE sql AS $$SELECT a$$;
		CREATE TRIGGER audit BEFORE UPDATE ON items FOR EACH ROW WHEN (new.id > 0) EXECUTE FUNCTION on_update();
	`);
	if (fn?.type !== 'CreateFunction' || trigger?.type !== 'CreateTrigger')
		throw new Error('expected function and trigger');
	const formatter = createPostgresDataFormatter(createPostgresLayout({ layout: 'pretty' }));
	const formatPostgresExpr = vi.fn(formatter.formatPostgresExpr);
	const context = { ...formatter, formatPostgresExpr };
	for (const statement of [fn, trigger]) {
		expect(parsePostgres(formatPostgresObjectDdl(statement, context))).toEqual([statement]);
	}
	expect(formatPostgresExpr.mock.calls).toEqual([[fn.parameters[0].default], [trigger.when]]);
});

test('keeps sequence bounds lossless and distinguishes absent and empty signatures', () => {
	const statements = parsePostgres(`CREATE SEQUENCE IF NOT EXISTS app.keys AS BIGINT INCREMENT BY +2
MINVALUE -9223372036854775808 NO MAXVALUE NO CYCLE OWNED BY app.items.id;
DROP FUNCTION IF EXISTS app.f, app.g(), app.h(IN x text) RESTRICT;
COMMENT ON FUNCTION app.h(text) IS 'owner''s helper';`);
	expect(statements).toMatchObject([
		{
			type: 'CreateSequence',
			ifNotExists: true,
			name: ['app', 'keys'],
			options: [
				{ kind: 'as', dataType: { type: 'TypeName', name: 'BIGINT' } },
				{ kind: 'increment', value: '+2' },
				{ kind: 'minvalue', value: '-9223372036854775808' },
				{ kind: 'maxvalue', value: null },
				{ kind: 'cycle', value: false },
				{ kind: 'ownedBy', column: ['app', 'items', 'id'] },
			],
		},
		{
			type: 'Drop',
			kind: 'FUNCTION',
			ifExists: true,
			behavior: 'RESTRICT',
			targets: [
				{ name: ['app', 'f'] },
				{ name: ['app', 'g'], parameters: [] },
				{ name: ['app', 'h'], parameters: [{ type: 'FunctionParameter', mode: 'IN', name: 'x' }] },
			],
		},
		{ type: 'Comment', target: { kind: 'FUNCTION', name: ['app', 'h'] }, value: "owner's helper" },
	]);
	expect(statements[1]).not.toHaveProperty('targets.0.parameters');
	expect(parsePostgres(formatPostgres(statements))).toEqual(statements);
});

test.each([
	["CREATE EXTENSION IF NOT EXISTS demo WITH SCHEMA app VERSION '1.2' CASCADE", 'CreateExtension'],
	['CREATE SCHEMA IF NOT EXISTS app AUTHORIZATION CURRENT_USER', 'CreateSchema'],
	["CREATE TYPE app.state AS ENUM ('new', 'owner''s draft')", 'CreateEnum'],
	['DROP TABLE IF EXISTS app.items, old_items CASCADE', 'Drop'],
	['DROP INDEX CONCURRENTLY IF EXISTS app.idx', 'Drop'],
	['DROP VIEW app.active', 'Drop'],
	['DROP SEQUENCE app.keys', 'Drop'],
	['DROP TYPE app.state', 'Drop'],
	['DROP SCHEMA app', 'Drop'],
	["SET LOCAL statement_timeout = '30s'", 'Set'],
	['SET SESSION AUTHORIZATION DEFAULT', 'Set'],
])('round-trips %s through the default entry point', (sql, type) => {
	const statements = parsePostgres(sql);
	expect(statements).toMatchObject([{ type }]);
	expect(parsePostgres(formatPostgres(statements))).toEqual(statements);
});

test.each([
	'CREATE FUNCTION f(a text,) RETURNS int LANGUAGE sql AS $$SELECT 1$$',
	'CREATE FUNCTION f() RETURNS int AS $a$SELECT 1$b$',
	'CREATE TRIGGER t BEFORE UPDATE OF ON x EXECUTE FUNCTION f()',
	'CREATE TRIGGER t BEFORE INSERT ON x EXECUTE FUNCTION f(a + b)',
	'CREATE VIEW v AS SELECT 1 WITH LOCAL CHECK',
	'COMMENT ON TABLE t IS 1',
	'DROP FUNCTION f(a int DEFAULT 1)',
	'DO LANGUAGE plpgsql $$BEGIN END$$ LANGUAGE sql',
	'SET LOCAL statement_timeout = 1 + 2',
])('rejects malformed object syntax in %s', (sql) => {
	expect(() => parsePostgres(sql)).toThrow();
});
