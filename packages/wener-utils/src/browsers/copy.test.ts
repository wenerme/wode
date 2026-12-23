import { afterEach, expect, test, vi } from 'vitest';
import { copy } from './copy';

afterEach(() => {
	vi.unstubAllGlobals();
});

function setup(userAgent = '', clipboard?: Pick<Clipboard, 'writeText'>) {
	const children = new Set<unknown>();
	const body = {
		appendChild: (node: unknown) => children.add(node),
		removeChild: (node: unknown) => children.delete(node),
	};
	const select = vi.fn();
	const createElement = vi.fn(() => ({ value: '', parentNode: body, select, setSelectionRange: vi.fn() }));
	const execCommand = vi.fn(() => true);
	const range = { selectNodeContents: vi.fn() };
	const selection = { removeAllRanges: vi.fn(), addRange: vi.fn() };
	const getSelection = vi.fn((): typeof selection | null => selection);
	const navigator = { userAgent, clipboard };
	vi.stubGlobal('navigator', navigator);
	vi.stubGlobal('window', { navigator, getSelection });
	vi.stubGlobal('document', { body, createElement, execCommand, createRange: () => range });
	return { children, select, createElement, execCommand, range, selection, getSelection };
}

test('modern copy returns the original promise and does not retry a rejection', async () => {
	const error = new Error('denied');
	const promise = Promise.reject(error);
	const writeText = vi.fn(() => promise);
	const { createElement, execCommand } = setup('', { writeText });
	expect(copy('text')).toBe(promise);
	await expect(promise).rejects.toBe(error);
	expect(writeText).toHaveBeenCalledWith('text');
	expect(createElement).not.toHaveBeenCalled();
	expect(execCommand).not.toHaveBeenCalled();
});

test('legacy copy creates and removes a fresh textarea for every attempt', () => {
	const { children, select, createElement, execCommand } = setup();
	execCommand.mockReturnValueOnce(false);
	expect(() => copy('first')).toThrow('Clipboard copy command failed');
	expect(children.size).toBe(0);
	expect(copy('second')).toBeUndefined();
	expect(children.size).toBe(0);
	expect(createElement).toHaveBeenCalledWith('textarea');
	expect(createElement.mock.results.map(({ value }) => value.value)).toEqual(['first', 'second']);
	expect(select).toHaveBeenCalledTimes(2);
	expect(execCommand).toHaveBeenCalledWith('copy');
});

test.each(['select', 'execCommand'] as const)('legacy copy cleans up when %s throws', (method) => {
	const fixture = setup();
	const error = new Error(method);
	fixture[method].mockImplementationOnce(() => {
		throw error;
	});
	expect(() => copy('text')).toThrow(error);
	expect(fixture.children.size).toBe(0);
});

test('iOS requires a selection before attempting copy', () => {
	const { children, createElement, execCommand, range, selection, getSelection } = setup('iPhone');
	getSelection.mockReturnValueOnce(null);
	expect(() => copy('text')).toThrow('Unable to select text');
	expect(execCommand).not.toHaveBeenCalled();
	expect(children.size).toBe(0);
	copy('retry');
	const area = createElement.mock.results[1].value;
	expect(range.selectNodeContents).toHaveBeenCalledWith(area);
	expect(selection.addRange).toHaveBeenCalledWith(range);
	expect(area.setSelectionRange).toHaveBeenCalled();
	expect(execCommand).toHaveBeenCalledWith('copy');
	expect(children.size).toBe(0);
});
