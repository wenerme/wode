import type { ServiceMethodContract } from '@wener/common/service';
import { formatJsonSchemaTypeScriptExpression } from 'common/utils';
import type { CliCatalogProvider } from './types';

function typeName(name: string): string {
	if (name === 'openobserve') return 'OpenObserve';
	const normalized = name.replace(/(^|[^A-Za-z0-9$])([A-Za-z0-9$])/gu, (_match, _prefix, letter: string) => letter.toUpperCase())
		.replace(/[^A-Za-z0-9_$]/gu, '');
	return /^[A-Za-z_$]/u.test(normalized) ? normalized : `Provider${normalized}`;
}

function methodName(name: string): string {
	return /^[A-Za-z_$][A-Za-z0-9_$]*$/u.test(name) ? name : JSON.stringify(name);
}

function comment(value: string): string {
	return value.replace(/\*\//gu, '* /').replace(/[\r\n\u2028\u2029]/gu, ' ');
}

export function formatServiceOptionsTypeScript({ name, optionsSchema }: CliCatalogProvider): string | undefined {
	if (!optionsSchema) return undefined;
	return `export type ${typeName(name)}ServiceOptions = ${formatJsonSchemaTypeScriptExpression(optionsSchema)};`;
}

/** Prefer an explicitly declared type; otherwise project the registered schema. */
export function serviceMethodTypes(method: ServiceMethodContract): { input?: string; output?: string } {
	return {
		input: (typeof method.inputType === 'string' ? method.inputType : undefined)
			?? (method.inputSchema ? formatJsonSchemaTypeScriptExpression(method.inputSchema) : undefined),
		output: (typeof method.outputType === 'string' ? method.outputType : undefined)
			?? (method.outputSchema ? formatJsonSchemaTypeScriptExpression(method.outputSchema) : undefined),
	};
}

/** Static provider options and service contracts only; no CLI input/output types are invented. */
export function formatServiceProviderTypeScript(provider: CliCatalogProvider): string {
	const name = typeName(provider.name);
	const sections: string[] = [];
	const options = formatServiceOptionsTypeScript(provider);
	if (options) sections.push(options);
	const methods = provider.contract?.methods ?? provider.tools;
	if (methods) {
		const declarations = Object.entries(methods).map(([method, contract]) => {
			const { input = 'void', output = 'unknown' } = serviceMethodTypes(contract);
			return `${contract.description ? `  /** ${comment(contract.description)} */\n` : ''}  ${methodName(method)}(input: ${input}): Promise<${output}>;`;
		});
		sections.push(`export interface ${name}Service {\n${declarations.join('\n')}\n}`);
	}
	// An absent static contract (e.g. HTTP discovery) contributes no fabricated service methods.
	return sections.join('\n\n');
}
