import { vi } from 'vitest';
import type { ServiceCliInputContext } from '../../../cli/ServiceCliDefinition';
import { FeishuCliDefinition } from '../commands';

/** The host invokes prepare inside an async closure; a synchronous throw is a rejection. */
export const command = (group: string | undefined, name: string) => {
	const operation = FeishuCliDefinition.commands.find((entry) => entry.group === group && entry.name === name)!;
	return { ...operation, prepare: async (ctx: ServiceCliInputContext) => operation.prepare(ctx) };
};

export function context(
	args: string[] = [],
	options: ServiceCliInputContext['options'] = {},
	ports: Partial<ServiceCliInputContext> = {},
) {
	return {
		args,
		options,
		readText: vi.fn(async (value: string) => value),
		...ports,
	} satisfies ServiceCliInputContext;
}
