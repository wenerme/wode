import type { PromqlNode } from './types';

/** Walk expression and label matcher nodes depth first. Return true to skip children. */
export function visitPromql(root: PromqlNode, visit: (node: PromqlNode, parent?: PromqlNode) => boolean | void): void {
	const stack: { node: PromqlNode; parent?: PromqlNode }[] = [{ node: root }];
	while (stack.length) {
		const { node, parent } = stack.pop()!;
		if (visit(node, parent)) continue;
		switch (node.type) {
			case 'Binary':
				stack.push({ node: node.right, parent: node }, { node: node.left, parent: node });
				break;
			case 'Unary':
			case 'Subquery':
				stack.push({ node: node.expr, parent: node });
				break;
			case 'Aggregate':
			case 'Call':
				for (let i = node.args.length - 1; i >= 0; i--) stack.push({ node: node.args[i]!, parent: node });
				break;
			case 'VectorSelector':
			case 'MatrixSelector':
				for (let i = node.matchers.length - 1; i >= 0; i--) stack.push({ node: node.matchers[i]!, parent: node });
				break;
			case 'LabelMatcher':
			case 'NumberLiteral':
			case 'StringLiteral':
				break;
			default:
				node satisfies never;
		}
	}
}
