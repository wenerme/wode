// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearLabelMethodInputs } from '../schema/label.gen';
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
	LinearLabelMethodInputs,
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

export const linearLabelGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	getLabel: linearCommand("getLabel" as never, {
		group: "label",
		name: "get",
		aliases: ["view"],
		description: "Get one issue label",
		argument: "id",
		table: linearCliTable("label"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	createLabel: linearCommand("createLabel" as never, {
		group: "label",
		name: "create",
		description: "Create an issue label",
		argument: "name",
		options: [
			{ name: "team", description: "Team ID (omit for workspace label)" },
			{ name: "color", description: "HEX color (e.g. #eb5757)" },
			{ name: "description", description: "Label description or @file" },
			{ name: "parent", description: "Parent label group ID" },
			{ name: "group", description: "Create as a label group", type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("label"),
		async input(context) {
			const _arg_name = context.args[0];
			const _opt_teamId = linearCliReadOptionalString(context.options, "team");
			const _opt_color = linearCliReadOptionalString(context.options, "color");
			const _raw_description = linearCliReadOptionalString(context.options, "description");
			const _opt_parentId = linearCliReadOptionalString(context.options, "parent");
			const _opt_isGroup = context.options["group"] === true;
			linearParseInput(LinearLabelMethodInputs.createLabel, { name: _arg_name, teamId: _opt_teamId, color: _opt_color, parentId: _opt_parentId, isGroup: _opt_isGroup, description: _raw_description === undefined ? undefined : '' });
			const _val_description = _raw_description === undefined ? undefined : await linearReadText(context, _raw_description, "Linear label description");
			return { name: _arg_name, teamId: _opt_teamId, color: _opt_color, parentId: _opt_parentId, isGroup: _opt_isGroup, description: _val_description } as never;
		},
	}),
	updateLabel: linearCommand("updateLabel" as never, {
		group: "label",
		name: "update",
		description: "Update an issue label",
		argument: "id",
		options: [
			{ name: "name", description: "Label name" },
			{ name: "color", description: "HEX color (e.g. #eb5757)" },
			{ name: "description", description: "Label description or @file" },
			{ name: "parent", description: "Parent label group ID" },
			{ name: "clear-parent", description: "Clear parent label group", type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("label"),
		async input(context) {
			linearCliAssertNoClearConflict(context.options, "clear-parent", "parent");
			const _arg_id = context.args[0];
			const _opt_name = linearCliReadOptionalString(context.options, "name");
			const _opt_color = linearCliReadOptionalString(context.options, "color");
			const _raw_description = linearCliReadOptionalString(context.options, "description");
			const _opt_parentId = context.options["clear-parent"] ? null : linearCliReadOptionalString(context.options, "parent");
			linearParseInput(LinearLabelMethodInputs.updateLabel, { id: _arg_id, name: _opt_name, color: _opt_color, parentId: _opt_parentId, description: _raw_description === undefined ? undefined : '' });
			const _val_description = _raw_description === undefined ? undefined : await linearReadText(context, _raw_description, "Linear label description");
			return { id: _arg_id, name: _opt_name, color: _opt_color, parentId: _opt_parentId, description: _val_description } as never;
		},
	}),
	deleteLabel: linearCommand("deleteLabel" as never, {
		group: "label",
		name: "delete",
		description: "Delete an issue label",
		argument: "id",
		table: linearCliTable("deleteResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
};

export const linearLabelCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearLabelGeneratedCommands.getLabel!,
	linearLabelGeneratedCommands.createLabel!,
	linearLabelGeneratedCommands.updateLabel!,
	linearLabelGeneratedCommands.deleteLabel!,
];
