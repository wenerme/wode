import { oc, type ContractRouterClient, type InferContractRouterInputs, type InferContractRouterOutputs } from '@orpc/contract';
import { TELEGRAM_BOT_MAX_FILE_BYTES, TELEGRAM_BOT_MAX_PHOTO_BYTES, validateTelegramBotFilePath, type TelegramBotRequestOptions } from '@wener/client/telegram/bot';
import { z } from 'zod';
import type { ServiceToolMeta } from '../runtime/contract';

const telegramBot = oc.$meta<ServiceToolMeta>({});
const read = (description: string): ServiceToolMeta => ({ readOnlyHint: true, destructiveHint: false, description });
const write = (description: string, destructiveHint = true): ServiceToolMeta => ({ readOnlyHint: false, destructiveHint, description });
const method = z.string().min(1).max(64).regex(/^[A-Za-z][A-Za-z0-9]*$/u, { message: 'Invalid Telegram Bot API method' });
const chatId = z.union([z.string().min(1).regex(/^\S+$/u), z.number().int()]);
const messageId = z.number().int().min(1);
const optionalString = z.string().min(1).refine((value) => !/[\r\n]/u.test(value), { message: 'Value must not contain line breaks' }).optional();
const updates = z.array(z.string().min(1)).max(100).optional();
const dynamicRecord = z.record(z.string(), z.unknown());

/** Telegram's stable response envelope; method-specific result fields remain dynamic. */
export const TelegramBotApiSuccessOutputSchema = z.strictObject({ ok: z.literal(true), result: z.unknown() });

export const TelegramBotGetMeInputSchema = z.strictObject({}).default({});
export const TelegramBotGetMeOutputSchema = TelegramBotApiSuccessOutputSchema;
export const TelegramBotWhoamiInputSchema = z.strictObject({}).default({});
export const TelegramBotWhoamiOutputSchema = TelegramBotApiSuccessOutputSchema;

export const TelegramBotSendMessageInputSchema = z.strictObject({
	chatId, text: z.string().min(1).max(4096), parseMode: optionalString,
	disableNotification: z.boolean().optional(), replyToMessageId: messageId.optional(),
});
export const TelegramBotSendMessageOutputSchema = TelegramBotApiSuccessOutputSchema;

export const TelegramBotChatInputSchema = z.strictObject({ chatId });
export const TelegramBotChatMemberInputSchema = z.strictObject({ chatId, userId: z.number().int().min(1) });
export const TelegramBotGetUpdatesInputSchema = z.strictObject({
	offset: z.number().int().optional(), limit: z.number().int().min(1).max(100).optional(),
	timeout: z.number().int().min(0).max(50).optional(), allowedUpdates: updates,
}).default({});
export const TelegramBotGetWebhookInfoInputSchema = z.strictObject({}).default({});
export const TelegramBotSetWebhookInputSchema = z.strictObject({
	url: z.string().url().refine((value) => value.startsWith('https://'), { message: 'Webhook URL must use HTTPS' }),
	secretToken: z.string().regex(/^[A-Za-z0-9_-]{1,256}$/u).optional(), dropPendingUpdates: z.boolean().optional(),
	allowedUpdates: updates, maxConnections: z.number().int().min(1).max(100).optional(),
});
export const TelegramBotDeleteWebhookInputSchema = z.strictObject({ dropPendingUpdates: z.boolean().optional() }).default({});

export const TelegramBotEditMessageTextInputSchema = z.strictObject({
	chatId, messageId, text: z.string().min(1).max(4096), parseMode: optionalString, replyMarkup: dynamicRecord.optional(),
});
export const TelegramBotDeleteMessageInputSchema = z.strictObject({ chatId, messageId });
export const TelegramBotForwardMessageInputSchema = z.strictObject({ chatId, fromChatId: chatId, messageId, disableNotification: z.boolean().optional() });
export const TelegramBotCopyMessageInputSchema = TelegramBotForwardMessageInputSchema;
export const TelegramBotPinChatMessageInputSchema = z.strictObject({ chatId, messageId, disableNotification: z.boolean().optional() });
export const TelegramBotUnpinChatMessageInputSchema = z.strictObject({ chatId, messageId: messageId.optional() });
export const TelegramBotAnswerCallbackQueryInputSchema = z.strictObject({
	callbackQueryId: z.string().min(1), text: z.string().max(200).optional(), showAlert: z.boolean().optional(),
	url: z.string().url().optional(), cacheTime: z.number().int().min(0).optional(),
});

export const TelegramBotGetMyCommandsInputSchema = z.strictObject({ languageCode: optionalString }).default({});
export const TelegramBotSetMyCommandsInputSchema = z.strictObject({
	commands: z.array(z.strictObject({ command: z.string().regex(/^[a-z0-9_]{1,32}$/u), description: z.string().min(1).max(256) })).min(1).max(100),
	languageCode: optionalString,
});
export const TelegramBotDeleteMyCommandsInputSchema = z.strictObject({ languageCode: optionalString }).default({});
export const TelegramBotGetFileInputSchema = z.strictObject({ fileId: z.string().min(1) });

const filename = z.string().min(1).max(255).refine((value) => !/[\\/\u0000-\u001f\u007f]/u.test(value), { message: 'Invalid media filename' });
const mediaReference = z.string().min(1).refine((value) => !/[\s\r\n]/u.test(value) && (!value.includes('://') || value.startsWith('https://')), { message: 'Media reference must be a file id or HTTPS URL' });
const nativeBytes = (max: number) => z.custom<Uint8Array>((value) => value instanceof Uint8Array && value.byteLength > 0 && value.byteLength <= max, { message: `Expected 1..${max} bytes` });
const contentType = z.string().max(255).refine((value) => !/[\r\n]/u.test(value), { message: 'Invalid media content type' }).optional();
const mediaUpload = (max: number) => z.strictObject({ bytes: nativeBytes(max), filename, contentType });
const nativeMedia = (max: number) => z.union([mediaReference, mediaUpload(max)]);

export const TelegramBotSendPhotoInputSchema = z.strictObject({
	chatId, photo: nativeMedia(TELEGRAM_BOT_MAX_PHOTO_BYTES), caption: z.string().max(1024).optional(), parseMode: optionalString,
	disableNotification: z.boolean().optional(), replyToMessageId: messageId.optional(),
});
export const TelegramBotSendDocumentInputSchema = z.strictObject({
	chatId, document: nativeMedia(TELEGRAM_BOT_MAX_FILE_BYTES), caption: z.string().max(1024).optional(), parseMode: optionalString,
	disableNotification: z.boolean().optional(), replyToMessageId: messageId.optional(),
});
const filePath = z.string().min(1).refine((value) => {
	try { validateTelegramBotFilePath(value); return true; }
	catch { return false; }
}, { message: 'Invalid Telegram Bot file path' });
export const TelegramBotDownloadFileInputSchema = z.strictObject({ filePath });
export const TelegramBotDownloadFileOutputSchema = z.strictObject({
	bytes: nativeBytes(TELEGRAM_BOT_MAX_FILE_BYTES), byteLength: z.number().int().min(1).max(TELEGRAM_BOT_MAX_FILE_BYTES),
	filePath: z.string().min(1), contentType: z.string().max(256).optional(),
}).superRefine((value, context) => {
	if (value.bytes.byteLength !== value.byteLength) context.addIssue({ code: 'custom', path: ['byteLength'], message: 'byteLength does not match bytes' });
});

export const TelegramBotRequestInputSchema = z.strictObject({ method, params: dynamicRecord.optional() });
export const TelegramBotRequestReadInputSchema = TelegramBotRequestInputSchema;
export const TelegramBotRequestOutputSchema = TelegramBotApiSuccessOutputSchema;

/** In-process contract. Binary methods use native Uint8Array values. */
export const TelegramBotServiceContract = {
	getMe: telegramBot.input(TelegramBotGetMeInputSchema).output(TelegramBotGetMeOutputSchema).meta(read('Read the configured Telegram bot identity.')),
	whoami: telegramBot.input(TelegramBotWhoamiInputSchema).output(TelegramBotWhoamiOutputSchema).meta(read('Read the configured Telegram bot identity.')),
	sendMessage: telegramBot.input(TelegramBotSendMessageInputSchema).output(TelegramBotSendMessageOutputSchema).meta(write('Send a Telegram message.')),
	getChat: telegramBot.input(TelegramBotChatInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(read('Read Telegram chat information.')),
	getChatMember: telegramBot.input(TelegramBotChatMemberInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(read('Read a Telegram chat member.')),
	getChatAdministrators: telegramBot.input(TelegramBotChatInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(read('List Telegram chat administrators.')),
	getChatMemberCount: telegramBot.input(TelegramBotChatInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(read('Read the Telegram chat member count.')),
	getUpdates: telegramBot.input(TelegramBotGetUpdatesInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(write('Receive Telegram updates; this may consume or change update queue state.')),
	getWebhookInfo: telegramBot.input(TelegramBotGetWebhookInfoInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(read('Read Telegram webhook status.')),
	setWebhook: telegramBot.input(TelegramBotSetWebhookInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(write('Set the Telegram webhook.')),
	deleteWebhook: telegramBot.input(TelegramBotDeleteWebhookInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(write('Delete the Telegram webhook.')),
	editMessageText: telegramBot.input(TelegramBotEditMessageTextInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(write('Edit a Telegram message.')),
	deleteMessage: telegramBot.input(TelegramBotDeleteMessageInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(write('Delete a Telegram message.')),
	forwardMessage: telegramBot.input(TelegramBotForwardMessageInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(write('Forward a Telegram message.')),
	copyMessage: telegramBot.input(TelegramBotCopyMessageInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(write('Copy a Telegram message.')),
	pinChatMessage: telegramBot.input(TelegramBotPinChatMessageInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(write('Pin a Telegram chat message.')),
	unpinChatMessage: telegramBot.input(TelegramBotUnpinChatMessageInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(write('Unpin a Telegram chat message.')),
	answerCallbackQuery: telegramBot.input(TelegramBotAnswerCallbackQueryInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(write('Answer a Telegram callback query.')),
	getMyCommands: telegramBot.input(TelegramBotGetMyCommandsInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(read('Read Telegram bot commands.')),
	setMyCommands: telegramBot.input(TelegramBotSetMyCommandsInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(write('Set Telegram bot commands.')),
	deleteMyCommands: telegramBot.input(TelegramBotDeleteMyCommandsInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(write('Delete Telegram bot commands.')),
	getFile: telegramBot.input(TelegramBotGetFileInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(read('Read Telegram file metadata.')),
	sendPhoto: telegramBot.input(TelegramBotSendPhotoInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(write('Send a Telegram photo.')),
	sendDocument: telegramBot.input(TelegramBotSendDocumentInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(write('Send a Telegram document.')),
	downloadFile: telegramBot.input(TelegramBotDownloadFileInputSchema).output(TelegramBotDownloadFileOutputSchema).meta(read('Download a Telegram file by its returned file path.')),
	request: telegramBot.input(TelegramBotRequestInputSchema).output(TelegramBotRequestOutputSchema).meta(write('Call a Telegram Bot API method; unknown methods require write access.')),
	requestRead: telegramBot.input(TelegramBotRequestReadInputSchema).output(TelegramBotRequestOutputSchema).meta(read('Call a whitelisted read-only Telegram Bot API method.')),
};

// Keep the regexp flat: repeated groups overflow the JS regexp stack on multi-MiB inputs.
const base64 = (max: number) => z.string().min(4).max(Math.ceil(max / 3) * 4).regex(/^[A-Za-z0-9+/]*={0,2}$/u);
function base64Length(field: string, byteLength: number, value: string, context: z.RefinementCtx) {
	const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
	if (value.length % 4 !== 0 || (value.length / 4) * 3 - padding !== byteLength)
		context.addIssue({ code: 'custom', path: [field], message: 'Base64 length does not match byteLength' });
}
const wireMedia = (max: number) => z.strictObject({ base64: base64(max), byteLength: z.number().int().min(1).max(max), filename, contentType })
	.superRefine((value, context) => base64Length('base64', value.byteLength, value.base64, context));
const wireMediaReference = (max: number) => z.union([mediaReference, wireMedia(max)]);
export const TelegramBotSendPhotoWireInputSchema = TelegramBotSendPhotoInputSchema.extend({ photo: wireMediaReference(TELEGRAM_BOT_MAX_PHOTO_BYTES) });
export const TelegramBotSendDocumentWireInputSchema = TelegramBotSendDocumentInputSchema.extend({ document: wireMediaReference(TELEGRAM_BOT_MAX_FILE_BYTES) });
export const TelegramBotDownloadFileWireOutputSchema = z.strictObject({
	base64: base64(TELEGRAM_BOT_MAX_FILE_BYTES), byteLength: z.number().int().min(1).max(TELEGRAM_BOT_MAX_FILE_BYTES), filePath: z.string().min(1), contentType: z.string().max(256).optional(),
}).superRefine((value, context) => base64Length('base64', value.byteLength, value.base64, context));

/** Tool transport projection; binary values become bounded Base64 objects. */
export const TelegramBotServiceWireContract = {
	...TelegramBotServiceContract,
	sendPhoto: telegramBot.input(TelegramBotSendPhotoWireInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(TelegramBotServiceContract.sendPhoto['~orpc'].meta),
	sendDocument: telegramBot.input(TelegramBotSendDocumentWireInputSchema).output(TelegramBotApiSuccessOutputSchema).meta(TelegramBotServiceContract.sendDocument['~orpc'].meta),
	downloadFile: telegramBot.input(TelegramBotDownloadFileInputSchema).output(TelegramBotDownloadFileWireOutputSchema).meta(TelegramBotServiceContract.downloadFile['~orpc'].meta),
};

export type TelegramBotOperationName = keyof typeof TelegramBotServiceContract;
export type TelegramBotServiceInputs = InferContractRouterInputs<typeof TelegramBotServiceContract>;
export type TelegramBotServiceOutputs = InferContractRouterOutputs<typeof TelegramBotServiceContract>;
export type TelegramBotServiceWireInputs = InferContractRouterInputs<typeof TelegramBotServiceWireContract>;
export type TelegramBotServiceWireOutputs = InferContractRouterOutputs<typeof TelegramBotServiceWireContract>;
export type TelegramBotRequestInput = TelegramBotServiceInputs['request'];
export type TelegramBotSendMessageInput = TelegramBotServiceInputs['sendMessage'];
export type TelegramBotSendPhotoInput = TelegramBotServiceInputs['sendPhoto'];
export type TelegramBotSendDocumentInput = TelegramBotServiceInputs['sendDocument'];
export type TelegramBotDownloadFileInput = TelegramBotServiceInputs['downloadFile'];
export type TelegramBotDownloadFileOutput = TelegramBotServiceOutputs['downloadFile'];
export type TelegramBotServiceClientContext = Pick<TelegramBotRequestOptions, 'timeoutMs'>;
export type ITelegramBotServiceContract = ContractRouterClient<typeof TelegramBotServiceContract, TelegramBotServiceClientContext>;
export type TelegramBotServiceCallOptions = NonNullable<Parameters<ITelegramBotServiceContract['request']>[1]>;
export const TelegramBotWriteOperations: ReadonlySet<TelegramBotOperationName> = new Set(
	(Object.keys(TelegramBotServiceContract) as TelegramBotOperationName[]).filter((name) => TelegramBotServiceContract[name]['~orpc'].meta.readOnlyHint !== true),
);
