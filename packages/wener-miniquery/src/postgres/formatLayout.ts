/** Layout options for PostgreSQL AST formatting. The default output remains compact. */
export type PostgresFormatOptions = {
	layout?: 'compact' | 'pretty';
	/** Indentation unit for pretty output. Use spaces or tabs; defaults to two spaces. */
	indent?: string;
	/** Append a semicolon after the last statement or query. Defaults to false. */
	trailingSemicolon?: boolean;
};

function createLayout(pretty: boolean, indent: string) {
	let depth = 0;
	function line(compact = ' '): string {
		return pretty ? `\n${indent.repeat(depth)}` : compact;
	}
	function nested(render: () => string): string {
		if (!pretty) return render();
		depth++;
		try {
			return render();
		} finally {
			depth--;
		}
	}
	function block(render: () => string): string {
		return `(${nested(() => line('') + render())}${line('')})`;
	}
	function list<T>(items: readonly T[], render: (item: T) => string): string {
		if (!items.length) return '';
		if (!pretty || items.length === 1) return ` ${items.map(render).join(', ')}`;
		return nested(() => line() + items.map(render).join(`,${line()}`));
	}
	return { pretty, line, nested, block, list };
}

export type PostgresLayout = ReturnType<typeof createLayout>;
export const compactPostgresLayout: PostgresLayout = /* @__PURE__ */ createLayout(false, '  ');

/** Render breaks only where the AST formatter requests them, never inside opaque SQL literals. */
export function createPostgresLayout(options: PostgresFormatOptions | undefined): PostgresLayout {
	if (options?.layout !== 'pretty') return compactPostgresLayout;
	const indent = options.indent ?? '  ';
	if (!indent.length || indent.length > 16 || /[^ \t]/.test(indent)) {
		throw new Error('PostgreSQL indentation must be 1 to 16 spaces or tabs');
	}
	return createLayout(true, indent);
}
