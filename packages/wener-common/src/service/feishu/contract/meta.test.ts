import { z } from 'zod';
import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { IFeishuService } from '../IFeishuService';
import { FeishuServiceContract, FeishuServiceWireContract, FeishuWriteOperations } from '../FeishuServiceContract';
import { FeishuOperations } from '../operations';
import * as schema from '../schema';
import {
	decodeFeishuResource,
	decodeFeishuUploadFile,
	decodeFeishuUploadImage,
	encodeFeishuBase64,
	encodeFeishuResource,
	encodeFeishuUploadFile,
	encodeFeishuUploadDriveFile,
	encodeFeishuUploadImage,
} from '../transport';

const reads = [
	'whoami',
	'listChat',
	'searchChat',
	'getChat',
	'listChatMember',
	'getUser',
	'batchGetUserId',
	'listMessage',
	'getMessage',
	'listMessageReader',
	'listMessageReaction',
	'downloadMessageResource',
	'callReadApi',
	'listDriveMembers',
	'downloadDriveMedia',
	'listChatAnnouncementBlocks',
	'getBaseApp',
	'listBaseTables',
	'listBaseFields',
	'searchBaseRecords',
	'listWikiSpaces',
	'listWikiNodes',
	'getWikiNode',
	'getWikiSpace',
	'listWikiMembers',
	'searchDocs',
	'listCalendars',
	'getCalendar',
	'listCalendarEventInstances',
	'getCalendarEvent',
	'getPrimaryCalendar',
	'listCalendarEventAttendees',
	'searchCalendarEvents',
	'getCalendarFreebusy',
	'batchGetCalendarFreebusy',
	'findCalendarRooms',
	'suggestCalendarTimes',
	'getDriveImportTask',
	'createDriveExportTask',
	'getDriveExportTask',
	'downloadDriveExport',
	'getWikiTask',
	'listDriveFileVersions',
	'listDriveComments',
	'batchGetDriveComments',
	'listDriveCommentReplies',
	'getTask',
	'listTasks',
	'listRelatedTasks',
	'searchTasks',
	'listTaskComments',
	'listTasklists',
	'getTasklist',
	'listTasklistTasks',
	'searchTasklists',
	'batchGetMessageReactions',
	'getMessageReadStatus',
	'listChatBots',
	'getP2pChats',
	'getChatUserSettings',
	'getChatModeration',
	'getMailProfile',
	'listAccessibleMailboxes',
	'listMailFolders',
	'listMailLabels',
	'listMailMessages',
	'getMailMessage',
	'getMailAttachmentUrls',
	'listMailThreads',
	'getMailThread',
	'listMailRules',
	'listMailSignatures',
	'listMailDrafts',
	'getMailDraft',
	'getMailSendStatus',
	'getChatNickname',
	'listChatJoinRequests',
	'listOkrCategories',
	'listOkrCycles',
	'listOkrObjectives',
	'getOkrObjective',
	'listOkrKeyResults',
	'getOkrKeyResult',
	'listOkrObjectiveAlignments',
	'getOkrAlignment',
	'listOkrObjectiveIndicators',
	'listOkrKeyResultIndicators',
	'listOkrObjectiveProgresses',
	'listOkrKeyResultProgresses',
	'getOkrProgress',
	'listOkrComments',
	'getOkrComment',
	'getApprovalDefinition',
	'getApprovalInstance',
	'listInitiatedApprovalInstances',
	'queryApprovalTasks',
	'getSlidesPresentation',
	'getSlide',
	'listSlidesHistories',
	'getSlidesRevertStatus',
	'listSlideImages',
	'listWhiteboardNodes',
	'exportWhiteboardSvg',
	'listMindnoteNodes',
	'getMinute',
	'getMinuteArtifacts',
	'getMinuteStatistics',
	'getMinuteMedia',
	'searchMinutes',
	'getVcMeeting',
	'searchVcMeetings',
	'getVcMeetingRecording',
	'listVcActiveMeetings',
	'listVcMeetingEvents',
	'getVcReserve',
	'getNote',
	'getNoteTranscript',
];
const writes = [
	'sendMessage',
	'sendWebhook',
	'forwardMessage',
	'replyMessage',
	'addMessageReaction',
	'deleteMessageReaction',
	'editMessage',
	'uploadImage',
	'uploadFile',
	'uploadDriveFile',
	'createChatAnnouncementBlocks',
	'prepareDriveUpload',
	'uploadDriveFilePart',
	'finishDriveUpload',
	'createDriveFolder',
	'copyDriveFile',
	'moveDriveFile',
	'createDocxDocument',
	'createDocxBlockDescendants',
	'uploadDocxImage',
	'replaceDocxImage',
	'writeSpreadsheetValues',
	'appendSpreadsheetValues',
	'addSheet',
	'pinMessage',
	'sendUrgentApp',
	'createChat',
	'addChatMembers',
	'addChatManagers',
	'uploadDriveMedia',
	'prepareDriveMediaUpload',
	'uploadDriveMediaPart',
	'finishDriveMediaUpload',
	'createDriveImportTask',
	'renameDriveFile',
	'createDriveComment',
	'setDriveCommentSolved',
	'createDriveCommentReply',
	'updateDriveCommentReply',
	'createTask',
	'updateTask',
	'addTaskMembers',
	'addTaskReminder',
	'removeTaskReminders',
	'setTaskAncestor',
	'createTaskComment',
	'addTaskToTasklist',
	'removeTaskFromTasklist',
	'createTasklist',
	'addTasklistMembers',
	'updateMessageCard',
	'createChatLink',
	'updateChatUserSettings',
	'setChatNickname',
	'clearChatNickname',
	'handleChatJoinRequests',
	'createCalendarEvent',
	'updateCalendarEvent',
	'replyCalendarEvent',
	'addCalendarEventAttendees',
	'createWikiNode',
	'moveWikiNode',
	'renameWikiNode',
	'moveDocsToWiki',
	'moveWikiNodeToDrive',
	'createOkrObjective',
	'updateOkrObjective',
	'reorderOkrObjectives',
	'updateOkrObjectiveWeights',
	'createOkrKeyResult',
	'updateOkrKeyResult',
	'reorderOkrKeyResults',
	'updateOkrKeyResultWeights',
	'createOkrAlignment',
	'updateOkrIndicator',
	'createOkrProgress',
	'updateOkrProgress',
	'createOkrComment',
	'updateOkrComment',
	'solveOkrComment',
	'reopenOkrComment',
	'searchApprovalDefinitions',
	'queryAttendanceUserTasks',
	'createSlidesPresentation',
	'createSlide',
	'renderSlideImage',
	'createMindnoteNodes',
	'uploadMinute',
	'updateMinute',
	'applyMinutePermission',
	'replaceMinuteSpeaker',
	'replaceMinuteWords',
	'joinVcMeeting',
	'inviteVcMeeting',
	'leaveVcMeeting',
	'sendVcMeetingMessage',
	'controlVcMeetingCountdown',
	'createVcReserve',
	'updateVcReserve',
	'createBaseApp',
	'copyBaseApp',
	'createBaseTable',
	'renameBaseTable',
	'createBaseField',
	'createBaseView',
	'createBaseRecord',
	'updateBaseRecord',
	'batchCreateBaseRecords',
	'batchUpdateBaseRecords',
	'createSpreadsheet',
	'copySheet',
	'updateSheet',
	'insertSheetDimension',
	'updateSheetDimension',
	'moveSheetDimension',
	'mergeSheetCells',
	'unmergeSheetCells',
	'createMailFolder',
	'updateMailFolder',
	'createMailLabel',
	'updateMailLabel',
	'batchGetMailMessages',
	'searchMail',
	'modifyMailMessages',
	'modifyMailThreads',
	'createMailDraft',
	'updateMailDraft',
	'cancelScheduledMail',
];
const highRisk = [
	'deleteMessage',
	'request',
	'callWriteApi',
	'unpinMessage',
	'updateChat',
	'removeChatMembers',
	'deleteDriveFile',
	'deleteDocxBlockChildren',
	'deleteChat',
	'removeChatManagers',
	'addDriveMember',
	'removeDriveMember',
	'deleteChatAnnouncementBlocks',
	'deleteTask',
	'removeTaskMembers',
	'deleteTasklist',
	'removeTasklistMembers',
	'updateChatModeration',
	'deleteCalendarEvent',
	'removeCalendarEventAttendees',
	'replaceDriveFile',
	'prepareDriveReplace',
	'revertDriveFileVersion',
	'deleteDriveFileVersion',
	'deleteDriveCommentReply',
	'createWikiSpace',
	'deleteWikiSpace',
	'addWikiMember',
	'removeWikiMember',
	'copyWikiNode',
	'deleteWikiNode',
	'deleteOkrObjective',
	'deleteOkrKeyResult',
	'deleteOkrAlignment',
	'deleteOkrProgress',
	'deleteOkrComment',
	'createApprovalInstance',
	'cancelApprovalInstance',
	'ccApprovalInstance',
	'approveApprovalTask',
	'rejectApprovalTask',
	'transferApprovalTask',
	'remindApprovalTasks',
	'addSignApprovalTask',
	'rollbackApprovalTask',
	'replaceSlide',
	'deleteSlide',
	'revertSlidesHistory',
	'createWhiteboardNodes',
	'createWhiteboardDiagram',
	'updateMinuteSummary',
	'updateMinuteTodos',
	'endVcMeeting',
	'deleteVcReserve',
	'updateBaseApp',
	'deleteBaseTable',
	'updateBaseField',
	'deleteBaseField',
	'deleteBaseView',
	'deleteBaseRecord',
	'batchDeleteBaseRecords',
	'deleteSheet',
	'deleteSheetDimension',
	'replaceSheetCells',
	'clearSheetRange',
	'deleteMailFolder',
	'deleteMailLabel',
	'trashMailMessages',
	'trashMailThreads',
	'createMailRule',
	'updateMailRule',
	'deleteMailRule',
	'deleteMailDraft',
	'sendMailDraft',
];

describe('Feishu IM/contact contract expansion', () => {
	it('derives native binary types for the in-process service', () => {
		expectTypeOf<
			Extract<Parameters<IFeishuService['uploadImage']>[0], { image: unknown }>['image']
		>().toEqualTypeOf<Uint8Array>();
		expectTypeOf<Awaited<ReturnType<IFeishuService['downloadMessageResource']>>['data']>().toEqualTypeOf<Uint8Array>();
		expectTypeOf<Parameters<IFeishuService['listChat']>[0]>().toEqualTypeOf<
			| {
					userIdType?: 'open_id' | 'union_id' | 'user_id';
					sortType?: 'ByCreateTimeAsc' | 'ByActiveTimeDesc';
					types?: ('group' | 'p2p')[];
					pageSize?: number;
					pageToken?: string;
			  }
			| undefined
		>();
	});

	it('derives read-only and destructive hints from the declared risk', () => {
		const annotations = (name: string) => FeishuOperations[name as keyof typeof FeishuOperations].tool.annotations;
		for (const name of reads) expect(annotations(name)).toMatchObject({ readOnlyHint: true, destructiveHint: false });
		for (const name of writes) expect(annotations(name)).toMatchObject({ readOnlyHint: false, destructiveHint: false });
		for (const name of highRisk)
			expect(annotations(name)).toMatchObject({ readOnlyHint: false, destructiveHint: true });
		expect([...FeishuWriteOperations].sort()).toEqual([...writes, ...highRisk].sort());
		for (const name of Object.keys(FeishuServiceContract) as (keyof typeof FeishuServiceContract)[]) {
			const meta = FeishuServiceContract[name]['~orpc'].meta;
			expect(['read', 'write', 'high-risk-write']).toContain(meta.risk);
			expect(meta.readOnlyHint).toBe(meta.risk === 'read');
			expect(meta.destructiveHint).toBe(meta.risk === 'high-risk-write');
		}
	});

	it('keeps wire and native keys identical and differs only for binary procedures', () => {
		expect(Object.keys(FeishuServiceWireContract)).toEqual(Object.keys(FeishuServiceContract));
		const changed = Object.keys(FeishuServiceContract).filter(
			(name) =>
				FeishuServiceWireContract[name as keyof typeof FeishuServiceContract] !==
				FeishuServiceContract[name as keyof typeof FeishuServiceContract],
		);
		expect(changed).toEqual([
			'uploadImage',
			'uploadFile',
			'downloadMessageResource',
			'downloadDriveFile',
			'downloadDriveMedia',
			'uploadDriveFile',
			'uploadDriveFilePart',
			'replaceDriveFile',
			'uploadDriveMedia',
			'uploadDriveMediaPart',
			'downloadDriveExport',
			'uploadDocxImage',
		]);
	});

	it('builds every procedure with op(), whose description the high-risk default lacks', () => {
		for (const name of Object.keys(FeishuServiceContract) as (keyof typeof FeishuServiceContract)[]) {
			const meta = FeishuServiceContract[name]['~orpc'].meta;
			expect(meta.description, name).toEqual(expect.any(String));
			expect(meta.identities.length > 0 || name === 'sendWebhook', name).toBe(true);
		}
	});

	it('declares identities on every operation', () => {
		for (const name of [
			'searchChat',
			'listMessage',
			'listMessageReader',
			'listMessageReaction',
			'forwardMessage',
		] as const) {
			expect(FeishuServiceContract[name]['~orpc'].meta.identities).toEqual(['tenant', 'user']);
		}
		expect(FeishuServiceContract.batchGetUserId['~orpc'].meta.identities).toEqual(['tenant']);
		expect(FeishuServiceContract.editMessage['~orpc'].meta.identities).toEqual(['tenant']);
		expect(FeishuServiceContract.searchDriveFiles['~orpc'].meta.identities).toEqual(['user']);
		expect(FeishuServiceContract.sendWebhook['~orpc'].meta.identities).toEqual([]);
	});

	it('exports wire tool schemas without native bytes and validates them with AJV', () => {
		const ajv = new Ajv2020({ strict: true, allowUnionTypes: true });
		const uploadImage = ajv.compile(FeishuOperations.uploadImage.tool.inputSchema);
		const resource = ajv.compile(FeishuOperations.downloadMessageResource.tool.outputSchema!);
		expect(JSON.stringify(FeishuOperations.uploadImage.tool.inputSchema)).toContain('imageBase64');
		// A real upload carries Base64 content; a preview variant carries only its size.
		const variants = (FeishuOperations.uploadImage.tool.inputSchema as { anyOf: { properties: object }[] }).anyOf;
		expect(variants.map((variant) => Object.keys(variant.properties).sort())).toEqual([
			['byteLength', 'dryRun', 'filename', 'imageBase64', 'imageType'],
			['byteLength', 'dryRun', 'filename', 'imageType'],
		]);
		expect(uploadImage({ dryRun: true, byteLength: 3 })).toBe(true);
		expect(uploadImage({ dryRun: true, byteLength: 3, imageBase64: 'AQID' })).toBe(false);
		expect(
			Object.keys((FeishuOperations.downloadMessageResource.tool.outputSchema as { properties: object }).properties),
		).not.toContain('data');
		expect(uploadImage({ imageBase64: 'AQID', byteLength: 3 })).toBe(true);
		expect(uploadImage({ imageBase64: 'not base64!', byteLength: 3 })).toBe(false);
		expect(resource({ contentBase64: 'AQID', byteLength: 3, contentType: 'image/png' })).toBe(true);
		expect(resource({ contentBase64: 'AQID' })).toBe(false);
	});

	it('defaults optional inputs and enforces input invariants', () => {
		expect(schema.FeishuListChatInputSchema.parse(undefined)).toEqual({});
		expect(FeishuOperations.listChat.input.safeParse(undefined)).toEqual({ success: true, data: {} });
		expect(schema.FeishuListMessageInputSchema.safeParse({ chatId: 'oc_1', pageSize: 51 }).success).toBe(false);
		expect(schema.FeishuListMessageInputSchema.safeParse({ chatId: 'oc_1', threadId: 'omt_1' }).success).toBe(false);
		expect(
			schema.FeishuBatchGetUserIdInputSchema.safeParse({ emails: ['a@example.test'], mobiles: ['+12025550170'] })
				.success,
		).toBe(false);
		expect(schema.FeishuBatchGetUserIdInputSchema.safeParse({ emails: Array(51).fill('a@example.test') }).success).toBe(
			false,
		);
		expect(schema.FeishuSearchChatOutputSchema.safeParse({ items: [], hasMore: 'true' }).success).toBe(false);
		expect(
			schema.FeishuSearchChatOutputSchema.safeParse({ items: [], hasMore: true, pageToken: 'a'.repeat(2049) }).success,
		).toBe(false);
		expect(schema.FeishuListChatInputSchema.safeParse({ pageSize: 101 }).success).toBe(false);
		expect(schema.FeishuGetUserInputSchema.safeParse({ userId: 'ou_1' }).success).toBe(true);
		expect(schema.FeishuGetUserInputSchema.safeParse({ email: 'a@example.test' }).success).toBe(true);
		expect(schema.FeishuGetUserInputSchema.safeParse({}).success).toBe(false);
		expect(schema.FeishuGetUserInputSchema.safeParse({ userId: 'ou_1', email: 'a@example.test' }).success).toBe(false);
		const reply = (value: object) =>
			schema.FeishuReplyMessageInputSchema.safeParse({ messageId: 'om_1', ...value }).success;
		expect(reply({ msgType: 'text', content: '{"text":"hi"}' })).toBe(true);
		expect(reply({ msgType: 'post', content: '{}' })).toBe(true);
		expect(reply({ content: '{}' })).toBe(false);
		expect(reply({ msgType: 'text', content: '[]' })).toBe(false);
		expect(reply({ msgType: 'text', content: 'not json' })).toBe(false);
		expect(reply({ msgType: 'sticker', content: '{}' })).toBe(false);
		const send = (value: object) =>
			schema.FeishuSendMessageInputSchema.safeParse({ msgType: 'text', content: '{"text":"hi"}', ...value }).success;
		expect(send({ receiveIdType: 'email', receiveId: 'team%ops@example.test' })).toBe(true);
		expect(send({ receiveIdType: 'chat_id', receiveId: 'ou_1' })).toBe(false);
		expect(send({ receiveIdType: 'open_id', receiveId: 'ou_1', uuid: 'x'.repeat(51) })).toBe(false);
		const edit = (msgType: string) =>
			schema.FeishuEditMessageInputSchema.safeParse({ messageId: 'om_1', msgType, content: '{}' }).success;
		expect([edit('text'), edit('post'), edit('image')]).toEqual([true, true, false]);
		expect(
			schema.FeishuUploadFileInputSchema.safeParse({ file: new Uint8Array([1]), fileType: 'pdf', fileName: '../x.pdf' })
				.success,
		).toBe(false);
	});

	it('keeps unknown fields on dynamic chat/user/message outputs', () => {
		const chat = { chat_id: 'oc_1', name: 'n', future: { nested: [1, null] } };
		expect(schema.FeishuGetChatOutputSchema.parse(chat)).toEqual(chat);
		const user = { open_id: 'ou_1', name: 'n', status: { is_frozen: false }, custom_attrs: [{ id: 'x' }] };
		expect(schema.FeishuGetUserOutputSchema.parse(user)).toEqual(user);
		expect(
			schema.FeishuListMessageOutputSchema.parse({ items: [{ message_id: 'om_1', future: true }], hasMore: false }),
		).toEqual({ items: [{ message_id: 'om_1', future: true }], hasMore: false });
	});
});

describe('Feishu binary wire projection', () => {
	const bytes = Uint8Array.from({ length: 70_000 }, (_, i) => (i * 31) % 256);

	it('carries only the size of an upload preview, on both sides of the transport', () => {
		const preview = { dryRun: true as const, byteLength: 3, filename: 'a.png' };
		expect(encodeFeishuUploadImage(preview)).toEqual(preview);
		expect(decodeFeishuUploadImage(preview)).toEqual(preview);
		// A preview that carries content is refused in either form.
		expect(() => encodeFeishuUploadImage({ dryRun: true, image: bytes })).toThrow('Invalid Feishu image upload');
		expect(() => decodeFeishuUploadImage({ dryRun: true, byteLength: 3, imageBase64: 'AQID' })).toThrow(
			'Invalid Feishu image upload',
		);
		const drive = { dryRun: true as const, byteLength: 4, folderToken: 'fld', fileName: 'a.bin' };
		expect(encodeFeishuUploadDriveFile(drive)).toEqual(drive);
		expect(() => encodeFeishuUploadDriveFile({ ...drive, byteLength: undefined, file: bytes })).toThrow();
	});

	it('round-trips uploads and downloads byte-for-byte', () => {
		const image = encodeFeishuUploadImage({ image: bytes, filename: 'a.png' });
		expect(image).toMatchObject({ byteLength: bytes.byteLength, filename: 'a.png' });
		expect(decodeFeishuUploadImage(image)).toMatchObject({ image: bytes });
		const file = encodeFeishuUploadFile({ file: bytes, fileType: 'stream', fileName: 'a.bin', duration: 0 });
		expect(decodeFeishuUploadFile(file)).toMatchObject({
			file: bytes,
			fileType: 'stream',
			fileName: 'a.bin',
			duration: 0,
		});
		const resource = encodeFeishuResource({ data: bytes, contentType: 'application/octet-stream', filename: 'a.bin' });
		expect(decodeFeishuResource(resource)).toEqual({
			data: bytes,
			contentType: 'application/octet-stream',
			filename: 'a.bin',
		});
		expect(encodeFeishuBase64(new Uint8Array([1, 2, 3]))).toBe('AQID');
	});

	it('enforces size bounds on both projections', () => {
		expect(() => encodeFeishuUploadImage({ image: new Uint8Array(schema.FEISHU_MAX_IMAGE_BYTES + 1) })).toThrow(
			'Invalid Feishu image upload',
		);
		expect(() => encodeFeishuUploadImage({ image: new Uint8Array() })).toThrow('Invalid Feishu image upload');
		expect(() =>
			encodeFeishuUploadFile({
				file: new Uint8Array(schema.FEISHU_MAX_FILE_BYTES + 1),
				fileType: 'stream',
				fileName: 'a',
			}),
		).toThrow('Invalid Feishu file upload');
		const tooLong = 'A'.repeat(schema.feishuBase64Length(schema.FEISHU_MAX_IMAGE_BYTES) + 4);
		expect(() => decodeFeishuUploadImage({ imageBase64: tooLong, byteLength: schema.FEISHU_MAX_IMAGE_BYTES })).toThrow(
			'Invalid Feishu image upload',
		);
		expect(
			schema.FeishuDownloadMessageResourceInputSchema.safeParse({
				messageId: 'om',
				fileKey: 'f',
				type: 'file',
				maxBytes: schema.FEISHU_MAX_RESOURCE_BYTES + 1,
			}).success,
		).toBe(false);
	});

	it('rejects mismatched lengths and non-canonical Base64', () => {
		expect(() => decodeFeishuUploadImage({ imageBase64: 'AQID', byteLength: 2 })).toThrow(
			'Invalid Feishu image upload',
		);
		// 'AB==' decodes to one byte but is not the canonical encoding ('AA==').
		expect(() => decodeFeishuResource({ contentBase64: 'AB==', byteLength: 1 })).toThrow('Invalid Feishu resource');
		expect(() => decodeFeishuResource({ contentBase64: 'AQID', byteLength: 3, extra: true })).toThrow(
			'Invalid Feishu resource',
		);
	});

	it('shows preview values only for enum inputs', () => {
		const camel = (name: string) => name.replace(/_([a-z])/gu, (_, letter: string) => letter.toUpperCase());
		const shapes = (schema: unknown): Record<string, unknown>[] => {
			if (schema instanceof z.ZodUnion) return schema.options.flatMap(shapes);
			if (schema instanceof z.ZodObject) return [schema.shape];
			throw new Error('Unexpected input schema');
		};
		const unwrap = (field: unknown): unknown => (field instanceof z.ZodOptional ? unwrap(field.unwrap()) : field);
		let checked = 0;
		for (const [name, procedure] of Object.entries(FeishuServiceContract)) {
			for (const field of procedure['~orpc'].meta.previewFields?.values ?? []) {
				for (const shape of shapes(procedure['~orpc'].inputSchema)) {
					const value = unwrap(shape[camel(field)]);
					expect(value instanceof z.ZodEnum || value instanceof z.ZodLiteral, `${name}.${field}`).toBe(true);
					checked++;
				}
			}
		}
		expect(checked).toBeGreaterThanOrEqual(6);
	});
});
