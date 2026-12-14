import type { SqliteNode } from './types';

/** Walk AST nodes depth first. Return true to skip the current node's children. */
export function visitSqlite(
	root: SqliteNode | readonly SqliteNode[],
	visit: (node: SqliteNode, parent?: SqliteNode) => boolean | undefined | void,
): void {
	const stack: { value: object; parent?: SqliteNode }[] = [{ value: root }];
	while (stack.length) {
		const { value, parent } = stack.pop()!;
		let next = parent;
		if ('type' in value) {
			const node = value as SqliteNode;
			if (visit(node, parent)) continue;
			next = node;
		}
		const children: unknown[] = Array.isArray(value) ? value : Object.values(value);
		for (let i = children.length - 1; i >= 0; i--) {
			const child = children[i];
			if (child && typeof child === 'object') stack.push({ value: child, parent: next });
		}
	}
}
