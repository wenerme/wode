import { FeishuApprovalApi } from './approval.gen';
import { FeishuAttendanceApi } from './attendance.gen';
import { FeishuBaseWriteApi } from './base-write.gen';
import { FeishuBitableApi } from './bitable';
import { FeishuCalendarApi } from './calendar';
import { FeishuContactApi } from './contact';
import { FeishuOpenApiCore } from './core';
import { FeishuDocxApi } from './docx';
import { FeishuDriveApi } from './drive';
import { FeishuDriveCommentApi } from './drive-comment';
import { FeishuDrivePermissionApi } from './drive-permission';
import { FeishuImApi } from './im';
import { FeishuMailApi } from './mail';
import { FeishuMindnotesApi } from './mindnotes.gen';
import { FeishuMinutesApi } from './minutes.gen';
import { FeishuNoteApi } from './note.gen';
import { FeishuOkrApi } from './okr.gen';
import { FeishuSearchApi } from './search';
import { FeishuSheetsApi } from './sheets';
import { FeishuSheetsStructureApi } from './sheets-structure.gen';
import { FeishuSlidesApi } from './slides.gen';
import { FeishuTaskApi } from './task';
import { FeishuVcApi } from './vc.gen';
import { FeishuWhiteboardApi } from './whiteboard.gen';
import { FeishuWikiApi } from './wiki';

/**
 * Typed Feishu/Lark OpenAPI client bound to a tenant or user token source. Domain operations live in
 * namespaces; `request`, `whoami` and the tenant token come from the shared core.
 */
export class FeishuOpenApiClient extends FeishuOpenApiCore {
	readonly im = new FeishuImApi(this.transport);
	readonly contact = new FeishuContactApi(this.transport);
	readonly drive = new FeishuDriveApi(this.transport);
	readonly drivePermission = new FeishuDrivePermissionApi(this.transport);
	readonly driveComment = new FeishuDriveCommentApi(this.transport);
	readonly docx = new FeishuDocxApi(this.transport);
	readonly sheets = new FeishuSheetsApi(this.transport);
	readonly sheetsStructure = new FeishuSheetsStructureApi(this.transport);
	readonly wiki = new FeishuWikiApi(this.transport);
	readonly calendar = new FeishuCalendarApi(this.transport);
	readonly bitable = new FeishuBitableApi(this.transport);
	readonly baseWrite = new FeishuBaseWriteApi(this.transport);
	readonly task = new FeishuTaskApi(this.transport);
	readonly mail = new FeishuMailApi(this.transport);
	readonly search = new FeishuSearchApi(this.transport);
	readonly approval = new FeishuApprovalApi(this.transport);
	readonly attendance = new FeishuAttendanceApi(this.transport);
	readonly okr = new FeishuOkrApi(this.transport);
	readonly slides = new FeishuSlidesApi(this.transport);
	readonly whiteboard = new FeishuWhiteboardApi(this.transport);
	readonly mindnotes = new FeishuMindnotesApi(this.transport);
	readonly minutes = new FeishuMinutesApi(this.transport);
	readonly vc = new FeishuVcApi(this.transport);
	readonly note = new FeishuNoteApi(this.transport);
}
