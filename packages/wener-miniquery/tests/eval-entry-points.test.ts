import { expect, test, vi } from 'vitest';

test('both evaluators can be imported and used without a parser or formatter', async () => {
	vi.resetModules();
	vi.doMock('../src/ast/parser', () => {
		throw new Error('unexpected MiniQuery parser');
	});
	vi.doMock('../src/ast/formatQuery', () => {
		throw new Error('unexpected MiniQuery formatter');
	});
	try {
		const { compilePredicate } = await import('@wener/miniquery/eval');
		const { compileDocumentPredicate } = await import('@wener/miniquery/doc/eval');
		expect(compilePredicate({ type: 'literal', value: true })({})).toBe(true);
		expect(compileDocumentPredicate({ a: { $exists: true } })({ a: 1 })).toBe(true);
	} finally {
		vi.doUnmock('../src/ast/parser');
		vi.doUnmock('../src/ast/formatQuery');
		vi.resetModules();
	}
});
