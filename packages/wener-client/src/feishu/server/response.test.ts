import { describe, expect, it } from 'vitest';
import { fixture, ok } from './client.fixture';

describe('FeishuOpenApiClient', () => {
	it('rejects successful responses that lack the documented field', async () => {
		const { client } = fixture({
			'GET docx/v1/documents/doc_1/raw_content': () => ok({}),
			'GET contact/v3/departments/0': () => ok({ department: 'flat' }),
			'GET sheets/v2/spreadsheets/sht_1/values/A1': () => ok({ revision: 1 }),
			'GET im/v1/messages/mget': () => ok({ items: [1] }),
		});
		await expect(client.docx.getRawContent({ documentId: 'doc_1' })).rejects.toThrow('response is invalid');
		await expect(client.contact.getDepartment({ departmentId: '0' })).rejects.toThrow('response is invalid');
		await expect(client.sheets.readValues({ spreadsheetToken: 'sht_1', range: 'A1' })).rejects.toThrow(
			'response is invalid',
		);
		await expect(client.im.mgetMessages({ messageIds: ['om_1'] })).rejects.toThrow('response is invalid');
	});
});
