import { defineContractOperation } from '../runtime/contract';
import { NatsServiceCapability } from './INatsService';
import { NatsServiceContract } from './NatsServiceContract';

export const NatsOperations = {
	ping: defineContractOperation({
		capability: NatsServiceCapability,
		contract: NatsServiceContract.ping,
		invoke: (service, input, options) => service.ping(input, options),
	}),
	publish: defineContractOperation({
		capability: NatsServiceCapability,
		contract: NatsServiceContract.publish,
		invoke: (service, input, options) => service.publish(input, options),
	}),
	request: defineContractOperation({
		capability: NatsServiceCapability,
		contract: NatsServiceContract.request,
		invoke: (service, input, options) => service.request(input, options),
	}),
};
