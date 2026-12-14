import { describe, expect, it } from 'vitest';
import { createFeishuServiceToolClient } from './client';
import { casesOf, command, context, expectDocumentedRequest, expectInvalidArguments, harness } from './http.fixture';

describe('Feishu sheets commands over HTTP', () => {
	it.each(casesOf('sheets'))('%s %s sends the documented request with the selected bearer', expectDocumentedRequest);

	it('keeps sheets find a read on a read-only service', async () => {
		expect(command('sheets', 'find').mutating).toBeFalsy();
		const { runtime, seen } = harness(true);
		const client = await createFeishuServiceToolClient(runtime, 'im', { readOnly: true });
		await (
			await command('sheets', 'find').prepare(context(['sht_1', 'sh_1', 'x'], { range: 'A1:B2' }, { readOnly: true }))
		)(client, {});
		expect(seen).toHaveLength(1);
		await runtime.close();
	});

	it('validates sheets arguments before any request', async () => {
		await expectInvalidArguments('sheets', 'find', ['sht_1', 'sh_1', '  '], { range: 'A1' }, 'Text is required');
		await expectInvalidArguments('sheets', 'find', ['sht_1', 'sh_1', 'x'], {}, '--range is required');
	});
});
