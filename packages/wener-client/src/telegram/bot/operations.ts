import { TelegramBotClientError } from './errors';

/** Local transport bounds; Telegram's document API may accept larger upstream files. */
export const TELEGRAM_BOT_MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const TELEGRAM_BOT_MAX_FILE_BYTES = 20 * 1024 * 1024;

/**
 * Telegram bot tokens look like `<bot_id>:<secret>`. Telegram does not publish a fixed
 * secret length, so the minimum is intentionally permissive while the alphabet and bot id
 * remain strict enough to reject malformed or injectable values.
 */
const BOT_TOKEN_PATTERN = /^\d+:[A-Za-z0-9_-]{30,}$/u;

export function isValidTelegramBotToken(token: unknown): token is string {
	return typeof token === 'string' && BOT_TOKEN_PATTERN.test(token);
}

export interface TelegramBotRequestOptions {
	signal?: AbortSignal;
	timeoutMs?: number;
}

export interface TelegramBotSendMessageInput {
	chatId: string | number;
	text: string;
	parseMode?: string;
	disableNotification?: boolean;
	replyToMessageId?: number;
}

export interface TelegramBotChatInput { chatId: string | number }
export interface TelegramBotChatMemberInput extends TelegramBotChatInput { userId: number }
export interface TelegramBotGetUpdatesInput {
	offset?: number;
	limit?: number;
	timeout?: number;
	allowedUpdates?: string[];
}
export interface TelegramBotSetWebhookInput {
	url: string;
	secretToken?: string;
	dropPendingUpdates?: boolean;
	allowedUpdates?: string[];
	maxConnections?: number;
}
export interface TelegramBotDeleteWebhookInput { dropPendingUpdates?: boolean }
export interface TelegramBotEditMessageTextInput extends TelegramBotChatInput {
	messageId: number;
	text: string;
	parseMode?: string;
	replyMarkup?: Record<string, unknown>;
}
export interface TelegramBotForwardMessageInput extends TelegramBotChatInput {
	fromChatId: string | number;
	messageId: number;
	disableNotification?: boolean;
}
export type TelegramBotCopyMessageInput = TelegramBotForwardMessageInput;
export interface TelegramBotPinChatMessageInput extends TelegramBotChatInput {
	messageId: number;
	disableNotification?: boolean;
}
export interface TelegramBotUnpinChatMessageInput extends TelegramBotChatInput { messageId?: number }
export interface TelegramBotAnswerCallbackQueryInput {
	callbackQueryId: string;
	text?: string;
	showAlert?: boolean;
	url?: string;
	cacheTime?: number;
}
export interface TelegramBotGetMyCommandsInput { languageCode?: string }
export interface TelegramBotSetMyCommandsInput {
	commands: Array<{ command: string; description: string }>;
	languageCode?: string;
}
export interface TelegramBotDeleteMyCommandsInput { languageCode?: string }
export interface TelegramBotGetFileInput { fileId: string }

export interface TelegramBotMediaUpload {
	bytes: Uint8Array;
	filename: string;
	contentType?: string;
}
export type TelegramBotMedia = string | TelegramBotMediaUpload;
export interface TelegramBotSendPhotoInput {
	chatId: string | number;
	photo: TelegramBotMedia;
	caption?: string;
	parseMode?: string;
	disableNotification?: boolean;
	replyToMessageId?: number;
}
export interface TelegramBotSendDocumentInput {
	chatId: string | number;
	document: TelegramBotMedia;
	caption?: string;
	parseMode?: string;
	disableNotification?: boolean;
	replyToMessageId?: number;
}
export interface TelegramBotDownloadFileInput { filePath: string }
export interface TelegramBotDownloadFileOutput {
	bytes: Uint8Array;
	byteLength: number;
	filePath: string;
	contentType?: string;
}

/** Telegram method names are path segments; reject anything that could change the request target. */
const METHOD_PATTERN = /^[A-Za-z][A-Za-z0-9]*$/u;

/** Query methods safe for requestRead; getUpdates is intentionally excluded because it consumes queue state. */
export const TELEGRAM_BOT_READ_ONLY_METHODS: ReadonlySet<string> = new Set([
	'getMe', 'getChat', 'getChatAdministrators', 'getChatMember', 'getChatMemberCount', 'getChatMenuButton',
	'getFile', 'getUserProfilePhotos', 'getMyCommands', 'getMyDescription', 'getMyShortDescription', 'getMyName',
	'getMyDefaultAdministratorRights', 'getWebhookInfo', 'getForumTopicIconStickers', 'getStickerSet',
	'getCustomEmojiStickers', 'getGameHighScores', 'getBusinessConnection', 'getAvailableGifts',
]);

export function isTelegramBotReadOnlyMethod(method: string): boolean {
	return TELEGRAM_BOT_READ_ONLY_METHODS.has(method);
}

export function validateTelegramBotMethod(method: string): string {
	if (typeof method !== 'string' || !METHOD_PATTERN.test(method))
		throw new TelegramBotClientError('INVALID_REQUEST', 'Invalid Telegram API method');
	return method;
}

function invalid(label: string): never {
	throw new TelegramBotClientError('INVALID_REQUEST', `Invalid Telegram ${label}`);
}

function chatId(value: unknown): value is string | number {
	return (typeof value === 'string' && value.length > 0 && !/[\s\r\n]/u.test(value)) ||
		(typeof value === 'number' && Number.isSafeInteger(value));
}
function positiveInteger(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}
function optionalString(value: unknown): value is string | undefined {
	return value === undefined || (typeof value === 'string' && value.length > 0 && !/[\r\n]/u.test(value));
}
function record(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function updates(value: unknown): value is string[] | undefined {
	return value === undefined || (Array.isArray(value) && value.every((item) => typeof item === 'string' && item.length > 0));
}

export function validateSendMessageInput(input: TelegramBotSendMessageInput): TelegramBotSendMessageInput {
	if (input === null || typeof input !== 'object' || !chatId(input.chatId) || typeof input.text !== 'string' || !input.text.length || input.text.length > 4096)
		invalid('sendMessage request');
	if (!optionalString(input.parseMode) || (input.disableNotification !== undefined && typeof input.disableNotification !== 'boolean') ||
		(input.replyToMessageId !== undefined && !positiveInteger(input.replyToMessageId))) invalid('sendMessage request');
	return input;
}

export function validateTelegramBotChatInput(input: TelegramBotChatInput): TelegramBotChatInput {
	if (input === null || typeof input !== 'object' || !chatId(input.chatId)) invalid('chat request');
	return input;
}
export function validateTelegramBotChatMemberInput(input: TelegramBotChatMemberInput): TelegramBotChatMemberInput {
	validateTelegramBotChatInput(input);
	if (!positiveInteger(input.userId)) invalid('chat member request');
	return input;
}
export function validateGetUpdatesInput(input: TelegramBotGetUpdatesInput): TelegramBotGetUpdatesInput {
	if (input === null || typeof input !== 'object' ||
		(input.offset !== undefined && !Number.isSafeInteger(input.offset)) ||
		(input.limit !== undefined && (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 100)) ||
		(input.timeout !== undefined && (!Number.isSafeInteger(input.timeout) || input.timeout < 0 || input.timeout > 50)) ||
		!updates(input.allowedUpdates)) invalid('getUpdates request');
	return input;
}
export function validateSetWebhookInput(input: TelegramBotSetWebhookInput): TelegramBotSetWebhookInput {
	if (input === null || typeof input !== 'object' || typeof input.url !== 'string' || !/^https:\/\//u.test(input.url) ||
		(input.secretToken !== undefined && (typeof input.secretToken !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/u.test(input.secretToken))) || (input.dropPendingUpdates !== undefined && typeof input.dropPendingUpdates !== 'boolean') ||
		!updates(input.allowedUpdates) || (input.maxConnections !== undefined && (!Number.isSafeInteger(input.maxConnections) || input.maxConnections < 1 || input.maxConnections > 100)))
		invalid('setWebhook request');
	return input;
}
export function validateDeleteWebhookInput(input: TelegramBotDeleteWebhookInput): TelegramBotDeleteWebhookInput {
	if (input === null || typeof input !== 'object' || (input.dropPendingUpdates !== undefined && typeof input.dropPendingUpdates !== 'boolean')) invalid('deleteWebhook request');
	return input;
}
export function validateEditMessageTextInput(input: TelegramBotEditMessageTextInput): TelegramBotEditMessageTextInput {
	validateTelegramBotChatInput(input);
	if (!positiveInteger(input.messageId) || typeof input.text !== 'string' || !input.text.length || input.text.length > 4096 || !optionalString(input.parseMode) ||
		(input.replyMarkup !== undefined && !record(input.replyMarkup))) invalid('editMessageText request');
	return input;
}
export function validateForwardMessageInput(input: TelegramBotForwardMessageInput): TelegramBotForwardMessageInput {
	validateTelegramBotChatInput(input);
	if (!chatId(input.fromChatId) || !positiveInteger(input.messageId) ||
		(input.disableNotification !== undefined && typeof input.disableNotification !== 'boolean')) invalid('message forwarding request');
	return input;
}
export function validatePinChatMessageInput(input: TelegramBotPinChatMessageInput): TelegramBotPinChatMessageInput {
	validateTelegramBotChatInput(input);
	if (!positiveInteger(input.messageId) || (input.disableNotification !== undefined && typeof input.disableNotification !== 'boolean')) invalid('pinChatMessage request');
	return input;
}
export function validateUnpinChatMessageInput(input: TelegramBotUnpinChatMessageInput): TelegramBotUnpinChatMessageInput {
	validateTelegramBotChatInput(input);
	if (input.messageId !== undefined && !positiveInteger(input.messageId)) invalid('unpinChatMessage request');
	return input;
}
export function validateAnswerCallbackQueryInput(input: TelegramBotAnswerCallbackQueryInput): TelegramBotAnswerCallbackQueryInput {
	if (input === null || typeof input !== 'object' || typeof input.callbackQueryId !== 'string' || !input.callbackQueryId.length ||
		(input.text !== undefined && (typeof input.text !== 'string' || input.text.length > 200)) || (input.showAlert !== undefined && typeof input.showAlert !== 'boolean') ||
		(input.url !== undefined && typeof input.url !== 'string') || (input.cacheTime !== undefined && (!Number.isSafeInteger(input.cacheTime) || input.cacheTime < 0))) invalid('answerCallbackQuery request');
	return input;
}
export function validateSetMyCommandsInput(input: TelegramBotSetMyCommandsInput): TelegramBotSetMyCommandsInput {
	if (input === null || typeof input !== 'object' || !Array.isArray(input.commands) || input.commands.length > 100 ||
		!input.commands.every((command) => record(command) && typeof command.command === 'string' && /^[a-z0-9_]{1,32}$/u.test(command.command) && typeof command.description === 'string' && command.description.length >= 1 && command.description.length <= 256) ||
		!optionalString(input.languageCode)) invalid('setMyCommands request');
	return input;
}
export function validateLanguageInput(input: TelegramBotGetMyCommandsInput | TelegramBotDeleteMyCommandsInput): TelegramBotGetMyCommandsInput | TelegramBotDeleteMyCommandsInput {
	if (input === null || typeof input !== 'object' || !optionalString(input.languageCode)) invalid('bot command request');
	return input;
}
export function validateGetFileInput(input: TelegramBotGetFileInput): TelegramBotGetFileInput {
	if (input === null || typeof input !== 'object' || typeof input.fileId !== 'string' || !input.fileId.length) invalid('getFile request');
	return input;
}

function validateFilename(filename: unknown): filename is string {
	return typeof filename === 'string' && filename.length > 0 && filename.length <= 255 && !/[\\/\u0000-\u001f\u007f]/u.test(filename);
}
function validateMedia(value: unknown, maxBytes: number): value is TelegramBotMedia {
	if (typeof value === 'string') return value.length > 0 && !/[\s\r\n]/u.test(value) && (!value.includes('://') || /^https:\/\//u.test(value));
	return record(value) && value.bytes instanceof Uint8Array && value.bytes.byteLength > 0 && value.bytes.byteLength <= maxBytes &&
		validateFilename(value.filename) && (value.contentType === undefined || (typeof value.contentType === 'string' && value.contentType.length <= 255 && !/[\r\n]/u.test(value.contentType)));
}
export function validateSendPhotoInput(input: TelegramBotSendPhotoInput): TelegramBotSendPhotoInput {
	if (input === null || typeof input !== 'object' || !chatId(input.chatId) || !validateMedia(input.photo, TELEGRAM_BOT_MAX_PHOTO_BYTES) ||
		(input.caption !== undefined && (typeof input.caption !== 'string' || input.caption.length > 1024)) || !optionalString(input.parseMode) || (input.disableNotification !== undefined && typeof input.disableNotification !== 'boolean') ||
		(input.replyToMessageId !== undefined && !positiveInteger(input.replyToMessageId))) invalid('sendPhoto request');
	return input;
}
export function validateSendDocumentInput(input: TelegramBotSendDocumentInput): TelegramBotSendDocumentInput {
	if (input === null || typeof input !== 'object' || !chatId(input.chatId) || !validateMedia(input.document, TELEGRAM_BOT_MAX_FILE_BYTES) ||
		(input.caption !== undefined && (typeof input.caption !== 'string' || input.caption.length > 1024)) || !optionalString(input.parseMode) || (input.disableNotification !== undefined && typeof input.disableNotification !== 'boolean') ||
		(input.replyToMessageId !== undefined && !positiveInteger(input.replyToMessageId))) invalid('sendDocument request');
	return input;
}

/** Validate and normalize a Telegram file path without ever placing the token in an error. */
export function validateTelegramBotFilePath(filePath: string): string {
	if (typeof filePath !== 'string' || !filePath || filePath.startsWith('/') || filePath.startsWith('//') || /[\\?#]/u.test(filePath) || /^[A-Za-z][A-Za-z0-9+.-]*:/u.test(filePath)) invalid('file path');
	const result: string[] = [];
	for (const raw of filePath.split('/')) {
		if (!raw) invalid('file path');
		let segment = raw;
		for (let depth = 0; depth < 16; depth++) {
			let decoded: string;
			try { decoded = decodeURIComponent(segment); } catch { invalid('file path'); }
			if (decoded === segment) break;
			segment = decoded;
			if (depth === 15) invalid('file path');
		}
		if (segment === '.' || segment === '..' || segment.includes('/') || segment.includes('\\') || !segment) invalid('file path');
		result.push(encodeURIComponent(segment));
	}
	return result.join('/');
}

export function validateDownloadFileInput(input: TelegramBotDownloadFileInput): TelegramBotDownloadFileInput {
	if (input === null || typeof input !== 'object') invalid('downloadFile request');
	validateTelegramBotFilePath(input.filePath);
	return input;
}
