import { describe, expect, it } from 'vitest';
import { LinearTestUsageError, parseLinearTestArgs } from '../scripts/linear-tests.mjs';

const files = ['packages/wener-client/src/linear/http-adapter.test.ts', 'packages/wener-common/src/service/linear/contract.test.ts'];

describe('linear-tests.mjs arguments', () => {
	it('runs the whole list by default and passes only allowed options', () => {
		expect(parseLinearTestArgs([], files)).toEqual({ list: false, files, vitest: ['--maxWorkers=2'] });
		expect(
			parseLinearTestArgs(['-t', 'gate', '--reporter=dot', '--bail', '--maxWorkers=4', '--testNamePattern=x'], files),
		).toEqual({
			list: false,
			files,
			vitest: ['--maxWorkers=4', '--testNamePattern=gate', '--reporter=dot', '--bail=1', '--testNamePattern=x'],
		});
		expect(parseLinearTestArgs(['--list'], files)).toMatchObject({ list: true, files });
	});

	it('narrows to listed files with --only', () => {
		expect(parseLinearTestArgs(['--only', files[1]!, `--only=${files[1]}`], files).files).toEqual([files[1]]);
	});

	it.each([
		[['packages/a/z.test.ts']],
		[['packages/wener-common/src/service/linear']],
		[['packages/**/*.test.ts']],
		[['--', files[0]!]],
		[['--watch']],
		[['--dir', 'packages']],
		[['--project', 'woctl']],
		[['--only', 'packages/a/z.test.ts']],
		[['--only']],
		[['-t']],
		[['--testNamePattern=--']],
		[['--testNamePattern=-x']],
		[['--testNamePattern=']],
		[['-t', '--']],
		[['--reporter=./reporter.js']],
		[['--bail=0']],
		[['--maxWorkers']],
		[['--list', '-t', 'x']],
		[['--list=1']],
	])('refuses %j', (args) => {
		expect(() => parseLinearTestArgs(args, files)).toThrow(LinearTestUsageError);
	});

	it('refuses to run without files', () => {
		expect(() => parseLinearTestArgs([], [])).toThrow('The Linear test list is empty');
	});
});
