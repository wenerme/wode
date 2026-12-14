import { createFeishuTaskCommands } from './task.gen';
import { feishuTaskCustomCommands } from './task-custom';

export { feishuReminderMinutes, feishuTaskGuid } from './spec-runtime';
export { feishuTaskCompleted } from './task-custom';

export const feishuTaskCommands = createFeishuTaskCommands(feishuTaskCustomCommands);
