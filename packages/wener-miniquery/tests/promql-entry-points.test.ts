import type { PromqlExpr } from '@wener/miniquery/promql/ast';
import { expect, test, vi } from 'vitest';

test('PromQL AST entry does not evaluate any parser or formatter modules', async () => {
	const modules = [
		'../src/promql/parser',
		'../src/promql/formatPromql',
		'../src/promql/syntax',
		'../src/promql/string',
	];
	vi.resetModules();
	for (const path of modules) {
		vi.doMock(path, () => {
			throw new Error(`Unexpected PromQL runtime module: ${path}`);
		});
	}
	let ast: typeof import('@wener/miniquery/promql/ast');
	try {
		ast = await import('@wener/miniquery/promql/ast');
		const expr: PromqlExpr = { type: ast.PromqlExprType.NumberLiteral, value: '1' };
		const visit = vi.fn();
		ast.visitPromql(expr, visit);
		expect(visit).toHaveBeenCalledWith(expr, undefined);
		expect(Object.keys(ast).filter((name) => /^(?:parse|format|quote)/.test(name))).toEqual([]);
	} finally {
		for (const path of modules) vi.doUnmock(path);
	}
	const promql = await import('@wener/miniquery/promql');
	expect(promql.visitPromql).toBe(ast.visitPromql);
	expect(promql.formatPromql(promql.parsePromql('up'))).toBe('up');
});
