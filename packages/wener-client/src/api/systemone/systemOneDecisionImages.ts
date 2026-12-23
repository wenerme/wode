/**
 * SystemOne Decision 请求里的图片：assets 的 `data_base64`，以及 state、instructions、criteria 等文本里的图片 data URL
 * （OpenRouter image_url）。这里只做识别、替换与计数，不依赖哈希，前后端都能用。
 */

/**
 * 文本里任意位置的图片 data URL，覆盖记录时容易漏掉的写法：
 * - 带参数：`data:image/png;name=a.png;base64,…`（参数段不跨引号、空白、尖括号和 `:`；排除 `:` 让参数段停在下一个
 *   `data:` 之前，否则「很多个 `data:image/png;` 连在一起」这种输入会退化成 O(n²)）；`base64` 不区分大小写；
 * - base64 里的 URL-safe 字符（`-`、`_`）、百分号编码（`%2B`、`%2F`、`%3D`）、中间的 `=`；
 * - MIME/PEM 式按固定列宽换行（`\n`、`\r\n`，也包括 JSON 转义成字面量的 `\\n`）：只有前一段至少 60 个 base64 字符、
 *   换行后紧跟至少 4 个 base64 字符时才继续（base64 按 4 个字符一组，最后一行也至少 4 个），所以 Markdown 列表
 *   （`\n- item`）、空行、短行之后的文本不会被吞掉。取舍：长行之后紧跟一个 4 个字母以上的词（`\nThereafter`）会被
 *   当成续行一起替换，宁可多替换几个字，不漏图片字节。
 * 匹配到第一个不属于上面这些的字符为止（引号、括号、空白、逗号等），JSON 与 Markdown 的结构字符不会被替换。
 *
 * 已知不覆盖（这些写法下图片字节可能留在日志里）：
 * - 换行宽度小于 60 列：只替换第一行，后面的行原样保留；
 * - 换行前后有空白（`" \n"`、`"\n\t"`）：同样只替换到空白之前；
 * - 参数值带引号或空格（`;name="a b.png"`）：整个 data URL 匹配不上，不替换；
 * - 参数值里有 `:`：有意排除，为了避免上面说的 O(n²)，整个 data URL 不替换。
 */
const SystemOneEmbeddedImageDataUrlPattern =
	/data:image\/(?<format>[a-z0-9.+-]+)(?:;[^,;:"'\s<>]*)*;base64,(?<data>[A-Za-z0-9+/=_%-]+(?:(?:\r?\n|\\r\\n|\\n)(?=[A-Za-z0-9+/=_%-]{4})(?<=[A-Za-z0-9+/=_%-]{60}(?:\r?\n|\\r\\n|\\n))[A-Za-z0-9+/=_%-]+)*)/giu;

export type SystemOneImageReplacer = (image: { format: string; base64: string }) => string;

/**
 * 把 SystemOne 形状的请求体里的图片换成 `replace` 的结果：assets 的 `data_base64`，以及其余字段里所有字符串中的图片
 * data URL（整串是 data URL 时整串替换，嵌在文本里时只替换那一段）。`base64` 已规整成标准 base64（去掉换行、
 * 解开百分号编码、URL-safe 字符换回 `+/`）。不修改入参；不是对象的值原样返回。
 */
export function replaceSystemOneDecisionImages<T>(body: T, replace: SystemOneImageReplacer): T {
	if (!isRecord(body)) return body;
	const next: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(body)) {
		next[key] = key === 'assets' && isRecord(value) ? replaceAssets(value, replace) : replaceDataUrls(value, replace);
	}
	return next as T;
}

/** 请求里的图片统计（只用于 usage 摘要）：资产数与 data URL 数之和、解码后字节估算之和。 */
export function countSystemOneDecisionImages(body: unknown): { count: number; bytes: number } {
	const stats = { count: 0, bytes: 0 };
	if (!isRecord(body)) return stats;
	if (isRecord(body.assets)) {
		for (const asset of Object.values(body.assets)) {
			stats.count++;
			if (isRecord(asset) && typeof asset.data_base64 === 'string') stats.bytes += base64Bytes(asset.data_base64);
		}
	}
	const { assets: _assets, ...rest } = body;
	visitStrings(rest, (value) => {
		for (const match of value.matchAll(SystemOneEmbeddedImageDataUrlPattern)) {
			stats.count++;
			stats.bytes += base64Bytes(normalizeImageBase64(match.groups?.data ?? ''));
		}
	});
	return stats;
}

/**
 * 规整成标准 base64：去掉换行（含 JSON 转义的 `\\n`），解开 `%2B`、`%2F`、`%3D`，URL-safe 的 `-_` 换回 `+/`。
 * 走在请求路径上（usage 摘要、脱敏），大图可能几十 MiB：只对出现了的字符做原生 replaceAll，不用逐个匹配的回调。
 */
function normalizeImageBase64(value: string): string {
	if (!/[^A-Za-z0-9+/=]/u.test(value)) return value;
	let next = value;
	if (next.includes('\\')) next = next.replaceAll('\\r\\n', '').replaceAll('\\n', '');
	if (next.includes('\r')) next = next.replaceAll('\r', '');
	if (next.includes('\n')) next = next.replaceAll('\n', '');
	if (next.includes('%'))
		next = next.replace(/%(?:2B|2F|3D)/giu, (token) => PercentDecoded[token.toUpperCase()] ?? token);
	if (next.includes('-')) next = next.replaceAll('-', '+');
	if (next.includes('_')) next = next.replaceAll('_', '/');
	return next;
}

const PercentDecoded: Record<string, string> = { '%2B': '+', '%2F': '/', '%3D': '=' };

/** base64 解码后的字节数（按长度与 `=` 填充估算，不解码）。 */
export function base64Bytes(value: string): number {
	const length = value.length;
	const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
	return Math.max(0, Math.floor((length * 3) / 4) - padding);
}

function replaceAssets(assets: Record<string, unknown>, replace: SystemOneImageReplacer): Record<string, unknown> {
	const next: Record<string, unknown> = {};
	for (const [reference, asset] of Object.entries(assets)) {
		if (!isRecord(asset) || typeof asset.data_base64 !== 'string') {
			next[reference] = asset;
			continue;
		}
		const format = typeof asset.format === 'string' ? asset.format : 'unknown';
		next[reference] = { ...asset, data_base64: replace({ format, base64: asset.data_base64 }) };
	}
	return next;
}

function replaceDataUrlString(value: string, replace: SystemOneImageReplacer): string {
	return value.replace(SystemOneEmbeddedImageDataUrlPattern, (...args) => {
		const groups = args.at(-1) as { format: string; data: string };
		return replace({ format: groups.format.toLowerCase(), base64: normalizeImageBase64(groups.data) });
	});
}

function replaceDataUrls(root: unknown, replace: SystemOneImageReplacer): unknown {
	if (typeof root === 'string') return replaceDataUrlString(root, replace);
	if (root === null || typeof root !== 'object') return root;
	const cloned = new WeakMap<object, unknown>();
	const cloneContainer = (source: object): unknown => {
		const existing = cloned.get(source);
		if (existing !== undefined) return existing;
		const copy: unknown = Array.isArray(source) ? new Array(source.length) : {};
		cloned.set(source, copy);
		stack.push([source, copy]);
		return copy;
	};
	const stack: Array<[object, unknown]> = [];
	const result = cloneContainer(root);
	while (stack.length > 0) {
		const entry = stack.pop();
		if (!entry) continue;
		const [source, target] = entry;
		if (Array.isArray(source)) {
			const out = target as unknown[];
			for (let i = 0; i < source.length; i++) {
				const item = source[i];
				out[i] =
					typeof item === 'string'
						? replaceDataUrlString(item, replace)
						: item !== null && typeof item === 'object'
							? cloneContainer(item)
							: item;
			}
		} else {
			const out = target as Record<string, unknown>;
			for (const [key, item] of Object.entries(source)) {
				out[key] =
					typeof item === 'string'
						? replaceDataUrlString(item, replace)
						: item !== null && typeof item === 'object'
							? cloneContainer(item)
							: item;
			}
		}
	}
	return result;
}

function visitStrings(root: unknown, visit: (value: string) => void): void {
	const seen = new WeakSet<object>();
	const stack: unknown[] = [root];
	while (stack.length > 0) {
		const value = stack.pop();
		if (typeof value === 'string') {
			visit(value);
			continue;
		}
		if (value === null || typeof value !== 'object' || seen.has(value)) continue;
		seen.add(value);
		const items = Array.isArray(value) ? value : Object.values(value);
		for (let i = items.length - 1; i >= 0; i--) stack.push(items[i]);
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}
