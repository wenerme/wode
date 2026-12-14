import Ajv2020 from 'ajv/dist/2020.js';
import type { ContractRouterClient } from '@orpc/contract';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { toJsonSchema } from '../../schema';
import {
	TelegramBotApiSuccessOutputSchema, TelegramBotServiceContract, TelegramBotWriteOperations,
	TelegramBotServiceWireContract, type ITelegramBotServiceContract, type TelegramBotServiceClientContext, type TelegramBotServiceInputs, type TelegramBotServiceOutputs,
} from './TelegramBotServiceContract';
import type { ITelegramBotService } from './ITelegramBotService';

describe('Telegram Bot oRPC contract', () => {
	it('derives the service client and service method signatures from the canonical contract', () => {
		expectTypeOf<ITelegramBotServiceContract>().toEqualTypeOf<ContractRouterClient<typeof TelegramBotServiceContract, TelegramBotServiceClientContext>>();
		expectTypeOf<keyof ITelegramBotServiceContract>().toEqualTypeOf<keyof typeof TelegramBotServiceContract>();
		expectTypeOf<Parameters<ITelegramBotService['getMe']>[0]>().toEqualTypeOf<TelegramBotServiceInputs['getMe']>();
		expectTypeOf<Parameters<ITelegramBotService['request']>[0]>().toEqualTypeOf<TelegramBotServiceInputs['request']>();
		expectTypeOf<Awaited<ReturnType<ITelegramBotService['getMe']>>>().toEqualTypeOf<TelegramBotServiceOutputs['getMe']>();
	});

	it('defaults getMe input and validates the structured Telegram Bot response envelope', () => {
		expect(TelegramBotServiceContract.getMe['~orpc'].inputSchema!.parse(undefined)).toEqual({});
		expect(TelegramBotApiSuccessOutputSchema.parse({ ok: true, result: { id: 1, custom: ['preserved'] } })).toEqual({ ok: true, result: { id: 1, custom: ['preserved'] } });
		expect(TelegramBotApiSuccessOutputSchema.safeParse({ result: {} }).success).toBe(false);
		expect(TelegramBotApiSuccessOutputSchema.safeParse({ ok: true }).success).toBe(false);
	});

	it('produces AJV-compilable schemas and stable read/write metadata', () => {
		const ajv = new Ajv2020({ strict: false });
		for (const [name, procedure] of Object.entries(TelegramBotServiceContract)) {
			expect(procedure['~orpc'].meta.description).toBeTruthy();
			const wire = TelegramBotServiceWireContract[name as keyof typeof TelegramBotServiceWireContract];
			expect(() => ajv.compile(toJsonSchema(wire['~orpc'].inputSchema!))).not.toThrow();
			expect(() => ajv.compile(toJsonSchema(wire['~orpc'].outputSchema!))).not.toThrow();
			expect(procedure['~orpc'].meta.readOnlyHint).toBe(!TelegramBotWriteOperations.has(name as never));
		}
		expect([...TelegramBotWriteOperations]).toContain('getUpdates');
		expect([...TelegramBotWriteOperations]).toContain('request');
	});
});
