import type { ServiceCliDefinition } from '../../cli/ServiceCliDefinition';
import type { IFeishuService } from '../IFeishuService';
import { feishuApiCommands, feishuRequestPreflight } from './api';
import { feishuApprovalCommands } from './approval.gen';
import { feishuAttendanceCommands } from './attendance.gen';
import { feishuBaseReadCommands } from './base';
import { feishuBaseExportCommand } from './base-export';
import { feishuBaseWriteCommands } from './base-write.gen';
import { feishuCalendarCommands } from './calendar';
import { feishuChatCommands } from './chat';
import { FeishuCliIdentity, feishuCommand } from './command';
import { feishuContactCommands } from './contact';
import { feishuDocsCommands } from './docs';
import { feishuDriveCommands } from './drive';
import { feishuDrivePermissionCommands } from './drive-permission';
import { feishuMailCommands } from './mail';
import { feishuMessageCommands } from './message';
import { feishuMindnotesCommands } from './mindnotes.gen';
import { feishuMinutesCommands } from './minutes.gen';
import { feishuNoteCommands } from './note.gen';
import { feishuOkrCommands } from './okr.gen';
import { feishuResolveCommand } from './resolve';
import { feishuSearchCommands } from './search';
import { feishuSheetsCommands } from './sheets';
import { feishuSlidesCommands } from './slides.gen';
import { feishuTaskCommands } from './task';
import { feishuVcCommands } from './vc.gen';
import { feishuWhiteboardCommands } from './whiteboard.gen';
import { feishuWikiCommands } from './wiki';
import { feishuWikiWriteCommands } from './wiki-write';

export const FeishuCliDefinition: ServiceCliDefinition<IFeishuService> = {
	name: 'feishu',
	description: 'Send Feishu/Lark messages and call the Feishu OpenAPI',
	examples: [
		{
			command: 'woctl feishu message send --user ou_xxx --text "hello" --yes',
			description: 'Send a message via app credential.',
		},
		{
			command: 'woctl feishu webhook --text "hello" --yes',
			description: 'Send a message to the configured group webhook.',
		},
		{ command: 'woctl feishu chat list --page-size 20', description: 'List chats the caller belongs to.' },
	],
	identity: FeishuCliIdentity,
	// Links name a brand; commands compare it with the selected service's domain.
	exposedConfig: ['domain'],
	preflight: { request: feishuRequestPreflight },
	commands: [
		feishuCommand('whoami', {
			name: 'whoami',
			description: 'Show the effective Feishu identity: the app for tenant, or the signed-in user open_id',
			examples: [{ command: 'woctl feishu whoami --as user --json' }],
			input: () => ({}),
		}),
		...feishuMessageCommands,
		...feishuChatCommands,
		...feishuContactCommands,
		...feishuDriveCommands,
		...feishuDrivePermissionCommands,
		...feishuDocsCommands,
		...feishuSearchCommands,
		...feishuSheetsCommands,
		...feishuBaseReadCommands,
		...feishuBaseWriteCommands,
		feishuBaseExportCommand,
		...feishuWikiCommands,
		...feishuWikiWriteCommands,
		...feishuCalendarCommands,
		...feishuTaskCommands,
		...feishuOkrCommands,
		...feishuApprovalCommands,
		...feishuAttendanceCommands,
		...feishuSlidesCommands,
		...feishuWhiteboardCommands,
		...feishuMindnotesCommands,
		...feishuMinutesCommands,
		...feishuVcCommands,
		...feishuNoteCommands,
		...feishuMailCommands,
		...feishuApiCommands,
		feishuResolveCommand,
	],
};
