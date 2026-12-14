import { SaxesParser } from 'saxes';
import { check, WordDocumentError } from './types';

export const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
export const WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const strict = new Map([
	['wordprocessingml/main', W],
	['officeDocument/relationships', R],
	['drawingml/main', A],
	['drawingml/wordprocessingDrawing', WP],
]);
function ns(uri: string) {
	const prefix = 'http://purl.oclc.org/ooxml/';
	return uri.startsWith(prefix) ? (strict.get(uri.slice(prefix.length)) ?? uri) : uri;
}
export interface Element {
	name: string;
	uri: string;
	attrs: Map<string, string>;
	kids: Element[];
	text: string;
}
export const attr = (e: Element | undefined, key: string, uri = W) => e?.attrs.get(`${uri}|${key}`);
export const children = (e: Element | undefined, name: string, uri = W) =>
	e?.kids.filter((n) => n.name === name && n.uri === uri) ?? [];
export const child = (e: Element | undefined, name: string, uri = W) =>
	e?.kids.find((n) => n.name === name && n.uri === uri);
export const val = (e: Element | undefined, key: string) => attr(child(e, key), 'val');

export function parseXml(bytes: Uint8Array, signal?: AbortSignal): Element {
	const encoding =
		bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
	const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
	check(text.length <= 8 * 1024 * 1024);
	const stack: Element[] = [];
	let root: Element | undefined,
		nodes = 0;
	const parser = new SaxesParser({ xmlns: true });
	parser.on('doctype', () => {
		throw new WordDocumentError();
	});
	parser.on('opentag', (tag) => {
		if (++nodes % 1024 === 0) signal?.throwIfAborted();
		check(nodes <= 160000 && stack.length < 128);
		const node: Element = { name: tag.local, uri: ns(tag.uri), attrs: new Map(), kids: [], text: '' };
		const attributes = Object.values(tag.attributes);
		check(attributes.length <= 256);
		for (const a of attributes) node.attrs.set(`${ns(a.uri)}|${a.local}`, a.value);
		if (stack.length) stack[stack.length - 1].kids.push(node);
		else root = node;
		stack.push(node);
	});
	parser.on('closetag', () => {
		stack.pop();
	});
	const append = (value: string) => {
		if (stack.length) stack[stack.length - 1].text += value;
	};
	parser.on('text', append);
	parser.on('cdata', append);
	parser.write(text).close();
	check(root);
	return root;
}
