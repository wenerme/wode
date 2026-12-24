import { defineServiceCliBinding } from '../../cli/ServiceCliBinding';
import { type ServiceCliDefinition, type ServiceCliOperation, serviceCliString } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { serviceCliConfirmOptions, serviceCliConfirmWrite } from '../../cli/writeRisk';
import { createRemoteServiceToolClient } from '../../runtime/createServiceToolClient';
import { type INatsServiceContract, NatsMessageInputSchema, NatsServiceContract } from '../NatsServiceContract';
import { NatsServiceProvider } from '../NatsServiceProvider';

function send(name: 'publish' | 'request', description: string): ServiceCliOperation<INatsServiceContract> {
	const risk = NatsServiceContract[name]['~orpc'].meta.writeRisk!;
	return {
		name, tool: name, description, mutating: true, argument: 'subject',
		options: [
			{ name: 'data', description: 'Literal UTF-8 message (up to 65536 bytes)' },
			...serviceCliConfirmOptions(risk),
		],
		prepare({ args, options, readOnly }) {
			serviceCliConfirmWrite(risk, options, readOnly, `NATS ${name}`);
			const data = serviceCliString(options, 'data');
			if (data === undefined) throw new ServiceCliInputError('--data is required');
			const parsed = NatsMessageInputSchema.safeParse({ subject: args[0], data });
			if (!parsed.success) throw new ServiceCliInputError('Invalid NATS subject or UTF-8 message (maximum 65536 bytes)');
			return (service, callOptions) => service[name](parsed.data, callOptions);
		},
	};
}

export const NatsCliDefinition: ServiceCliDefinition<INatsServiceContract> = {
	name: 'nats',
	description: 'Check and send Core NATS messages',
	examples: [{ command: 'woctl nats ping' }],
	commands: [
		{ name: 'ping', tool: 'ping', description: 'Measure a protocol round trip', examples: [{ command: 'woctl nats ping' }], prepare: () => (service, options) => service.ping({}, options) },
		send('publish', 'Publish and flush one message; requires --yes and a writable service'),
		send('request', 'Send one request and wait for a reply; requires --yes and a writable service'),
	],
};

export const NatsServiceCliBinding = defineServiceCliBinding({
	provider: NatsServiceProvider,
	definition: NatsCliDefinition,
	createClient: createRemoteServiceToolClient<INatsServiceContract>,
});
