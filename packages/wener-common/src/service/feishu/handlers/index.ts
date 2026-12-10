import { feishuApprovalHandlers } from './approval.gen';
import { feishuAttendanceHandlers } from './attendance.gen';
import { feishuBaseHandlers } from './base';
import { feishuCalendarHandlers } from './calendar';
import { feishuChatHandlers, feishuChatInputChecks } from './chat';
import { feishuContactHandlers } from './contact';
import { feishuDocsHandlers } from './docs';
import { feishuDriveHandlers } from './drive';
import { feishuDriveCommentHandlers } from './drive-comment';
import { feishuDrivePermissionHandlers, feishuDrivePermissionInputChecks } from './drive-permission';
import { feishuIdentityHandlers } from './identity';
import { feishuMailHandlers, feishuMailInputChecks } from './mail';
import { feishuMessageHandlers } from './message';
import { feishuMindnotesHandlers } from './mindnotes.gen';
import { feishuMinutesHandlers } from './minutes.gen';
import { feishuNoteHandlers } from './note.gen';
import { feishuOkrHandlers } from './okr.gen';
import { feishuResolveHandlers, feishuResolveInputChecks } from './resolve';
import { feishuSearchHandlers } from './search';
import { feishuSheetsHandlers } from './sheets';
import { feishuSlidesHandlers } from './slides.gen';
import { feishuTaskHandlers } from './task';
import type { FeishuHandlers, FeishuInputChecks, FeishuTypedOperation } from './types';
import { feishuVcHandlers } from './vc.gen';
import { feishuWhiteboardHandlers } from './whiteboard.gen';
import { feishuWikiHandlers, feishuWikiInputChecks } from './wiki';

export type {
	FeishuHandler,
	FeishuHandlerContext,
	FeishuHandlers,
	FeishuInputCheck,
	FeishuInputChecks,
	FeishuTypedOperation,
} from './types';

/** Every typed operation, merged from the domain handler tables. */
export const feishuHandlers: FeishuHandlers<FeishuTypedOperation> = {
	...feishuIdentityHandlers,
	...feishuMessageHandlers,
	...feishuChatHandlers,
	...feishuContactHandlers,
	...feishuDriveHandlers,
	...feishuDrivePermissionHandlers,
	...feishuDriveCommentHandlers,
	...feishuDocsHandlers,
	...feishuSearchHandlers,
	...feishuSheetsHandlers,
	...feishuBaseHandlers,
	...feishuWikiHandlers,
	...feishuCalendarHandlers,
	...feishuTaskHandlers,
	...feishuOkrHandlers,
	...feishuApprovalHandlers,
	...feishuAttendanceHandlers,
	...feishuSlidesHandlers,
	...feishuWhiteboardHandlers,
	...feishuMindnotesHandlers,
	...feishuMinutesHandlers,
	...feishuVcHandlers,
	...feishuNoteHandlers,
	...feishuMailHandlers,
	...feishuResolveHandlers,
};

/** Input rules that need the provider's configuration, by operation. */
export const feishuInputChecks: FeishuInputChecks = {
	...feishuChatInputChecks,
	...feishuDrivePermissionInputChecks,
	...feishuMailInputChecks,
	...feishuResolveInputChecks,
	...feishuWikiInputChecks,
};
