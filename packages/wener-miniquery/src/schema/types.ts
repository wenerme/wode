/** Shared display qualifiers. A missing component does not imply a default namespace. */
export interface SchemaNamespace {
	/** Enclosing catalog, such as a known PostgreSQL database or an explicit Doris catalog. */
	catalog?: string;
	/** Schema, MySQL database, or SQLite database alias. */
	schema?: string;
}

/** Reuse an existing resolution for the same declaration catalog. */
export interface DescribeSchemaOptions<Resolution> {
	resolution?: Readonly<Resolution>;
}

export interface SchemaColumnDescription {
	name: string;
	/** Declared SQL type, if known; not an inferred or normalized type. */
	dataType?: string;
	/** A semantic comment. Null is an explicit removal. */
	comment?: string | null;
}

interface ObjectDetails extends SchemaNamespace {
	/** A semantic comment. Null is an explicit removal. */
	comment?: string | null;
	/** Omitted for a single declaration. Repeated declarations are not replayed or merged. */
	definitionCount?: number;
}

type NamedObject = ObjectDetails & { name: string };
type KeyOptions = { include?: string[]; nulls?: 'DISTINCT' | 'NOT DISTINCT' };

/** An index or key term, before any server-side expression or column binding. */
export type SchemaIndexTerm = ({ column: string; prefixLength?: string } | { expression: string }) & {
	direction?: 'ASC' | 'DESC';
	collation?: string;
};

export type SchemaIndexDescription = ObjectDetails &
	KeyOptions & {
		type: 'index';
		/** Omitted when the source leaves the name to the server. */
		name?: string;
		/** Target name on a detached index, when known. Ownership is not implied. */
		relation?: string;
		/** Omitted if the terms cannot be displayed unambiguously. */
		terms?: SchemaIndexTerm[];
		unique?: true;
		partial?: true;
	};

export type SchemaKeyDescription = ObjectDetails &
	KeyOptions & {
		type: 'primary-key' | 'unique';
		name?: string;
		/** Column names named by the key. Each component is not necessarily unique on its own. */
		columns: string[];
		/** When present, use these ordered terms, including prefixes or expressions, instead of just `columns`. */
		terms?: SchemaIndexTerm[];
	};

type TriggerDescription = NamedObject & {
	type: 'trigger';
	/** The unqualified target name, even if its namespace or declaration is unknown. */
	relation?: string;
};

/** A declaration nested under its owner. Cross-object references are not children. */
export type SchemaChildDescription = SchemaIndexDescription | SchemaKeyDescription | TriggerDescription;

export type SchemaRelationDescription<T extends 'table' | 'view'> = NamedObject & {
	type: T;
	/** Names explicitly given by an unambiguous CREATE declaration. */
	columns: SchemaColumnDescription[];
	/** Whether CREATE declares the full column list, without inferring or applying migrations. */
	columnsComplete: boolean;
	children?: SchemaChildDescription[];
};

/** A compact display object; additional details and unresolved declarations remain in the source catalog. */
export type SchemaObjectDescription =
	| (NamedObject & { type: 'schema' | 'extension' | 'sequence' | 'function' })
	| (NamedObject & { type: 'enum'; values?: string[] })
	| SchemaRelationDescription<'table'>
	| SchemaRelationDescription<'view'>
	| SchemaIndexDescription
	| TriggerDescription;

/** Common diagnostic fields. Dialect-specific descriptions retain their native diagnostic details. */
export interface SchemaDiagnostic {
	kind: string;
	code: string;
	message: string;
	/** Index in the dialect catalog's ordered statements. */
	statementIndex: number;
	referenceIndex: number;
	column?: string;
}

/** A JSON-friendly view of declarations, not a live database snapshot. */
export interface SchemaDescription<Diagnostic extends SchemaDiagnostic = SchemaDiagnostic> {
	objects: SchemaObjectDescription[];
	/** Diagnostics from the resolution used to prepare this view. */
	diagnostics: Diagnostic[];
}
