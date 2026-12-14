import { describe, expect, it } from 'vitest';
import { FeishuTestUsageError, parseFeishuTestArgs } from '../scripts/feishu-tests.mjs';

const files = ['packages/a/x.test.ts', 'packages/a/y.test.ts'];

describe('feishu-tests.mjs arguments', () => {
	it('runs the whole list by default and passes only allowed options', () => {
		expect(parseFeishuTestArgs([], files)).toEqual({ list: false, files, vitest: ['--maxWorkers=2'] });
		expect(
			parseFeishuTestArgs(['-t', 'resolve', '--reporter=dot', '--bail', '--maxWorkers=4', '--testNamePattern=x'], files),
		).toEqual({
			list: false,
			files,
			vitest: ['--maxWorkers=4', '--testNamePattern=resolve', '--reporter=dot', '--bail=1', '--testNamePattern=x'],
		});
		expect(parseFeishuTestArgs(['--list'], files)).toMatchObject({ list: true, files });
	});

	it('narrows to listed files with --only', () => {
		expect(parseFeishuTestArgs(['--only', files[1]!, `--only=${files[1]}`], files).files).toEqual([files[1]]);
	});

	it.each([
		[['packages/a/z.test.ts']],
		[['packages/a']],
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
		expect(() => parseFeishuTestArgs(args, files)).toThrow(FeishuTestUsageError);
	});

	it('refuses to run without files', () => {
		expect(() => parseFeishuTestArgs([], [])).toThrow('The Feishu test list is empty');
	});
});
