import { type CliOptions, CliUsageError } from '@wener/common/cli';
import { serviceCliConfirmWrite } from '@wener/common/service/cli';
import type { ServiceOperationPolicy, ServiceTool, ServiceWriteRisk } from '@wener/common/service/runtime';
import type { CliServiceConfig } from 'common/context';

export interface ConfiguredServiceOperation {
	tool: ServiceTool;
	policy?: ServiceOperationPolicy;
}

export function configuredServiceWriteRisk(operation: ConfiguredServiceOperation | undefined, config: Readonly<CliServiceConfig>): ServiceWriteRisk | undefined {
	const risk = operation?.tool.annotations?.writeRisk;
	if (risk === 'high-risk-write') return risk;
	if (risk === 'write') return operation?.policy?.requiresHighRiskConfirmation?.(config) ? 'high-risk-write' : 'write';
	return undefined;
}

export function confirmConfiguredServiceWrite(operation: ConfiguredServiceOperation | undefined, config: Readonly<CliServiceConfig>, options: CliOptions, label: string): ServiceWriteRisk | undefined {
	const risk = configuredServiceWriteRisk(operation, config);
	if (risk) serviceCliConfirmWrite(risk, options, config.readOnly !== false, label);
	return risk;
}

export function preflightConfiguredServiceOperation(operation: ConfiguredServiceOperation | undefined, input: unknown): void {
	try { operation?.policy?.preflight?.(input); } catch (error) {
		throw new CliUsageError(error instanceof Error ? error.message : 'Invalid service input');
	}
}
