import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { formatPromql, parsePromql } from '@wener/miniquery/promql';
import { invalidPromql, validPromql } from './promqlCases';

const tool = process.env.PROMTOOL ?? 'promtool';

function run(args: string[]) {
	const result = spawnSync(tool, args, { encoding: 'utf8', timeout: 10_000 });
	if (result.error) throw result.error;
	assert(!result.signal, `promtool terminated by ${result.signal}`);
	return result;
}

function nativeFormat(expr: string) {
	return run(['--experimental', 'promql', 'format', '--', expr]);
}

const version = run(['--version']);
assert.equal(version.status, 0, version.stderr);
assert.equal(nativeFormat('up').status, 0, 'promtool does not support offline promql format');
console.log(version.stdout.split('\n')[0]);

for (const expr of validPromql) {
	const ast = parsePromql(expr);
	const formatted = formatPromql(ast);
	assert.deepEqual(parsePromql(formatted), ast, expr);
	const original = nativeFormat(expr);
	const roundtrip = nativeFormat(formatted);
	assert.equal(original.status, 0, `promtool rejected ${JSON.stringify(expr)}: ${original.stderr}`);
	assert.equal(roundtrip.status, 0, `promtool rejected ${JSON.stringify(formatted)}: ${roundtrip.stderr}`);
	if (roundtrip.stdout !== original.stdout) {
		// Promtool may retain redundant parentheses or break lines differently. Reparse only if needed:
		// the native printer can itself emit invalid text, e.g. an unquoted grouping label named NaN.
		assert.deepEqual(parsePromql(roundtrip.stdout), parsePromql(original.stdout), expr);
	}
}

for (const expr of invalidPromql) {
	assert.throws(() => parsePromql(expr), { name: 'SyntaxError' }, expr);
	const result = nativeFormat(expr);
	assert.equal(result.status, 1, `promtool did not reject ${JSON.stringify(expr)}: ${result.stdout} ${result.stderr}`);
	assert.match(result.stderr, /parse error:/, `unexpected promtool failure for ${JSON.stringify(expr)}`);
}

console.log(
	`${validPromql.length} source/format pairs and ${invalidPromql.length} rejection cases agree with promtool`,
);
