import type { ServiceCapability } from '../registry';
import type { ServiceCallOptions, ServiceInputValidator, ServiceOperation, ServiceOperationPolicy, ServiceTool } from './types';

/** Capture the typed invocation once; dispatch never indexes a service dynamically. */
export function defineServiceOperation<S, I, O>(definition: {
	capability: ServiceCapability<S>;
	tool: ServiceTool;
	input: ServiceInputValidator<I>;
	policy?: ServiceOperationPolicy;
	invoke(service: S, input: I, options: ServiceCallOptions): O | Promise<O>;
}): ServiceOperation<S, O> {
	const { capability, input: validator, invoke } = definition;
	const policy = definition.policy && Object.freeze({ ...definition.policy });
	return {
		capability,
		tool: definition.tool,
		input: validator,
		...(policy ? { policy } : {}),
		async execute(registry, name, input, options = {}) {
			options.signal?.throwIfAborted();
			const parsed = validator.safeParse(input);
			if (!parsed.success) throw new TypeError('Invalid service input');
			policy?.preflight?.(parsed.data);
			options.signal?.throwIfAborted();
			const service = await registry.load(capability, name);
			options.signal?.throwIfAborted();
			return invoke(service, parsed.data, options);
		},
	};
}
