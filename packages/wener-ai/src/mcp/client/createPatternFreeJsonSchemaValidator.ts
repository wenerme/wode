import type { JsonSchemaType, jsonSchemaValidator } from '@modelcontextprotocol/client';
import { DefaultJsonSchemaValidator } from '@modelcontextprotocol/client/_shims';

/**
 * MCP 服务端同时控制 outputSchema 和 structuredContent。同步正则回溯不能用 AbortSignal 中断，
 * 因此在 SDK 编译前移除服务端提供的 pattern 和 patternProperties。其他校验仍由 SDK 负责，
 * 不限制 schema 的总大小、引用递归或其他验证开销。
 */
export function createPatternFreeJsonSchemaValidator(base?: jsonSchemaValidator): jsonSchemaValidator {
	const shared = base ?? new DefaultJsonSchemaValidator();
	return {
		getValidator(schema) {
			const risk = inspectReferences(schema);
			// 扩展字段中的别名可能写入 SDK 的注册表，不与其他工具共享。显式 base 由调用方管理。
			const validator = risk.isolate && !base ? new DefaultJsonSchemaValidator() : shared;
			return validator.getValidator(stripPatterns(schema, !risk.dropRefs));
		},
	};
}

/**
 * 只在 schema 位置放宽正则约束，不修改入参。属性名和 const、enum、default、examples 等数据保留。
 * 只允许引用文档根或本地定义，避免校验器把未处理的数据当作 schema 编译。
 */
export function stripJsonSchemaPatterns<T = JsonSchemaType>(schema: T): T {
	return stripPatterns(schema, !inspectReferences(schema).dropRefs);
}

function stripPatterns<T>(schema: T, allowRefs: boolean): T {
	const first = strip(schema, 0, false, allowRefs);
	return (first.changed ? strip(schema, 0, true, allowRefs) : first).value as T;
}

const MaxSchemaDepth = 64;
const MaxDescribedPatternLength = 256;
const SchemaKeywords = new Set([
	'additionalItems',
	'additionalProperties',
	'contains',
	'contentSchema',
	'else',
	'if',
	'items',
	'not',
	'propertyNames',
	'then',
	'unevaluatedItems',
	'unevaluatedProperties',
]);
// draft-07 的 items 也可以是元组。
const SchemaListKeywords = new Set(['allOf', 'anyOf', 'items', 'oneOf', 'prefixItems']);
const SchemaMapKeywords = new Set(['$defs', 'definitions', 'dependencies', 'dependentSchemas', 'properties']);
const UnevaluatedKeywords = new Set(['unevaluatedItems', 'unevaluatedProperties']);
// 根 $id 会触发 SDK 跨工具查找缓存。浏览器校验器的绝对引用缓存也不能由服务端指定。
const IdentityKeywords = new Set(['$id', 'id', '$anchor', '$dynamicAnchor', '$recursiveAnchor']);
const AbsoluteKeywords = new Set(['__absolute_ref__', '__absolute_uri__', '__absolute_recursive_ref__']);
// 排除 %，避免解码后多出一段路径。
const LocalSchemaRef = /^#(?:\/(?:\$defs|definitions)\/[^/%]+)?$/u;

function mayAliasLocalPointer(id: string): boolean {
	const at = id.indexOf('#');
	if (at === -1) return id === '';
	const fragment = id.slice(at);
	// Only fragment pointers (and the document root) can match the $refs we keep.
	// Encoded fragments are treated conservatively to cover validator URI normalization.
	return fragment === '#' || fragment.startsWith('#/') || fragment.includes('%');
}

/** Isolating SDK registries need not disable harmless local references. */
function inspectReferences(schema: unknown): { isolate: boolean; dropRefs: boolean } {
	const result = { isolate: false, dropRefs: false };
	const record = (dropRefs: boolean) => {
		result.isolate = true;
		result.dropRefs ||= dropRefs;
	};
	function visit(value: unknown, depth: number, schemaPosition: boolean): void {
		if (typeof value !== 'object' || value === null) return;
		if (depth > MaxSchemaDepth * 2) {
			record(true);
			return;
		}
		if (Array.isArray(value)) {
			for (const item of value) visit(item, depth + 1, false);
			return;
		}
		if (!isRecord(value)) return;
		for (const key of AbsoluteKeywords) {
			if (Object.hasOwn(value, key)) record(schemaPosition);
		}
		for (const key of ['$id', 'id']) {
			const id = value[key];
			if (typeof id !== 'string') continue;
			if (schemaPosition && depth === 0) continue; // The root identity is removed, retaining intra-document refs.
			// Nested schema identifiers change the base of references. Ordinary data
			// ids (e.g. "issue#3") cannot alias an allowed fragment pointer.
			record(schemaPosition || mayAliasLocalPointer(id));
		}
		for (const key of ['$anchor', '$dynamicAnchor', '$recursiveAnchor']) {
			const anchor = value[key];
			if (typeof anchor === 'string')
				record(mayAliasLocalPointer(`#${anchor}`) || anchor.includes('#') || anchor.includes('/'));
		}
		for (const [key, child] of Object.entries(value)) {
			if (schemaPosition && SchemaListKeywords.has(key) && Array.isArray(child)) {
				for (const item of child) visit(item, depth + 1, true);
			} else if (schemaPosition && SchemaMapKeywords.has(key) && isRecord(child)) {
				// The keys of these maps are property/definition names, not schema metadata.
				for (const item of Object.values(child)) visit(item, depth + 1, true);
			} else {
				visit(child, depth + 1, schemaPosition && SchemaKeywords.has(key));
			}
		}
	}
	visit(schema, 0, true);
	return result;
}

type Stripped = { value: unknown; changed: boolean };

/** 第二遍把本地引用视为可能已放宽，并去掉依赖分支评估结果的 unevaluated*。 */
function strip(schema: unknown, depth: number, relaxed: boolean, allowRefs: boolean): Stripped {
	if (typeof schema === 'boolean') return { value: schema, changed: false };
	if (!isRecord(schema) || depth > MaxSchemaDepth) return { value: {}, changed: true };
	const out: Record<string, unknown> = {};
	const changedKeys = new Set<string>();
	let changed = false;
	const sub = (key: string, value: unknown) => {
		const result = strip(value, depth + 1, relaxed, allowRefs);
		if (result.changed) changedKeys.add(key);
		return result.value;
	};
	for (const [key, value] of Object.entries(schema)) {
		// Cache/URI metadata removal alone does not widen data validation. Only
		// actual constraint changes trigger the second pass below.
		if (IdentityKeywords.has(key) || AbsoluteKeywords.has(key)) continue;
		if (
			key === '__proto__' ||
			key === 'pattern' ||
			key === 'patternProperties' ||
			key === '$dynamicRef' ||
			key === '$recursiveRef' ||
			(key === '$ref' && !(allowRefs && typeof value === 'string' && LocalSchemaRef.test(value))) ||
			(relaxed && UnevaluatedKeywords.has(key))
		) {
			changed = true;
			continue;
		}
		if (key === '$ref' && relaxed) changed = true;
		// 畸形的 schema 容器不能透传，例如校验器可能按下标继续读取数组形式的 $defs。
		if (SchemaListKeywords.has(key) && Array.isArray(value)) out[key] = value.map((item) => sub(key, item));
		else if (SchemaKeywords.has(key) && isSchema(value)) out[key] = sub(key, value);
		else if (SchemaMapKeywords.has(key) && isRecord(value)) {
			const entries: Record<string, unknown> = {};
			for (const [name, item] of Object.entries(value)) {
				if (name === '__proto__') changed = true;
				else entries[name] = key === 'dependencies' && isStringList(item) ? item : sub(key, item);
			}
			out[key] = entries;
		} else if (SchemaKeywords.has(key) || SchemaListKeywords.has(key) || SchemaMapKeywords.has(key)) changed = true;
		else out[key] = value;
	}
	// 子条件放宽可能导致否定、分支选择、唯一匹配和匹配上限反而更严格。
	if (changedKeys.size > 0) changed = true;
	if (changedKeys.has('not')) delete out.not;
	if (changedKeys.has('if')) {
		delete out.if;
		delete out.then;
		delete out.else;
	}
	if (changedKeys.has('contains')) delete out.maxContains;
	if (changedKeys.has('oneOf')) {
		const branches = out.oneOf;
		delete out.oneOf;
		if (out.anyOf === undefined) out.anyOf = branches;
		else out.allOf = [...(Array.isArray(out.allOf) ? out.allOf : []), { anyOf: branches }];
	}
	if (typeof schema.pattern === 'string' && schema.pattern.length <= MaxDescribedPatternLength) {
		const hint = `pattern: ${schema.pattern}`;
		out.description = typeof out.description === 'string' && out.description ? `${out.description}\n${hint}` : hint;
	}
	const rest = out.additionalProperties;
	if (isRecord(schema.patternProperties) && rest !== undefined && rest !== true) {
		const matched = Object.values(schema.patternProperties).map((item) => sub('patternProperties', item));
		if (matched.length > 0) out.additionalProperties = { anyOf: rest === false ? matched : [rest, ...matched] };
	}
	return { value: out, changed };
}

function isSchema(value: unknown): boolean {
	return typeof value === 'boolean' || isRecord(value);
}

function isStringList(value: unknown): boolean {
	return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
