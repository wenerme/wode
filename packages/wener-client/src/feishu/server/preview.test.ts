import { describe, expect, it } from 'vitest';
import { FeishuOpenApiClient } from './FeishuOpenApiClient';
import { FeishuPlannedRequest } from './errors';
import { describeFeishuPlannedRequest } from './preview';

describe('FeishuOpenApiClient', () => {
	it('previews every domain request with route templates only, never the identifiers', async () => {
		const preview = new FeishuOpenApiClient({ authKind: 'preview' });
		const secret = 'secret_id';
		const calls = [
			() => preview.im.getMessage({ messageId: secret }),
			() => preview.im.forwardMessage({ messageId: secret, chatId: secret }),
			() => preview.im.replyMessage({ messageId: secret, msgType: 'text', content: '{}' }),
			() => preview.im.editMessage({ messageId: secret, msgType: 'text', content: '{}' }),
			() => preview.im.deleteMessage({ messageId: secret }),
			() => preview.im.listMessageReaders({ messageId: secret }),
			() => preview.im.listMessageReactions({ messageId: secret }),
			() => preview.im.addMessageReaction({ messageId: secret, emojiType: 'OK' }),
			() => preview.im.deleteMessageReaction({ messageId: secret, reactionId: secret }),
			() => preview.im.getMessageResource({ messageId: secret, fileKey: secret, type: 'file' }),
			() => preview.im.unpinMessage({ messageId: secret }),
			() => preview.im.sendUrgentApp({ messageId: secret, userIds: ['ou_1'], userIdType: 'open_id' }),
			() => preview.im.chat.get({ chatId: secret }),
			() => preview.im.chat.listMembers({ chatId: secret }),
			() => preview.im.chat.update({ chatId: secret, chat: { name: 'x' } }),
			() => preview.im.chat.addMembers({ chatId: secret, ids: ['ou_1'] }),
			() => preview.im.chat.removeMembers({ chatId: secret, ids: ['ou_1'] }),
			() => preview.contact.getUser({ userId: secret }),
			() => preview.contact.getDepartment({ departmentId: secret }),
			() => preview.contact.listDepartments({ departmentId: secret }),
			() => preview.drive.downloadFile({ fileToken: secret }),
			() => preview.docx.getDocument({ documentId: secret }),
			() => preview.docx.getRawContent({ documentId: secret }),
			() => preview.docx.listBlocks({ documentId: secret }),
			() => preview.sheets.getSpreadsheet({ spreadsheetToken: secret }),
			() => preview.sheets.querySheets({ spreadsheetToken: secret }),
			() => preview.sheets.readValues({ spreadsheetToken: secret, range: secret }),
			() => preview.sheets.findCells({ spreadsheetToken: secret, sheetId: secret, find: 'x', range: 'A1' }),
		];
		for (const call of calls) {
			const planned = await call().then(
				() => undefined,
				(error: unknown) => (error instanceof FeishuPlannedRequest ? error.request : undefined),
			);
			expect(planned).toBeDefined();
			const described = describeFeishuPlannedRequest(planned!);
			expect(described.path).toMatch(/^\/open-apis\/[a-z0-9_/{}]+$/u);
			expect(JSON.stringify(described)).not.toContain(secret);
		}
	});
});
