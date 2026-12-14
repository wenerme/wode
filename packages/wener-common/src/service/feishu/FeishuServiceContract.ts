import type { ContractRouterClient, InferContractRouterInputs, InferContractRouterOutputs } from '@orpc/contract';
import type { FeishuRequestedIdentity } from './auth';
import { FeishuApiContract } from './contract/api';
import { FeishuApprovalContract } from './contract/approval.gen';
import { FeishuAttendanceContract } from './contract/attendance.gen';
import { FeishuBaseContract } from './contract/base';
import { FeishuCalendarContract } from './contract/calendar';
import { FeishuChatContract } from './contract/chat';
import { FeishuContactContract } from './contract/contact';
import { FeishuDocsContract, FeishuDocsWireContract } from './contract/docs';
import { FeishuDriveContract, FeishuDriveWireContract } from './contract/drive';
import { FeishuDriveCommentContract } from './contract/drive-comment';
import { FeishuDrivePermissionContract } from './contract/drive-permission';
import { FeishuIdentityContract } from './contract/identity';
import { FeishuMailContract } from './contract/mail';
import { FeishuMessageContract, FeishuMessageWireContract } from './contract/message';
import type { FeishuToolMeta } from './contract/meta';
import { FeishuMindnotesContract } from './contract/mindnotes.gen';
import { FeishuMinutesContract } from './contract/minutes.gen';
import { FeishuNoteContract } from './contract/note.gen';
import { FeishuOkrContract } from './contract/okr.gen';
import { FeishuResolveContract } from './contract/resolve';
import { FeishuSearchContract } from './contract/search';
import { FeishuSheetsContract } from './contract/sheets';
import { FeishuSlidesContract } from './contract/slides.gen';
import { FeishuTaskContract } from './contract/task';
import { FeishuVcContract } from './contract/vc.gen';
import { FeishuWhiteboardContract } from './contract/whiteboard.gen';
import { FeishuWikiContract } from './contract/wiki';

export type { FeishuRisk, FeishuToolMeta } from './contract/meta';

/**
 * Canonical in-process contract, merged from the domain contracts. Binary uploads and downloads use
 * `Uint8Array`; tools and remote clients use {@link FeishuServiceWireContract}.
 */
export const FeishuServiceContract = {
	...FeishuIdentityContract,
	...FeishuMessageContract,
	...FeishuChatContract,
	...FeishuContactContract,
	...FeishuDriveContract,
	...FeishuDrivePermissionContract,
	...FeishuDriveCommentContract,
	...FeishuDocsContract,
	...FeishuSearchContract,
	...FeishuSheetsContract,
	...FeishuBaseContract,
	...FeishuWikiContract,
	...FeishuCalendarContract,
	...FeishuTaskContract,
	...FeishuOkrContract,
	...FeishuApprovalContract,
	...FeishuAttendanceContract,
	...FeishuSlidesContract,
	...FeishuWhiteboardContract,
	...FeishuMindnotesContract,
	...FeishuMinutesContract,
	...FeishuVcContract,
	...FeishuNoteContract,
	...FeishuMailContract,
	...FeishuResolveContract,
	...FeishuApiContract,
};

/** Transport contract: identical keys; only the binary procedures use bounded Base64 projections. */
export const FeishuServiceWireContract = {
	...FeishuServiceContract,
	...FeishuMessageWireContract,
	...FeishuDriveWireContract,
	...FeishuDocsWireContract,
};

export type FeishuOperationName = keyof typeof FeishuServiceContract;

export function feishuOperationMeta(name: FeishuOperationName): FeishuToolMeta {
	return FeishuServiceContract[name]['~orpc'].meta;
}
/** Derived from contract metadata; read operations are allowed on read-only services. */
export const FeishuWriteOperations: ReadonlySet<FeishuOperationName> = new Set(
	(Object.keys(FeishuServiceContract) as FeishuOperationName[]).filter(
		(name) => FeishuServiceContract[name]['~orpc'].meta.readOnlyHint !== true,
	),
);

export type FeishuServiceInputs = InferContractRouterInputs<typeof FeishuServiceContract>;
export type FeishuServiceOutputs = InferContractRouterOutputs<typeof FeishuServiceContract>;
export type FeishuServiceWireInputs = InferContractRouterInputs<typeof FeishuServiceWireContract>;
export type FeishuServiceWireOutputs = InferContractRouterOutputs<typeof FeishuServiceWireContract>;
/** timeoutMs bounds the entire app operation, including token exchange, and its HTTP request. */
export type FeishuServiceClientContext = {
	timeoutMs?: number;
	identity?: FeishuRequestedIdentity;
	/** Bind the call to this caller (`appId:subject`, as `whoami` reports); any other caller is refused before sending. */
	principal?: string;
};
export type IFeishuServiceContract = ContractRouterClient<typeof FeishuServiceContract, FeishuServiceClientContext>;
export type FeishuServiceCallOptions = NonNullable<Parameters<IFeishuServiceContract['request']>[1]>;
