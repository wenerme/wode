import type { WebFieldDiagnostic } from '@wener/client/api/tools/schema';
import { CliUsageError } from '@wener/common/cli';
import { preflightConfiguredServiceOperation } from '../commands/configured-service-operation';
import type { CliExecution } from '../createCli';

export function prepareWebOperation<I>(
	context: CliExecution,
	provider: string,
	tool: 'search' | 'fetch',
	input: I,
): I {
	const operation = context.getServiceOperation?.(provider, tool);
	const profile = operation?.policy?.prepareCliInput;
	let prepared = input;
	try {
		if (profile) prepared = profile(input) as I;
	} catch {
		throw new CliUsageError(`Invalid ${tool} request`);
	}
	preflightConfiguredServiceOperation(operation, prepared);
	return prepared;
}

export function reportWebDiagnostics(context: CliExecution, diagnostics?: WebFieldDiagnostic[]): void {
	for (const { field, reason } of diagnostics ?? []) {
		const text = Array.from(`${field}: ${reason}`.slice(0, 320), (char) =>
			char < ' ' || char === '\x7f' ? ' ' : char,
		).join('');
		context.stderr?.(`Warning: ${text}`);
	}
}
