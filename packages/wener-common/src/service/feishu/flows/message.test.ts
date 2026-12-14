import { describe, expect, it } from 'vitest';
import { fixtureService, lost, rejected } from './flows.fixture';
import { FeishuFlowError, feishuByteSource, feishuSendMessage, feishuUploadDriveFile } from './index';

const MIB = 1024 * 1024;

describe('Feishu message and Drive upload flows without the CLI', () => {
	it('uploads an image and sends it by key as one caller', async () => {
		const { service, calls } = fixtureService({
			uploadImage: () => ({ imageKey: 'img_v3_abc' }),
			sendMessage: (input) => ({ code: 0, data: { message_id: 'om_1', content: input.content } }),
		});
		const result = await feishuSendMessage(service, {
			target: { chatId: 'oc_1' },
			content: { image: { bytes: new Uint8Array([1, 2]), name: 'chart.png' } },
		});
		expect(result).toMatchObject({ uploaded: { imageKey: 'img_v3_abc' }, message: { code: 0 } });
		expect(calls.map((call) => [call.tool, call.principal])).toEqual([
			['whoami', undefined],
			['uploadImage', 'cli_app:ou_owner'],
			['sendMessage', 'cli_app:ou_owner'],
		]);
		expect(calls[2]!.input).toMatchObject({
			receiveIdType: 'chat_id',
			msgType: 'image',
			content: '{"image_key":"img_v3_abc"}',
		});
	});

	it('reports the uploaded key when the send after it fails', async () => {
		for (const [error, status] of [
			[rejected(), 'partial'],
			[lost(), 'unknown'],
		] as const) {
			const { service } = fixtureService({
				uploadFile: () => ({ fileKey: 'file_v3_abc' }),
				sendMessage: () => {
					throw error;
				},
			});
			const failure = (await feishuSendMessage(service, {
				target: { email: 'a@example.com' },
				content: { file: { bytes: new Uint8Array([1]), name: 'report.pdf' } },
			}).catch((e: unknown) => e)) as FeishuFlowError;
			expect(failure).toBeInstanceOf(FeishuFlowError);
			expect(failure.report).toMatchObject({
				status,
				detail: { uploaded: { fileKey: 'file_v3_abc' } },
				steps: [{ tool: 'uploadFile', outcome: 'done' }, { tool: 'sendMessage' }],
			});
		}
	});

	it('previews the upload and the send, reading nothing remote', async () => {
		const { service, calls } = fixtureService({});
		const preview = await feishuSendMessage(
			service,
			{ target: { replyTo: 'om_1', inThread: true }, content: { image: { bytes: new Uint8Array(3) } } },
			{ dryRun: true },
		);
		expect(preview).toEqual({
			dryRun: true,
			requests: [{ tool: 'uploadImage' }, { tool: 'replyMessage', uses: ['image_key from step 1'] }],
		});
		expect(calls.map((call) => call.tool)).toEqual(['uploadImage', 'replyMessage']);
	});

	it('reports the transaction and the parts sent when a multipart upload stops partway', async () => {
		let parts = 0;
		const { service, calls } = fixtureService({
			prepareDriveUpload: () => ({ upload_id: 'upAbc123456', block_size: 4 * MIB, block_num: 3 }),
			uploadDriveFilePart: () => {
				if (++parts === 2) throw rejected();
				return {};
			},
		});
		const events: string[] = [];
		const failure = (await feishuUploadDriveFile(
			service,
			{
				folderToken: 'fldcnAbc',
				fileName: 'big.bin',
				source: feishuByteSource(new Uint8Array(9 * MIB)),
				multipart: true,
			},
			{ ports: { progress: (event) => events.push(event.message) } },
		).catch((e: unknown) => e)) as FeishuFlowError;
		expect(failure).toBeInstanceOf(FeishuFlowError);
		expect(failure.message).toContain('Feishu drive upload failed at part 2 of 3');
		expect(failure.report.status).toBe('partial');
		expect(failure.report.detail).toEqual({ upload_id: 'upAbc123456', sent: [0] });
		expect(failure.report.steps.map((step) => [step.tool, step.outcome])).toEqual([
			['prepareDriveUpload', 'done'],
			['uploadDriveFilePart', 'done'],
			['uploadDriveFilePart', 'rejected'],
			['finishDriveUpload', 'not-sent'],
		]);
		expect(new Set(calls.filter((call) => call.tool !== 'whoami').map((call) => call.principal))).toEqual(
			new Set(['cli_app:ou_owner']),
		);
		expect(events[0]).toBe('Feishu drive upload: 9437184 bytes in 3 parts');
	});

	it('uploads a small source in one request, and previews a large one without reading it', async () => {
		const { service, calls } = fixtureService({ uploadDriveFile: () => ({ file_token: 'boxcnAbc' }) });
		expect(
			await feishuUploadDriveFile(
				service,
				{ folderToken: 'fldcnAbc', fileName: 'a.txt', source: feishuByteSource(new Uint8Array([1])) },
				{ principal: 'cli_app:ou_owner' },
			),
		).toEqual({ file_token: 'boxcnAbc' });
		expect(calls.map((call) => [call.tool, call.principal])).toEqual([['uploadDriveFile', 'cli_app:ou_owner']]);
		const unread = { size: 30 * MIB, read: () => Promise.reject(new Error('must not read')) };
		const preview = await feishuUploadDriveFile(
			service,
			{ folderToken: 'fldcnAbc', fileName: 'big.bin', source: unread },
			{ dryRun: true },
		);
		expect(preview).toMatchObject({ dryRun: true, multipart: { size: 30 * MIB, blocks: 8 } });
	});
});
