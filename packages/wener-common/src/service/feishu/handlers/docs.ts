import type { FeishuDocsContract } from '../contract/docs';
import type { FeishuHandlers } from './types';

export const feishuDocsHandlers: FeishuHandlers<keyof typeof FeishuDocsContract> = {
	getDocxDocument: (client, input, { call }) => client.docx.getDocument(input, call),
	getDocxRawContent: (client, input, { call }) => client.docx.getRawContent(input, call),
	listDocxBlocks: (client, input, { call }) => client.docx.listBlocks(input, call),
	getDocxBlock: (client, input, { call }) => client.docx.getBlock(input, call),
	createDocxDocument: (client, input, { call }) => client.docx.createDocument(input, call),
	convertDocxMarkdown: (client, input, { call }) => client.docx.convertMarkdown(input, call),
	createDocxBlockDescendants: (client, input, { call }) => client.docx.createBlockDescendants(input, call),
	deleteDocxBlockChildren: (client, input, { call }) => client.docx.deleteBlockChildren(input, call),
	uploadDocxImage: (client, input, { call }) =>
		client.drive.uploadDocxImage('file' in input ? input : { ...input, file: { size: input.byteLength } }, call),
	replaceDocxImage: (client, input, { call }) => client.docx.replaceImage(input, call),
};
