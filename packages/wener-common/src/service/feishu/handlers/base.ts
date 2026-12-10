import type { FeishuBaseContract } from '../contract/base';
import { feishuBaseWriteHandlers } from './base-write.gen';
import type { FeishuHandlers } from './types';

export const feishuBaseHandlers: FeishuHandlers<keyof typeof FeishuBaseContract> = {
	getBaseApp: (client, input, { call }) => client.bitable.getApp(input, call),
	listBaseTables: (client, input, { call }) => client.bitable.listTables(input, call),
	listBaseFields: (client, input, { call }) => client.bitable.listFields(input, call),
	searchBaseRecords: (client, input, { call }) => client.bitable.searchRecords(input, call),
	...feishuBaseWriteHandlers,
};
