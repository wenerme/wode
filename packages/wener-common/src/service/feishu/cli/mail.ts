import { createFeishuMailCommands } from './mail.gen';
import { feishuMailCustomCommands } from './mail-custom';

export const feishuMailCommands = createFeishuMailCommands(feishuMailCustomCommands);
