// Generated from larksuite/cli internal/registry/catalog @ b2b43630c560b00b5634e5614826801a94e1ae40 (MIT License, Copyright (c) 2026 Lark Technologies Pte. Ltd.). Do not edit.
// Regenerate: FEISHU_OPENAPI_CATALOG=<internal/registry/catalog> FEISHU_OPENAPI_COMMIT=<sha> node --import tsx packages/wener-client/scripts/generate-feishu-openapi.ts
import { z } from 'zod';
import type { FeishuApiSchemas } from '../types';

export const FeishuApiMinutes = {
	'minutes.minutes.get': {
		pathParams: z.strictObject({
			minute_token: z.union([z.string(), z.number().transform(String)]).describe('The unique identifier for Minutes'),
		}),
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		response: z.looseObject({
			minute: z.looseObject({
				cover: z.string().describe('Minute cover Link').optional(),
				create_time: z.string().describe('Minute creation timestamp (ms level)').optional(),
				duration: z.string().describe('Minute video duration (ms level)').optional(),
				note_id: z.string().describe('纪要ID').optional(),
				owner_id: z.string().describe('Owner ID').optional(),
				title: z.string().describe('Minute title').optional(),
				token: z.string().describe('Minute token').optional(),
				url: z.string().describe('Minute link').optional(),
			}).describe('Minute basic information').optional(),
		}),
	},
} satisfies Record<string, FeishuApiSchemas>;
