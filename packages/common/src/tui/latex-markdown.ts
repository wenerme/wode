// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Earendil Inc.
// Adapted from earendil-works/pi@9b737cbb1, packages/tui/src/components/markdown.ts.
// Final documents only: leave incomplete delimiters to Markdown; never emit pending math.
import type { TokenizerExtension, Tokens } from 'marked';

export interface LatexToken extends Tokens.Generic {
	type: 'latex' | 'latexBlock';
	text: string;
	raw: string;
}

function isEscaped(source: string, index: number): boolean {
	let backslashes = 0;
	for (let position = index - 1; position >= 0 && source[position] === '\\'; position--) {
		backslashes++;
	}
	return backslashes % 2 === 1;
}

function findClosingDelimiter(source: string, closing: string, start: number): number {
	let index = source.indexOf(closing, start);
	while (index >= 0 && isEscaped(source, index)) {
		index = source.indexOf(closing, index + closing.length);
	}
	return index;
}

/** Backslash-delimited math overlaps with ordinary CommonMark escaped parentheses and brackets. */
function looksLikeBracketMath(value: string, opening: '\\(' | '\\['): boolean {
	const text = value.trim();
	// Escaped numeric reference labels (\[1\]) are common in ordinary Markdown.
	if (opening === '\\[' && /^\d+$/u.test(text)) return false;
	if (/^[+-]?(?:\p{L}|\d+(?:\.\d+)?)$/u.test(text)) return true;
	if (/\\[A-Za-z]+|[_^=±≤≥≠≈∈→⇒∞∫∑√∂×÷]/u.test(text)) return true;
	// Prefer prose/labels (for example \[draft\] and \(not-a-link\)) over ambiguous plain math.
	return /[+\-*/<>|()[\]]/u.test(text) && !/\p{L}{3,}/u.test(text) && /[\p{L}\p{N}]/u.test(text);
}

function tokenizeInlineLatex(source: string): LatexToken | undefined {
	// Inline math is single-line. Bound delimiter searches to that line.
	const newline = source.indexOf('\n');
	if (newline >= 0) source = source.slice(0, newline);
	let opening = '';
	let closing = '';
	if (source.startsWith('$$')) {
		opening = '$$';
		closing = '$$';
	} else if (source.startsWith('\\(')) {
		opening = '\\(';
		closing = '\\)';
	} else if (source.startsWith('\\[')) {
		opening = '\\[';
		closing = '\\]';
	} else if (source.startsWith('$') && !/^\$\s/.test(source)) {
		opening = '$';
		closing = '$';
	} else {
		return undefined;
	}

	const closingIndex = findClosingDelimiter(source, closing, opening.length);
	if (
		closingIndex >= 0 &&
		opening === '$' &&
		(/\s$/.test(source.slice(opening.length, closingIndex)) ||
			/^\d/.test(source.slice(closingIndex + 1)) ||
			(/^(?:[A-Za-z_][A-Za-z0-9_]*|\{[A-Za-z_][A-Za-z0-9_]*\})(?:[^A-Za-z0-9_\s](?:[A-Za-z0-9._/:\\~+-]*[^A-Za-z0-9_\s])?)?$/.test(
				source.slice(opening.length, closingIndex),
			) &&
				/^\{?[A-Za-z_][A-Za-z0-9_]*/.test(source.slice(closingIndex + 1))) ||
			source.slice(opening.length, closingIndex).includes('`'))
	) {
		return undefined;
	}

	if (closingIndex < 0) return undefined;

	const text = source.slice(opening.length, closingIndex);
	if (!text || text.includes('`')) {
		return undefined;
	}
	if ((opening === '\\(' || opening === '\\[') && !looksLikeBracketMath(text, opening)) return undefined;

	const raw = source.slice(0, closingIndex + closing.length);
	return { type: 'latex', raw, text };
}

const TABLE_DELIMITER_ROW_REGEX = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const MAX_BLOCK_LATEX_SCAN = 4200;

// A GFM table starts with a header row followed by a delimiter row such as "|---|---|" or "| --- |".
// The header needs a "|" only when the delimiter has none: a pipe-free delimiter without a pipe in the
// header is a thematic break, not a table.
function containsBlockStart(source: string): boolean {
	// A later delimiter after a heading or code fence belongs to a different Markdown block.
	if (/^ {0,3}(?:#{1,6}(?:[ \t]|$)|`{3,}|~{3,}|={2,}[ \t]*$|-{3,}[ \t]*$)/m.test(source)) return true;
	const lines = source.split('\n');
	for (let index = 0; index < lines.length - 1; index++) {
		const delimiterRow = lines[index + 1];
		if ((delimiterRow.includes('|') || lines[index].includes('|')) && TABLE_DELIMITER_ROW_REGEX.test(delimiterRow)) {
			return true;
		}
	}
	return false;
}

function tokenizeBlockLatex(source: string): LatexToken | undefined {
	// Display math never spans a table. Without this check, an unclosed "$$" or "\[" pairs with a later
	// opener or stays pending, swallowing the table. See https://github.com/earendil-works/pi/issues/11159.
	const sample = source.slice(0, MAX_BLOCK_LATEX_SCAN);
	const isCompleteMatch = (match: RegExpExecArray | null): match is RegExpExecArray =>
		Boolean(
			match?.[1] && (source.length <= sample.length || match[0].length < sample.length || match[0].endsWith('\n')),
		);

	const dollarMatch = /^ {0,3}\$\$[ \t]*(?:\n)?([\s\S]*?)\$\$[ \t]*(?:\n|$)/.exec(sample);
	if (isCompleteMatch(dollarMatch) && !containsBlockStart(dollarMatch[1])) {
		return { type: 'latexBlock', raw: dollarMatch[0], text: dollarMatch[1].trim() };
	}

	const bracketMatch = /^ {0,3}\\\[[ \t]*(?:\n)?([\s\S]*?)\\\][ \t]*(?:\n|$)/.exec(sample);
	if (
		isCompleteMatch(bracketMatch) &&
		looksLikeBracketMath(bracketMatch[1], '\\[') &&
		!containsBlockStart(bracketMatch[1])
	) {
		return { type: 'latexBlock', raw: bracketMatch[0], text: bracketMatch[1].trim() };
	}

	return undefined;
}

export const LatexMarkdownExtensions: TokenizerExtension[] = [
	{
		name: 'latexBlock',
		level: 'block',
		start(source) {
			const match = /(?:^|\n) {0,3}(?:\$\$|\\\[)/.exec(source);
			return match ? match.index + (match[0].startsWith('\n') ? 1 : 0) : undefined;
		},
		tokenizer: tokenizeBlockLatex,
	},
	{
		name: 'latex',
		level: 'inline',
		start(source) {
			const indices = [source.indexOf('$'), source.indexOf('\\('), source.indexOf('\\[')].filter((index) => index >= 0);
			return indices.length > 0 ? Math.min(...indices) : undefined;
		},
		tokenizer: tokenizeInlineLatex,
	},
];
