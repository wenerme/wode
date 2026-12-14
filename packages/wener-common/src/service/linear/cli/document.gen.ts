// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearDocumentMethodInputs } from '../schema/document.gen';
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
	LinearDocumentMethodInputs,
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

export const linearDocumentGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	listDocuments: linearCommand("listDocuments" as never, {
		group: "document",
		name: "list",
		aliases: ["ls"],
		description: "List documents",
		examples: [
			{ command: "woctl linear document list --limit 20", description: "List recently updated documents." },
		],
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "project", description: "Filter by project ID" },
			{ name: "initiative", description: "Filter by initiative ID" },
			{ name: "issue", description: "Filter by issue ID" },
			{ name: "creator", description: "Filter by creator user ID" },
			{ name: "query", description: "Filter by title substring" },
			{ name: "filter", description: "Linear DocumentFilter JSON or @file" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("documents"),
		async input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _opt_projectId = linearCliReadOptionalString(context.options, "project");
			const _opt_initiativeId = linearCliReadOptionalString(context.options, "initiative");
			const _opt_issueId = linearCliReadOptionalString(context.options, "issue");
			const _opt_creatorId = linearCliReadOptionalString(context.options, "creator");
			const _opt_query = linearCliReadOptionalString(context.options, "query");
			const _raw_filter = linearCliReadOptionalString(context.options, "filter");
			linearParseInput(LinearDocumentMethodInputs.listDocuments, { ..._page, projectId: _opt_projectId, initiativeId: _opt_initiativeId, issueId: _opt_issueId, creatorId: _opt_creatorId, query: _opt_query });
			const _val_filter = _raw_filter === undefined ? undefined : await linearCliJsonObject(context, _raw_filter, "Linear document filter");
			return { ..._page, projectId: _opt_projectId, initiativeId: _opt_initiativeId, issueId: _opt_issueId, creatorId: _opt_creatorId, query: _opt_query, filter: _val_filter } as never;
		},
	}),
	searchDocuments: linearCommand("searchDocuments" as never, {
		group: "document",
		name: "search",
		description: "Search documents by full text",
		argument: "query",
		examples: [
			{ command: "woctl linear document search \"architecture\" --limit 20", description: "Search documents by text." },
		],
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "team", description: "Team ID to boost results" },
			{ name: "include-comments", description: "Search inside document comments", type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("documents"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _arg_term = context.args[0];
			const _opt_teamId = linearCliReadOptionalString(context.options, "team");
			const _opt_includeComments = context.options["include-comments"] === true;
			return { ..._page, term: _arg_term, teamId: _opt_teamId, includeComments: _opt_includeComments } as never;
		},
	}),
	getDocument: linearCommand("getDocument" as never, {
		group: "document",
		name: "get",
		aliases: ["view"],
		description: "Get one document",
		argument: "id",
		table: linearCliTable("document"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	createDocument: linearCommand("createDocument" as never, {
		group: "document",
		name: "create",
		description: "Create a document",
		argument: "title",
		examples: [
			{ command: "woctl linear document create \"Design Doc\" --project PROJECT_ID --content @doc.md --yes", description: "Create a document linked to a project." },
		],
		options: [
			{ name: "content", description: "Markdown content or @file" },
			{ name: "project", description: "Project ID" },
			{ name: "initiative", description: "Initiative ID" },
			{ name: "issue", description: "Issue ID" },
			{ name: "team", description: "Team ID" },
			{ name: "icon", description: "Document icon" },
			{ name: "color", description: "Icon hex color" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("document"),
		async input(context) {
			const _arg_title = context.args[0];
			const _raw_content = linearCliReadOptionalString(context.options, "content");
			const _opt_projectId = linearCliReadOptionalString(context.options, "project");
			const _opt_initiativeId = linearCliReadOptionalString(context.options, "initiative");
			const _opt_issueId = linearCliReadOptionalString(context.options, "issue");
			const _opt_teamId = linearCliReadOptionalString(context.options, "team");
			const _opt_icon = linearCliReadOptionalString(context.options, "icon");
			const _opt_color = linearCliReadOptionalString(context.options, "color");
			linearParseInput(LinearDocumentMethodInputs.createDocument, { title: _arg_title, projectId: _opt_projectId, initiativeId: _opt_initiativeId, issueId: _opt_issueId, teamId: _opt_teamId, icon: _opt_icon, color: _opt_color, content: _raw_content === undefined ? undefined : '' });
			const _val_content = _raw_content === undefined ? undefined : await linearReadText(context, _raw_content, "Linear document content");
			return { title: _arg_title, projectId: _opt_projectId, initiativeId: _opt_initiativeId, issueId: _opt_issueId, teamId: _opt_teamId, icon: _opt_icon, color: _opt_color, content: _val_content } as never;
		},
	}),
	updateDocument: linearCommand("updateDocument" as never, {
		group: "document",
		name: "update",
		description: "Update a document",
		argument: "id",
		options: [
			{ name: "title", description: "Document title" },
			{ name: "content", description: "Markdown content or @file" },
			{ name: "project", description: "Project ID" },
			{ name: "clear-project", description: "Clear project link", type: 'boolean' },
			{ name: "initiative", description: "Initiative ID" },
			{ name: "clear-initiative", description: "Clear initiative link", type: 'boolean' },
			{ name: "issue", description: "Issue ID" },
			{ name: "clear-issue", description: "Clear issue link", type: 'boolean' },
			{ name: "icon", description: "Document icon" },
			{ name: "color", description: "Icon hex color" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("document"),
		async input(context) {
			linearCliAssertNoClearConflict(context.options, "clear-project", "project");
			linearCliAssertNoClearConflict(context.options, "clear-initiative", "initiative");
			linearCliAssertNoClearConflict(context.options, "clear-issue", "issue");
			const _arg_id = context.args[0];
			const _opt_title = linearCliReadOptionalString(context.options, "title");
			const _raw_content = linearCliReadOptionalString(context.options, "content");
			const _opt_projectId = context.options["clear-project"] ? null : linearCliReadOptionalString(context.options, "project");
			const _opt_initiativeId = context.options["clear-initiative"] ? null : linearCliReadOptionalString(context.options, "initiative");
			const _opt_issueId = context.options["clear-issue"] ? null : linearCliReadOptionalString(context.options, "issue");
			const _opt_icon = linearCliReadOptionalString(context.options, "icon");
			const _opt_color = linearCliReadOptionalString(context.options, "color");
			linearParseInput(LinearDocumentMethodInputs.updateDocument, { id: _arg_id, title: _opt_title, projectId: _opt_projectId, initiativeId: _opt_initiativeId, issueId: _opt_issueId, icon: _opt_icon, color: _opt_color, content: _raw_content === undefined ? undefined : '' });
			const _val_content = _raw_content === undefined ? undefined : await linearReadText(context, _raw_content, "Linear document content");
			return { id: _arg_id, title: _opt_title, projectId: _opt_projectId, initiativeId: _opt_initiativeId, issueId: _opt_issueId, icon: _opt_icon, color: _opt_color, content: _val_content } as never;
		},
	}),
	deleteDocument: linearCommand("deleteDocument" as never, {
		group: "document",
		name: "delete",
		description: "Delete a document",
		argument: "id",
		table: linearCliTable("archiveResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
};

export const linearDocumentCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearDocumentGeneratedCommands.listDocuments!,
	linearDocumentGeneratedCommands.searchDocuments!,
	linearDocumentGeneratedCommands.getDocument!,
	linearDocumentGeneratedCommands.createDocument!,
	linearDocumentGeneratedCommands.updateDocument!,
	linearDocumentGeneratedCommands.deleteDocument!,
];
