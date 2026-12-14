import { openArchive, partKey, resolvePart } from './archive';
import { destination, renderBody } from './markdown';
import { check, WordDocumentError, type WordDocumentImage, type WordDocumentResult } from './types';
import { attr, child, children, type Element, parseXml, R, W } from './xml';

export { MaxWordDocumentBytes, WordDocumentError } from './types';
export type { WordDocumentImage, WordDocumentResult };

const PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CT = 'http://schemas.openxmlformats.org/package/2006/content-types';
const strictR = 'http://purl.oclc.org/ooxml/officeDocument/relationships';
export interface Relationship {
	type: string;
	target: string;
	external: boolean;
}

function relationships(root: Element, source: string) {
	check(root.uri === PKG && root.name === 'Relationships');
	const result = new Map<string, Relationship>();
	const ids = new Set<string>();
	for (const e of children(root, 'Relationship', PKG)) {
		const id = attr(e, 'Id', ''),
			type = attr(e, 'Type', ''),
			target = attr(e, 'Target', '');
		check(id && type && !ids.has(id));
		ids.add(id);
		const external = attr(e, 'TargetMode', '') === 'External';
		const base = [R, strictR].find((uri) => type.startsWith(`${uri}/`));
		const kind = base ? type.slice(base.length + 1) : '';
		if (!target) {
			check(external || kind === 'hyperlink');
			continue;
		}
		result.set(id, { type: kind, target: external ? target : resolvePart(source, target), external });
	}
	return result;
}

const raster = new Map(
	Object.entries({
		'image/png': 'png',
		'image/jpeg': 'jpg',
		'image/gif': 'gif',
		'image/bmp': 'bmp',
		'image/webp': 'webp',
		'image/tiff': 'tif',
	}),
);

export interface WordDocumentOptions {
	signal?: AbortSignal;
	imageHref?: (image: { href: string; filename: string }, index: number) => string;
}

function identify(archive: ReturnType<typeof openArchive>, xml: (path: string) => Element) {
	if (!archive.has('[content_types].xml') || !archive.has('_rels/.rels')) return;
	const types = xml('[content_types].xml');
	check(types.uri === CT && types.name === 'Types');
	const overrides = new Map<string, string>();
	for (const e of children(types, 'Override', CT)) {
		const partName = attr(e, 'PartName', '');
		const contentType = attr(e, 'ContentType', '');
		if (partName && contentType) overrides.set(partKey(partName.replace(/^\//, '')), contentType);
	}
	const defaults = new Map(
		children(types, 'Default', CT).map((e) => [attr(e, 'Extension', '')?.toLowerCase(), attr(e, 'ContentType', '')]),
	);
	const mime = (name: string) => {
		const override = overrides.get(name);
		if (override) return override;
		const base = name.slice(name.lastIndexOf('/') + 1);
		const dot = base.lastIndexOf('.');
		return dot >= 0 && dot < base.length - 1 ? defaults.get(base.slice(dot + 1).toLowerCase()) : undefined;
	};
	const main = [...relationships(xml('_rels/.rels'), '').values()].filter((r) => r.type === 'officeDocument');
	if (!main.length) return;
	check(main.length === 1 && !main[0].external);
	const path = main[0].target;
	if (mime(path) !== 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml') return;
	check(archive.has(path));
	return { path, mime };
}

export function isDocxArchive(data: Uint8Array, options?: Pick<WordDocumentOptions, 'signal'>): boolean {
	const signal = options?.signal;
	signal?.throwIfAborted();
	if (data[0] !== 0x50 || data[1] !== 0x4b || data[2] !== 3 || data[3] !== 4) return false;
	try {
		const archive = openArchive(data, signal);
		return !!identify(archive, (path) => parseXml(archive.read([path])[path], signal));
	} catch {
		signal?.throwIfAborted();
		throw new WordDocumentError();
	}
}

export function convertDocxToMarkdown(data: Uint8Array, options?: WordDocumentOptions): WordDocumentResult {
	const signal = options?.signal;
	signal?.throwIfAborted();
	let callbackError: { error: unknown } | undefined;
	try {
		const archive = openArchive(data, signal);
		const xml = (path: string) => parseXml(archive.read([path])[path], signal);
		const identified = identify(archive, xml);
		check(identified);
		const { path, mime } = identified;
		const doc = xml(path),
			body = child(doc, 'body');
		check(doc.uri === W && doc.name === 'document' && body);
		const relPath = path.replace(/[^/]+$/, '_rels/$&.rels');
		const rels = archive.has(relPath) ? relationships(xml(relPath), path) : new Map<string, Relationship>();
		const part = (name: string) => {
			const rel = [...rels.values()].find((r) => r.type === name);
			if (!rel) return;
			check(!rel.external);
			const tree = xml(rel.target);
			check(tree.name === name && tree.uri === W);
			return tree;
		};
		const warnings = new Set<string>();
		if ([...rels.values()].some((r) => ['header', 'footer', 'comments', 'endnotes', 'footnotes'].includes(r.type)))
			warnings.add('Headers, footers, comments, and notes are omitted.');
		const assets = new Map<string, { href: string; filename: string; mediaType: string }>();
		const image = (target: string) => {
			const mediaType = mime(target),
				ext = mediaType && raster.get(mediaType);
			if (!mediaType || !ext || !archive.has(target)) return;
			if (!assets.has(target)) {
				const filename = `image-${assets.size + 1}.${ext}`;
				const original = { href: `assets/${filename}`, filename };
				let rawHref: string;
				if (options?.imageHref) {
					try {
						rawHref = options.imageHref(original, assets.size) ?? original.href;
					} catch (error) {
						callbackError = { error };
						throw error;
					}
				} else {
					rawHref = original.href;
				}
				const href = destination(rawHref);
				check(href.length > 0 && href.length <= 8192);
				assets.set(target, { href, filename, mediaType });
			}
			return assets.get(target)!.href;
		};
		const markdown = renderBody(body, part('styles'), part('numbering'), rels, image, warnings);
		const bytes = assets.size ? archive.read(assets.keys(), true) : ({} as Record<string, Uint8Array>);
		signal?.throwIfAborted();
		return {
			markdown,
			warnings: [...warnings],
			images: [...assets].map(([target, img]) => ({ ...img, data: bytes[target] })),
		};
	} catch {
		if (callbackError) throw callbackError.error;
		signal?.throwIfAborted();
		throw new WordDocumentError();
	}
}
