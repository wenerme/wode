// Do not round SQL numeric literals through JS Number before validating them.
interface DecimalArgument {
	decimal: string;
}

export type RegionValue = string | boolean | null | DecimalArgument;
export interface RegionArgs {
	args: Record<string, RegionValue>;
	flags: string[];
}

type Column = [name: string, type: string, rest?: string];
type Item = Column | string;
type Option = 'boolean' | 'string' | 'uid' | 'order-default';
interface Definition {
	options: Record<string, Option>;
	positional?: 'PascalCase' | 'fields';
	note?: string;
	render: (args: RegionArgs['args'], values: string[]) => Item[];
}

function bool(...names: string[]): Record<string, Option> {
	return Object.fromEntries(names.map((name) => [name, 'boolean']));
}

function literal(value: string): string {
	const escaped = value.replaceAll("'", "''");
	return escaped.includes('\\') ? `E'${escaped.replaceAll('\\', '\\\\')}'` : `'${escaped}'`;
}

function splitValues(value: string): string[] {
	const values = value.split(/[|,]/).map((part) => part.trim());
	if (values.includes('') || new Set(values).size !== values.length) {
		throw new Error('Expected distinct, non-empty values');
	}
	return values;
}

function checkIn(name: string, values: string[]) {
	return `check (${name} in (${values.map(literal).join(', ')}))`;
}

function enumColumn(name: string, values: string[], def: string | undefined, check: boolean, nullable = false): Column {
	const parts = nullable ? [] : ['not null'];
	if (def !== undefined) parts.push(`default ${literal(def)}`);
	if (check && values.length) {
		if (def !== undefined && !values.includes(def)) {
			throw new Error(`${name} default "${def}" is not in allowed values: ${values.join(', ')}`);
		}
		parts.push(checkIn(name, values));
	}
	return [name, 'text', parts.join(' ')];
}

function alias(args: RegionArgs['args'], a: string, b: string, fallback: boolean) {
	if (a in args && b in args && args[a] !== args[b]) throw new Error(`Conflicting options: ${a}, ${b}`);
	return args[a] ?? args[b] ?? fallback;
}

function requires(args: RegionArgs['args'], enabled: boolean, parent: string, ...keys: string[]) {
	if (enabled) return;
	for (const key of keys) {
		if (key in args) throw new Error(`${key} requires ${parent}`);
	}
}

const now = 'not null default current_timestamp';
const jsonDefault = "not null default '{}'";
const orderDefault = "nextval('seq_display_order')";
const integerBounds: Record<string, readonly [bigint, bigint]> = {
	smallint: [-32768n, 32767n],
	integer: [-2147483648n, 2147483647n],
	bigint: [-9223372036854775808n, 9223372036854775807n],
};
function isDecimal(value: RegionValue | undefined): value is DecimalArgument {
	return (
		typeof value === 'object' &&
		value !== null &&
		typeof value.decimal === 'string' &&
		/^-?\d+(?:\.\d+)?$/u.test(value.decimal)
	);
}

// Repositories can choose their own tenant model; keep the column and the
// generated uniqueness scope on the same local default.
const DEFAULT_TID = true;
const tenantDefault = 'not null default public.current_tenant_id()';
const tenantRef = 'references public.tenant (tid)';
const sensitivities = ['Public', 'Internal', 'Confidential', 'Restricted'];
const common: Record<string, Column> = {
	uid: ['uid', 'uuid', 'not null default gen_random_uuid() unique'],
	tid: ['tid', 'text', `${tenantDefault} ${tenantRef}`],
	eid: ['eid', 'text'],
	cid: ['cid', 'text'],
	rid: ['rid', 'text'],
	key: ['key', 'text', 'not null'],
	slug: ['slug', 'text', 'not null'],
	code: ['code', 'text'],
	version: ['version', 'text', "not null default '0.0.0'"],
	title: ['title', 'text', 'not null'],
	summary: ['summary', 'text'],
	description: ['description', 'text'],
	notes: ['notes', 'text'],
	tags: ['tags', 'text[]', "not null default '{}'"],
	revision: ['revision', 'bigint', 'not null default 1'],
	metadata: ['metadata', 'jsonb', jsonDefault],
	raw: ['raw', 'jsonb'],
	managed_by: ['managed_by', 'text'],
	pinned_at: ['pinned_at', 'timestamptz'],
	display_order: ['display_order', 'bigint', `not null default ${orderDefault}`],
	parent_id: ['parent_id', 'text'],
	entity_type: ['entity_type', 'text', 'not null'],
	entity_id: ['entity_id', 'text', 'not null'],
	sensitivity: ['sensitivity', 'text', checkIn('sensitivity', sensitivities)],
};

function timestamps(softDelete = true, update = true): Column[] {
	const cols: Column[] = [['created_at', 'timestamptz', now]];
	if (update) cols.push(['updated_at', 'timestamptz', now]);
	if (softDelete) cols.push(['deleted_at', 'timestamptz']);
	return cols;
}

const extensible: Column[] = ['attributes', 'properties', 'extensions'].map((name) => [name, 'jsonb', jsonDefault]);
const owners = [
	['User', 'user', 'users'],
	['Team', 'team', 'team'],
	['ServiceAccount', 'service_account', 'service_account'],
];
const enumOptions = { values: 'string', default: 'string', check: 'boolean' } as const;

const definitions: Record<string, Definition> = {
	fields: {
		options: {},
		positional: 'fields',
		render: (_, names) => names.map((name) => common[name]),
	},
	id: {
		options: {
			...bool('tid', 'tid_required', 'tid_fk', 'uid_v7', 'sid', 'eid', 'vendor', 'timestamps'),
			prefix: 'string',
			uid: 'uid',
			seq: 'string',
		},
		note: 'sid uses public.next_entity_sid in the current tenant; seq overrides the type name (defaults to prefix)',
		render(a) {
			const prefix = String(a.prefix ?? 'ent');
			if (!/^[a-z][a-z0-9_]*$/.test(prefix)) throw new Error('Invalid id prefix');
			const tid = (a.tid ?? DEFAULT_TID) === true;
			requires(a, tid, 'tid', 'tid_required', 'tid_fk');
			requires(a, a.sid === true, 'sid', 'seq');
			if ((a.uid === false && a.uid_v7) || (a.uid === 'v7' && a.uid_v7 === false)) {
				throw new Error('Conflicting uid and uid_v7');
			}
			const cols: Column[] = [['id', 'text', `not null default '${prefix}_' || public.gen_ulid() primary key`]];
			if (a.uid !== false) {
				cols.push(a.uid === 'v7' || a.uid_v7 ? ['uid', 'uuid', 'not null default uuidv7() unique'] : common.uid);
			}
			if (a.timestamps) cols.push(...timestamps());
			if (tid) {
				const parts = [a.tid_required !== false && tenantDefault, a.tid_fk !== false && tenantRef];
				cols.push(['tid', 'text', parts.filter(Boolean).join(' ')]);
			}
			if (a.sid === true) {
				const typeName = typeof a.seq === 'string' ? a.seq : prefix;
				cols.push(['sid', 'bigint', `not null default public.next_entity_sid(${literal(typeName)})`]);
			}
			if (a.eid) cols.push(tid ? common.eid : ['eid', 'text', 'unique']);
			if (a.vendor) cols.push(common.cid, common.rid);
			return cols;
		},
	},
	idempotency: {
		options: bool('required', 'unique'),
		render: (a) => [
			['idempotency_key', 'text', [a.required && 'not null', a.unique && 'unique'].filter(Boolean).join(' ')],
		],
	},
	schedule: {
		options: { ...bool('strict', 'exdates'), timezone: 'string' },
		render(a) {
			const strict = a.strict !== false;
			const cols: Item[] = [
				['kind', 'text', "not null check (kind in ('Once', 'Interval', 'Cron', 'RRule'))"],
				['run_at', 'timestamptz'],
				['interval_seconds', 'integer', 'check (interval_seconds > 0)'],
				['anchor_at', 'timestamptz'],
				['cron', 'text', strict ? "check (btrim(cron) <> '')" : undefined],
				['rrule', 'text', strict ? "check (btrim(rrule) <> '')" : undefined],
			];
			if (a.exdates) cols.push(['exdates', 'timestamptz[]', "not null default '{}'"]);
			// Strict schedules require the target schema to provide check_timezone(text).
			const check = strict ? ' check (check_timezone(timezone))' : '';
			cols.push(['timezone', 'text', `not null default ${literal(String(a.timezone ?? 'UTC'))}${check}`]);
			if (strict) {
				cols.push(
					"check ((kind = 'Once') = (run_at is not null))",
					"check ((kind = 'Interval') = (interval_seconds is not null))",
					"check ((kind in ('Interval', 'RRule')) = (anchor_at is not null))",
					"check ((kind = 'Cron') = (cron is not null))",
					"check ((kind = 'RRule') = (rrule is not null))",
				);
			}
			return cols;
		},
	},
	error: {
		options: {},
		render: () => [
			['error_code', 'text'],
			['error_type', 'text'],
			['error_message', 'text'],
		],
	},
	content: {
		options: { ...enumOptions, ...bool('markdown', 'html', 'content', 'json', 'required') },
		render(a, values) {
			const data: Column[] = [['text', 'text']];
			if (a.markdown !== false) data.push(['markdown', 'text']);
			if (a.html !== false) data.push(['html', 'text']);
			if (alias(a, 'content', 'json', true)) data.push(['content', 'jsonb']);
			const format = enumColumn('format', values, String(a.default ?? 'PlainText'), a.check !== false);
			const cols: Item[] = [format, ...data];
			if (a.required) cols.push(`check (${data.map(([name]) => `${name} is not null`).join(' or ')})`);
			return cols;
		},
	},
	timestamps: {
		options: bool('soft_delete'),
		render: (a) => timestamps(a.soft_delete !== false),
	},
	audit: {
		options: bool('user', 'actor', 'update', 'delete', 'soft_delete', 'time', 'timestamps'),
		render(a) {
			const update = a.update !== false;
			const deleted = Boolean(alias(a, 'delete', 'soft_delete', true));
			const cols: Column[] = [];
			if (alias(a, 'user', 'actor', false)) {
				cols.push(['created_by_id', 'text']);
				if (update) cols.push(['updated_by_id', 'text']);
				if (deleted) cols.push(['deleted_by_id', 'text']);
			}
			if (alias(a, 'time', 'timestamps', true)) cols.push(...timestamps(deleted, update));
			return cols;
		},
	},
	extensible: { options: {}, render: () => extensible },
	meta: {
		options: bool('metadata', 'extensible', 'raw'),
		render(a) {
			const cols: Column[] = [];
			if (a.metadata) cols.push(common.metadata);
			if (a.extensible !== false) cols.push(...extensible);
			if (a.raw) cols.push(common.raw);
			return cols;
		},
	},
	user: {
		options: { required: 'boolean', on_delete: 'string' },
		render(a) {
			const action = String(a.on_delete ?? 'cascade').toLowerCase();
			if (!['cascade', 'restrict', 'no action', 'set null', 'set default'].includes(action)) {
				throw new Error('Invalid on_delete action');
			}
			if (a.required !== false && action.startsWith('set ')) throw new Error(`${action} requires !required`);
			return [
				['user_id', 'text', `${a.required !== false ? 'not null ' : ''}references users (id) on delete ${action}`],
			];
		},
	},
	entity: {
		options: { ...bool('required', 'check'), values: 'string' },
		positional: 'PascalCase',
		render: (a, values) => [
			enumColumn('entity_type', values, undefined, a.check !== false, !a.required),
			['entity_id', 'text', a.required ? 'not null' : undefined],
		],
	},
	customer: {
		options: bool('required', 'generated'),
		render(a) {
			const cols: Column[] = [
				enumColumn('customer_type', ['Account', 'Contact'], undefined, true, !a.required),
				['customer_id', 'text', a.required ? 'not null' : undefined],
			];
			if (a.generated !== false) {
				for (const type of ['Account', 'Contact']) {
					const name = type.toLowerCase();
					const expr = `case when customer_type = '${type}' then customer_id end`;
					cols.push([`${name}_id`, 'text', `generated always as (${expr}) stored references crm_${name} (id)`]);
				}
			}
			return cols;
		},
	},
	owner: {
		options: { ...bool('required', 'generated', ...owners.map(([, flag]) => flag)), values: 'string' },
		positional: 'PascalCase',
		render(a, values) {
			const types = values.length ? values : owners.map(([type]) => type);
			const cols: Item[] = [
				enumColumn('owner_type', types, undefined, true, !a.required),
				['owner_id', 'text', a.required ? 'not null' : undefined],
			];
			for (const [type, flag, table] of owners) {
				if (!types.includes(type)) {
					if (a[flag]) throw new Error(`${flag} requires owner type ${type}`);
					continue;
				}
				if (!(a[flag] ?? a.generated)) continue;
				const expr = `case when owner_type = '${type}' then owner_id end`;
				cols.push([`owner_${flag}_id`, 'text', `generated always as (${expr}) stored references ${table} (id)`]);
			}
			if (!a.required) cols.push('check ((owner_type is null) = (owner_id is null))');
			return cols;
		},
	},
	visibility: {
		options: { ...enumOptions, sensitivity: 'boolean', sensitivity_default: 'string' },
		positional: 'PascalCase',
		render(a, values) {
			requires(a, a.sensitivity === true, 'sensitivity', 'sensitivity_default');
			const check = a.check !== false;
			const allowed = values.length ? values : ['Private', 'Internal', 'Public'];
			const cols = [enumColumn('visibility', allowed, String(a.default ?? allowed[0]), check)];
			if (a.sensitivity) {
				cols.push(enumColumn('sensitivity', sensitivities, String(a.sensitivity_default ?? 'Internal'), check));
			}
			return cols;
		},
	},
	state: {
		options: {
			...enumOptions,
			...bool('state_meta', 'status', 'status_user'),
			status_default: 'string',
			status_values: 'string',
		},
		positional: 'PascalCase',
		render(a, values) {
			requires(a, a.status === true, 'status', 'status_default', 'status_values', 'status_user');
			const check = a.check !== false;
			const allowed = values.length ? values : ['Active', 'Disabled', 'Archived'];
			const cols = [enumColumn('state', allowed, String(a.default ?? allowed[0]), check)];
			if (a.state_meta) cols.push(['state_changed_at', 'timestamptz', now], ['state_reason', 'text']);
			if (a.status) {
				const statuses = a.status_values ? splitValues(String(a.status_values)) : [];
				const def = a.status_default ? String(a.status_default) : statuses[0];
				cols.push(
					enumColumn('status', statuses, def, check, !def),
					['status_reason', 'text'],
					['status_changed_at', 'timestamptz'],
				);
				if (a.status_user !== false) cols.push(['status_changed_by_id', 'text']);
			}
			return cols;
		},
	},
	status: {
		options: { ...enumOptions, ...bool('nullable', 'meta', 'reason', 'changed_at', 'changed_by') },
		positional: 'PascalCase',
		render(a, values) {
			const def = a.default ? String(a.default) : a.nullable ? undefined : values[0];
			const cols = [enumColumn('status', values, def, a.check !== false, !!a.nullable)];
			if (a.reason ?? a.meta) cols.push(['status_reason', 'text']);
			if (a.changed_at ?? a.meta) cols.push(['status_changed_at', 'timestamptz']);
			if (a.changed_by ?? a.meta) cols.push(['status_changed_by_id', 'text']);
			return cols;
		},
	},
	constraints: {
		options: bool('tid', 'eid', 'vendor', 'entity'),
		render(a) {
			const scope = (a.tid ?? DEFAULT_TID) === true ? 'tid, ' : '';
			const lines: string[] = [];
			if (a.eid) lines.push(`unique (${scope}eid)`);
			if (a.vendor) lines.push(`unique (${scope}cid, rid)`);
			if (a.entity) lines.push(`unique (${scope}entity_type, entity_id)`);
			return lines;
		},
	},
	vendor: { options: {}, render: () => [common.cid, common.rid] },
	import: {
		options: bool('source', 'batch', 'imported', 'sync', 'created', 'updated', 'deleted'),
		render(a) {
			const cols: Column[] = [];
			if (a.source) cols.push(['source_type', 'text'], ['source_id', 'text']);
			if (a.batch) cols.push(['import_batch_id', 'text'], ['imported_by_id', 'text']);
			if (a.imported !== false) cols.push(['imported_at', 'timestamptz']);
			if (a.sync) cols.push(['synced_at', 'timestamptz']);
			for (const key of ['created', 'updated', 'deleted']) {
				if (a[key] !== false) cols.push([`source_${key}_at`, 'timestamptz']);
			}
			return cols;
		},
	},
	order: {
		options: { type: 'string', default: 'order-default', pinned: 'boolean' },
		render(a) {
			const type = String(a.type ?? 'bigint');
			if (
				!['smallint', 'integer', 'bigint', 'numeric', 'real', 'double precision', 'float8', 'float4'].includes(type)
			) {
				throw new Error('Invalid order type');
			}
			let expression = orderDefault;
			if (isDecimal(a.default)) {
				expression = a.default.decimal;
				if (Object.hasOwn(integerBounds, type)) {
					if (!/^-?\d+$/u.test(expression)) throw new Error(`Expected an integer order default for ${type}`);
					const [min, max] = integerBounds[type];
					const value = BigInt(expression);
					if (value < min || value > max) throw new Error(`Order default out of range for ${type}`);
				}
			} else if (typeof a.default === 'string') {
				expression = a.default;
			}
			const cols: Column[] = [['display_order', type, `not null default ${expression}`]];
			if (a.pinned) cols.push(common.pinned_at);
			return cols;
		},
	},
};

function validate(key: string, kind: Option, value: RegionValue) {
	if (kind === 'boolean' && typeof value === 'boolean') return;
	if (kind === 'uid' && (typeof value === 'boolean' || value === 'v7')) return;
	if (
		kind === 'order-default' &&
		(isDecimal(value) ||
			(typeof value === 'string' && /^nextval\('[a-z_][a-z0-9_]*(?:\.[a-z_][a-z0-9_]*)?'\)$/u.test(value)))
	)
		return;
	if (kind === 'string' && typeof value === 'string' && value.trim() && !/[\r\n\0]/.test(value)) return;
	throw new Error(`Invalid option ${key}: expected ${kind === 'uid' ? 'boolean or v7' : kind}`);
}

function format(items: Item[]) {
	const columns = items.filter((item): item is Column => Array.isArray(item));
	const width = Math.max(0, ...columns.map(([name]) => name.length));
	const typeWidth = Math.max(0, ...columns.map(([, type, rest]) => (rest ? type.length : 0)));
	return items
		.map((item) => {
			if (typeof item === 'string') return `${item},`;
			const [name, type, rest] = item;
			return `${name.padEnd(width)} ${rest ? `${type.padEnd(typeWidth)} ${rest}` : type},`;
		})
		.join('\n');
}

export function renderMixin(name: string, { args: input, flags }: RegionArgs): string {
	if (!Object.hasOwn(definitions, name)) throw new Error(`Unknown mixin "${name}"`);
	const args: RegionArgs['args'] = Object.assign(Object.create(null), input);
	const { options, positional, render } = definitions[name];
	const values: string[] = [];
	const seen = new Set<string>();
	for (const flag of flags) {
		if (seen.has(flag)) throw new Error(`Duplicate flag ${flag}`);
		seen.add(flag);
		if (!Object.hasOwn(args, flag) || args[flag] !== true) throw new Error(`Invalid flag ${flag}`);
		if (flag === 'comma' || Object.hasOwn(options, flag)) continue;
		if (positional === 'fields') {
			if (!Object.hasOwn(common, flag)) throw new Error(`Unknown common field "${flag}"`);
		} else if (positional !== 'PascalCase' || !/^[A-Z][A-Za-z0-9]*$/.test(flag)) {
			throw new Error(`Unknown flag ${flag} for ${name}`);
		}
		values.push(flag);
	}
	for (const [key, value] of Object.entries(args)) {
		if (key === 'comma') validate(key, 'boolean', value);
		else if (Object.hasOwn(options, key)) validate(key, options[key], value);
		else if (!seen.has(key)) throw new Error(`Unknown option ${key} for ${name}`);
	}
	if (args.values !== undefined && values.length) throw new Error('Cannot combine values with positional arguments');
	const items = render(args, args.values === undefined ? values : splitValues(String(args.values)));
	if (!items.length) throw new Error(`Empty output for include(${name})`);
	return format(items);
}

export function listMixins(): string[] {
	return Object.keys(definitions).sort();
}

export function listCommonFields(): string[] {
	return Object.keys(common).sort();
}

export function describeMixins(): Array<{ name: string; options: string[]; positional?: string; note?: string }> {
	return listMixins().map((name) => {
		const { options, positional, note } = definitions[name];
		return {
			name,
			options: ['comma', ...Object.keys(options)].sort(),
			...(positional && { positional }),
			...(note && { note }),
		};
	});
}
