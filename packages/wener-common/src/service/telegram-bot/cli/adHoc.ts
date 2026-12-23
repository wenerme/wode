import { isValidTelegramBotToken } from '@wener/client/telegram/bot';
import { serviceCliString, type ServiceCliAdHocDefinition } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';

export const TelegramBotAdHocConnection: ServiceCliAdHocDefinition = {
	options: ['token', 'read-only'],
	create(options) {
		const token = serviceCliString(options, 'token');
		if (token === undefined) throw new ServiceCliInputError('Ad hoc Telegram Bot requires --token');
		if (!isValidTelegramBotToken(token)) throw new ServiceCliInputError('Invalid Telegram Bot token');
		return {
			readOnly: options['read-only'] === true,
			options: { botToken: token },
		};
	},
};
