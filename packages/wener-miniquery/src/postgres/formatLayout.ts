/** Layout options for PostgreSQL AST formatting. The default output remains compact. */
export type PostgresFormatOptions = {
	layout?: 'compact' | 'pretty';
	/** Quote only identifiers that need it, or quote every identifier. Defaults to `minimal`. */
	quoteIdentifiers?: 'minimal' | 'always';
	/** Indentation unit for pretty output. Use spaces or tabs; defaults to two spaces. */
	indent?: string;
	/** Append a semicolon after the last statement or query. Defaults to false. */
	trailingSemicolon?: boolean;
};

function createLayout(
	pretty: boolean,
	indent: string,
	quoteIdentifiers: NonNullable<PostgresFormatOptions['quoteIdentifiers']>,
) {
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
	return { pretty, quoteIdentifiers, line, nested, block, list };
}

export type PostgresLayout = ReturnType<typeof createLayout>;
export const compactPostgresLayout: PostgresLayout = /* @__PURE__ */ createLayout(false, '  ', 'minimal');
export const quotedCompactPostgresLayout: PostgresLayout = /* @__PURE__ */ createLayout(false, '  ', 'always');

/** Render breaks only where the AST formatter requests them, never inside opaque SQL literals. */
export function createPostgresLayout(options: PostgresFormatOptions | undefined): PostgresLayout {
	const quoteIdentifiers = options?.quoteIdentifiers ?? 'minimal';
	if (quoteIdentifiers !== 'minimal' && quoteIdentifiers !== 'always') {
		throw new TypeError('Invalid PostgreSQL identifier quoting option');
	}
	if (options?.layout !== 'pretty') {
		return quoteIdentifiers === 'always' ? quotedCompactPostgresLayout : compactPostgresLayout;
	}
	const indent = options.indent ?? '  ';
	if (!indent.length || indent.length > 16 || /[^ \t]/.test(indent)) {
		throw new Error('PostgreSQL indentation must be 1 to 16 spaces or tabs');
	}
	return createLayout(true, indent, quoteIdentifiers);
}
