// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearAttachmentMethodInputs } from '../schema/attachment.gen';
import { linearCommand } from './command';
import { linearParseInput, linearReadText } from './input';
import { linearCliTable } from './output';
import {
	linearCliAssertNoClearConflict,
	linearCliJsonObject,
	linearCliPageInput,
	linearCliReadInteger,
	linearCliReadNumber,
	linearCliReadOptionalBoolean,
	linearCliReadOptionalString,
	linearCliReadRequiredString,
	linearCliReadStringArray,
	linearCliTeamWithDefault,
} from './spec-runtime';

// Keep generated helper references live even when a domain omits some parsers.
void [
	LinearAttachmentMethodInputs,
	linearParseInput,
	linearReadText,
	linearCliAssertNoClearConflict,
	linearCliJsonObject,
	linearCliPageInput,
	linearCliReadInteger,
	linearCliReadNumber,
	linearCliReadOptionalBoolean,
	linearCliReadOptionalString,
	linearCliReadRequiredString,
	linearCliReadStringArray,
	linearCliTeamWithDefault,
];

export const linearAttachmentGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	createAttachment: linearCommand("createAttachment" as never, {
		group: "issue",
		name: "link",
		description: "Link an external URL, PR, or document to an issue",
		arguments: "<issue> <url>",
		options: [
			{ name: "title", description: "Attachment title (defaults to URL)" },
			{ name: "subtitle", description: "Attachment subtitle" },
			{ name: "icon-url", description: "Attachment icon URL" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("attachment"),
		input(context) {
			const _arg_issueId = context.args[0];
			const _arg_url = context.args[1];
			const _opt_title = linearCliReadOptionalString(context.options, "title");
			const _opt_subtitle = linearCliReadOptionalString(context.options, "subtitle");
			const _opt_iconUrl = linearCliReadOptionalString(context.options, "icon-url");
			return { issueId: _arg_issueId, url: _arg_url, title: _opt_title, subtitle: _opt_subtitle, iconUrl: _opt_iconUrl } as never;
		},
	}),
	updateAttachment: linearCommand("updateAttachment" as never, {
		group: "attachment",
		name: "update",
		description: "Update an attachment",
		argument: "id",
		options: [
			{ name: "title", description: "Attachment title" },
			{ name: "subtitle", description: "Attachment subtitle" },
			{ name: "icon-url", description: "Attachment icon URL" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("attachment"),
		input(context) {
			const _arg_id = context.args[0];
			const _opt_title = linearCliReadRequiredString(context.options, "title");
			const _opt_subtitle = linearCliReadOptionalString(context.options, "subtitle");
			const _opt_iconUrl = linearCliReadOptionalString(context.options, "icon-url");
			return { id: _arg_id, title: _opt_title, subtitle: _opt_subtitle, iconUrl: _opt_iconUrl } as never;
		},
	}),
	deleteAttachment: linearCommand("deleteAttachment" as never, {
		group: "attachment",
		name: "delete",
		description: "Delete an attachment",
		argument: "id",
		table: linearCliTable("deleteResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
};

export const linearAttachmentCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearAttachmentGeneratedCommands.createAttachment!,
	linearAttachmentGeneratedCommands.updateAttachment!,
	linearAttachmentGeneratedCommands.deleteAttachment!,
];
