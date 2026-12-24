import { oc, type ContractRouterClient, type InferContractRouterInputs, type InferContractRouterOutputs } from '@orpc/contract';
import { z } from 'zod';
import type { ServiceToolMeta } from '../runtime/contract';

export const NatsMaxMessageBytes = 64 * 1024;
const encoder = new TextEncoder();
const subject = z.string().min(1).max(255).regex(/^[^.\s*>\p{Cc}\p{Cs}]+(?:\.[^.\s*>\p{Cc}\p{Cs}]+)*$/u)
	.refine((value) => encoder.encode(value).length <= 255, 'Subject exceeds 255 UTF-8 bytes');
const data = z.string().max(NatsMaxMessageBytes).refine(
	(value) => value.length <= NatsMaxMessageBytes && !/\p{Cs}/u.test(value) && encoder.encode(value).length <= NatsMaxMessageBytes,
	'Expected valid UTF-8 text up to 65536 bytes',
);
export const NatsPingInputSchema = z.strictObject({}).default({});
export const NatsPingOutputSchema = z.looseObject({ ok: z.literal(true), rttMs: z.number().nonnegative() });
export const NatsMessageInputSchema = z.strictObject({ subject, data });
const receipt = { subject, bytes: z.int().min(0).max(NatsMaxMessageBytes) };
export const NatsPublishOutputSchema = z.looseObject(receipt);
export const NatsRequestOutputSchema = z.looseObject({ ...receipt, reply: data });

const nats = oc.$meta<ServiceToolMeta>({});
export const NatsServiceContract = {
	ping: nats.input(NatsPingInputSchema).output(NatsPingOutputSchema).meta({
		description: 'Measure a Core NATS protocol round trip.', readOnlyHint: true, destructiveHint: false,
	}),
	publish: nats.input(NatsMessageInputSchema).output(NatsPublishOutputSchema).meta({
		description: 'Publish one UTF-8 message and flush. No subscriber acknowledgement.', readOnlyHint: false, destructiveHint: true, writeRisk: 'write',
	}),
	request: nats.input(NatsMessageInputSchema).output(NatsRequestOutputSchema).meta({
		description: 'Send one Core NATS request and wait for one UTF-8 reply.', readOnlyHint: false, destructiveHint: true, writeRisk: 'write',
	}),
};

export type NatsServiceInputs = InferContractRouterInputs<typeof NatsServiceContract>;
export type NatsServiceOutputs = InferContractRouterOutputs<typeof NatsServiceContract>;
export type NatsServiceClientContext = { timeoutMs?: number };
export type INatsServiceContract = ContractRouterClient<typeof NatsServiceContract, NatsServiceClientContext>;
export type NatsServiceCallOptions = NonNullable<Parameters<INatsServiceContract['publish']>[1]>;
