import { describe, expect, it } from 'vitest';
import { formatJsonSchema, formatJsonSchemaTypeScript, formatJsonSchemaTypeScriptExpression, formatToolSignature } from './formatJsonSchema';

it('emits standalone TypeScript with local refs, quoted properties, comments and union arrays', () => {
	const output = formatJsonSchemaTypeScript({
		type: 'object', additionalProperties: false,
		$defs: { Identifier: { type: 'string', format: 'uri' } },
		properties: {
			'endpoint-url': { $ref: '#/$defs/Identifier', description: 'Service endpoint. */ safe' },
			values: { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'number' }] } },
		},
	}, { name: 'Options' });
	expect(output).toContain('"endpoint-url"?: string;');
	expect(output).toContain('/** Service endpoint. * / safe */');
	expect(output).toContain('values?: Array<(string | number)>;');
	expect(output).not.toContain('string<uri>');
	expect(output).not.toContain('Identifier;');
});

it('preserves nullable values separately from optional fields without widening a constrained enum', () => {
	const output = formatJsonSchemaTypeScriptExpression({
		type: 'object', required: ['value'], additionalProperties: false,
		properties: {
			value: { type: 'string', nullable: true },
			items: { type: 'array', nullable: true, items: { type: 'number', nullable: true } },
			state: { type: 'string', enum: ['closed'], nullable: true },
		},
	});
	expect(output).toContain('value: (string | null);');
	expect(output).toContain('items?: (Array<(number | null)> | null);');
	expect(output).toContain('state?: "closed";');
});

it('uses concise records for map and empty closed object schemas', () => {
	expect(formatJsonSchemaTypeScriptExpression({ type: 'object' })).toBe('Record<string, unknown>');
	expect(formatJsonSchemaTypeScriptExpression({ type: 'object', additionalProperties: false })).toBe('Record<string, never>');
	expect(formatJsonSchemaTypeScriptExpression({ type: 'object', additionalProperties: { type: 'integer' } })).toBe('Record<string, number>');
});

describe('formatJsonSchema', () => {
	it('formats empty schema', () => {
		expect(formatJsonSchema({})).toBe('{}');
		expect(formatJsonSchema(null)).toBe('{}');
		expect(formatJsonSchema(undefined)).toBe('{}');
	});

	it('formats simple string property', () => {
		const schema = {
			type: 'object',
			properties: {
				name: { type: 'string' },
			},
			required: ['name'],
		};
		expect(formatJsonSchema(schema)).toBe('{name:string}');
	});

	it('formats optional properties', () => {
		const schema = {
			type: 'object',
			properties: {
				name: { type: 'string' },
				age: { type: 'number' },
			},
			required: ['name'],
		};
		expect(formatJsonSchema(schema)).toBe('{name:string, age?:number}');
	});

	it('formats array types', () => {
		const schema = {
			type: 'object',
			properties: {
				tags: { type: 'array', items: { type: 'string' } },
			},
		};
		expect(formatJsonSchema(schema)).toBe('{tags?:string[]}');
	});

	it('formats nested objects', () => {
		const schema = {
			type: 'object',
			properties: {
				user: {
					type: 'object',
					properties: {
						id: { type: 'string' },
					},
					required: ['id'],
				},
			},
		};
		expect(formatJsonSchema(schema)).toBe('{user?:{id:string}}');
	});

	it('formats enum types', () => {
		const schema = {
			type: 'object',
			properties: {
				status: { enum: ['active', 'inactive'] },
			},
		};
		expect(formatJsonSchema(schema)).toBe('{status?:"active"|"inactive"}');
	});

	it('formats string with format', () => {
		const schema = {
			type: 'object',
			properties: {
				email: { type: 'string', format: 'email' },
			},
		};
		expect(formatJsonSchema(schema)).toBe('{email?:string<email>}');
	});

	it('formats multiple types', () => {
		const schema = {
			type: 'object',
			properties: {
				value: { type: ['string', 'number'] },
			},
		};
		expect(formatJsonSchema(schema)).toBe('{value?:string|number}');
	});

	it('formats oneOf', () => {
		const schema = {
			type: 'object',
			properties: {
				data: {
					oneOf: [{ type: 'string' }, { type: 'number' }],
				},
			},
		};
		expect(formatJsonSchema(schema)).toBe('{data?:string|number}');
	});
});

describe('formatToolSignature', () => {
	it('formats tool with no params', () => {
		expect(formatToolSignature('get_status', {})).toBe('get_status');
	});

	it('formats tool with params', () => {
		const schema = {
			type: 'object',
			properties: {
				id: { type: 'string' },
			},
			required: ['id'],
		};
		expect(formatToolSignature('get_user', schema)).toBe('get_user {id:string}');
	});

	it('formats complex tool signature', () => {
		const schema = {
			type: 'object',
			properties: {
				query: { type: 'string' },
				limit: { type: 'number' },
				tags: { type: 'array', items: { type: 'string' } },
			},
			required: ['query'],
		};
		expect(formatToolSignature('search', schema)).toBe('search {query:string, limit?:number, tags?:string[]}');
	});
});
