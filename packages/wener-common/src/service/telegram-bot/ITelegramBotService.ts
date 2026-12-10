import { defineServiceCapability } from '../registry/ServiceCapability';
import { TELEGRAM_BOT_READ_ONLY_METHODS } from '@wener/client/telegram/bot';
import type { ITelegramBotServiceContract } from './TelegramBotServiceContract';

export type {
	TelegramBotRequestInput, TelegramBotSendMessageInput,
} from './TelegramBotServiceContract';

/**
 * Bot API methods that only read state. Anything not in this list is treated as a write and
 * requires an explicit confirmation (CLI `--yes`) plus a writable (non read-only) service.
 */
export const TelegramBotReadOnlyMethods = TELEGRAM_BOT_READ_ONLY_METHODS;

export function isTelegramBotWriteMethod(method: string): boolean {
	return !TelegramBotReadOnlyMethods.has(method);
}

export interface ITelegramBotService extends AsyncDisposable, ITelegramBotServiceContract {
	readonly type: 'telegram-bot';
	readonly readOnly: boolean;
	close(): Promise<void>;
}
export type TelegramBotService = ITelegramBotService;

/** Capability key for `ITelegramBotService`; registry loading preserves the contract-derived interface. */
export const TelegramBotServiceCapability = defineServiceCapability<ITelegramBotService>('telegram-bot');
