// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { serviceCliString, serviceCliStrings } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuCliBaseRef, feishuCliBoolChoice, feishuCliFolderRef, feishuCliJsonArray, feishuCliJsonObject } from './spec-runtime';
import { feishuCommand } from './command';
import { feishuArg, feishuEnum, feishuFlag, feishuInteger, feishuOptions, feishuPageInput, feishuRequired, feishuUserIdType } from './input';
import { feishuCliTable } from './output';

export const feishuBaseWriteGeneratedCommands = {
	createBaseApp: feishuCommand('createBaseApp', {
		group: 'base',
		name: 'create',
		description: 'Create a Base (bitable v1) app',
		examples: [
			{ command: 'woctl feishu base create --name "Project Tracker" --yes --json' },
			{ command: 'woctl feishu base create --name "Q4" --folder fldcnXXXX --time-zone Asia/Shanghai --yes' },
		],
		options: [
			{ name: 'name', description: 'Base app name' },
			{ name: 'folder', description: 'Destination Drive folder token or link (default: caller\'s root folder)' },
			{ name: 'time-zone', description: 'IANA time zone, such as Asia/Shanghai' },
		],
		table: feishuCliTable('baseApp'),
		input(context) {
			if (context.args.length > 0) throw new ServiceCliInputError('base create takes options, not positional arguments');
			const name = serviceCliString(context.options, 'name');
			const folderToken = feishuCliFolderRef(context, 'folder');
			const timeZone = serviceCliString(context.options, 'time-zone');
			return { name, folderToken, timeZone };
		},
	}),
	copyBaseApp: feishuCommand('copyBaseApp', {
		group: 'base',
		name: 'copy',
		argument: 'app-token-or-link',
		description: 'Copy a Base (bitable v1) app',
		examples: [
			{ command: 'woctl feishu base copy bascnXXXX --name "Copy" --yes --json' },
			{ command: 'woctl feishu base copy bascnXXXX --without-content --folder fldcnXXXX --yes' },
		],
		options: [
			{ name: 'name', description: 'New Base app name' },
			{ name: 'folder', description: 'Destination Drive folder token or link' },
			{ name: 'without-content', description: 'Copy structure only, without records', type: 'boolean' },
			{ name: 'time-zone', description: 'IANA time zone, such as Asia/Shanghai' },
		],
		table: feishuCliTable('baseApp'),
		input(context) {
			if (context.args.length > 1) throw new ServiceCliInputError('Give one app token or Base link');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const name = serviceCliString(context.options, 'name');
			const folderToken = feishuCliFolderRef(context, 'folder');
			const withoutContent = feishuFlag(context.options, 'without-content');
			const timeZone = serviceCliString(context.options, 'time-zone');
			return { appToken, name, folderToken, withoutContent, timeZone };
		},
	}),
	updateBaseApp: feishuCommand('updateBaseApp', {
		group: 'base',
		name: 'update',
		argument: 'app-token-or-link',
		description: 'Update a Base (bitable v1) app name or advanced permissions',
		examples: [
			{ command: 'woctl feishu base update bascnXXXX --name "Renamed" --yes --confirm-high-risk --json' },
		],
		options: [
			{ name: 'name', description: 'New Base app name' },
			{ name: 'advanced', description: 'Enable (true) or disable (false) advanced permissions' },
		],
		table: feishuCliTable('baseApp'),
		input(context) {
			if (context.args.length > 1) throw new ServiceCliInputError('Give one app token or Base link');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const name = serviceCliString(context.options, 'name');
			const isAdvanced = feishuCliBoolChoice(context.options, 'advanced');
			if (name === undefined && isAdvanced === undefined) throw new ServiceCliInputError('Provide --name or --advanced');
			return { appToken, name, isAdvanced };
		},
	}),
	createBaseTable: feishuCommand('createBaseTable', {
		group: 'base table',
		name: 'create',
		argument: 'app-token-or-link',
		description: 'Create a table in a Base app',
		examples: [
			{ command: 'woctl feishu base table create bascnXXXX --name "Items" --yes --json' },
			{ command: 'woctl feishu base table create bascnXXXX --name "Items" --fields \'[{"field_name":"Title","type":1}]\' --yes' },
		],
		options: [
			{ name: 'name', description: 'Table name' },
			{ name: 'default-view-name', description: 'Name of the default grid view' },
			{ name: 'fields', description: 'Initial fields as JSON array, @file or - for stdin' },
		],
		async input(context) {
			if (context.args.length > 1) throw new ServiceCliInputError('Give one app token or Base link');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const name = feishuRequired(context.options, 'name');
			const defaultViewName = serviceCliString(context.options, 'default-view-name');
			const _raw_fields = serviceCliString(context.options, 'fields');
			const fields = _raw_fields === undefined ? undefined : (await feishuCliJsonArray(context, _raw_fields, 'fields', 262144)) as never;
			return { appToken, name, defaultViewName, fields };
		},
	}),
	renameBaseTable: feishuCommand('renameBaseTable', {
		group: 'base table',
		name: 'rename',
		arguments: '<app-token-or-link> <table-id>',
		description: 'Rename a Base table',
		examples: [
			{ command: 'woctl feishu base table rename bascnXXXX tblXXXX --name "Orders" --yes --json' },
		],
		options: [
			{ name: 'name', description: 'New table name' },
		],
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give an app token or Base link and a table ID');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const tableId = feishuArg(context.args, 1, 'Table ID');
			const name = feishuRequired(context.options, 'name');
			return { appToken, tableId, name };
		},
	}),
	deleteBaseTable: feishuCommand('deleteBaseTable', {
		group: 'base table',
		name: 'delete',
		arguments: '<app-token-or-link> <table-id>',
		description: 'Delete a Base table',
		examples: [
			{ command: 'woctl feishu base table delete bascnXXXX tblXXXX --yes --confirm-high-risk' },
		],
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give an app token or Base link and a table ID');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const tableId = feishuArg(context.args, 1, 'Table ID');
			return { appToken, tableId };
		},
	}),
	createBaseField: feishuCommand('createBaseField', {
		group: 'base field',
		name: 'create',
		arguments: '<app-token-or-link> <table-id>',
		description: 'Create a field in a Base table',
		examples: [
			{ command: 'woctl feishu base field create bascnXXXX tblXXXX --name "Score" --type 2 --yes --json' },
			{ command: 'woctl feishu base field create bascnXXXX tblXXXX --name "Status" --type 3 --property \'{"options":[{"name":"Open"}]}\' --yes' },
		],
		options: [
			{ name: 'name', description: 'Field name' },
			{ name: 'type', description: 'Numeric bitable field type (e.g. 1 text, 2 number, 3 single-select, 5 date, 7 checkbox)' },
			{ name: 'ui-type', description: 'Optional UI display type (e.g. Text, Number, Currency)' },
			{ name: 'property', description: 'Field property JSON object, @file or - for stdin' },
			{ name: 'description', description: 'Field description JSON object (e.g. {"text":"..."}), @file or - for stdin' },
			{ name: 'idempotency-key', description: 'Client token for idempotent creation' },
		],
		table: feishuCliTable('baseField'),
		async input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give an app token or Base link and a table ID');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const tableId = feishuArg(context.args, 1, 'Table ID');
			const fieldName = feishuRequired(context.options, 'name');
			const type = feishuInteger(context.options, 'type', 1, 10000);
			if (type === undefined) throw new ServiceCliInputError('--type is required');
			const uiType = serviceCliString(context.options, 'ui-type');
			const clientToken = serviceCliString(context.options, 'idempotency-key');
			const _raw_property = serviceCliString(context.options, 'property');
			const _raw_description = serviceCliString(context.options, 'description');
			const property = _raw_property === undefined ? undefined : await feishuCliJsonObject(context, _raw_property, 'property', 262144);
			const description = _raw_description === undefined ? undefined : await feishuCliJsonObject(context, _raw_description, 'description', 65536);
			return { appToken, tableId, fieldName, type, uiType, clientToken, property, description };
		},
	}),
	updateBaseField: feishuCommand('updateBaseField', {
		group: 'base field',
		name: 'update',
		arguments: '<app-token-or-link> <table-id> <field-id>',
		description: 'Update a Base table field definition (full PUT)',
		examples: [
			{ command: 'woctl feishu base field update bascnXXXX tblXXXX fldXXXX --name "Total" --type 2 --yes --confirm-high-risk --json' },
		],
		options: [
			{ name: 'name', description: 'Field name' },
			{ name: 'type', description: 'Numeric bitable field type' },
			{ name: 'ui-type', description: 'Optional UI display type' },
			{ name: 'property', description: 'Field property JSON object, @file or - for stdin' },
			{ name: 'description', description: 'Field description JSON object, @file or - for stdin' },
		],
		table: feishuCliTable('baseField'),
		async input(context) {
			if (context.args.length > 3) throw new ServiceCliInputError('Give an app token or Base link, a table ID and a field ID');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const tableId = feishuArg(context.args, 1, 'Table ID');
			const fieldId = feishuArg(context.args, 2, 'Field ID');
			const fieldName = feishuRequired(context.options, 'name');
			const type = feishuInteger(context.options, 'type', 1, 10000);
			if (type === undefined) throw new ServiceCliInputError('--type is required');
			const uiType = serviceCliString(context.options, 'ui-type');
			const _raw_property = serviceCliString(context.options, 'property');
			const _raw_description = serviceCliString(context.options, 'description');
			const property = _raw_property === undefined ? undefined : await feishuCliJsonObject(context, _raw_property, 'property', 262144);
			const description = _raw_description === undefined ? undefined : await feishuCliJsonObject(context, _raw_description, 'description', 65536);
			return { appToken, tableId, fieldId, fieldName, type, uiType, property, description };
		},
	}),
	deleteBaseField: feishuCommand('deleteBaseField', {
		group: 'base field',
		name: 'delete',
		arguments: '<app-token-or-link> <table-id> <field-id>',
		description: 'Delete a Base table field',
		examples: [
			{ command: 'woctl feishu base field delete bascnXXXX tblXXXX fldXXXX --yes --confirm-high-risk' },
		],
		input(context) {
			if (context.args.length > 3) throw new ServiceCliInputError('Give an app token or Base link, a table ID and a field ID');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const tableId = feishuArg(context.args, 1, 'Table ID');
			const fieldId = feishuArg(context.args, 2, 'Field ID');
			return { appToken, tableId, fieldId };
		},
	}),
	listBaseViews: feishuCommand('listBaseViews', {
		pagination: {},
		group: 'base view',
		name: 'list',
		arguments: '<app-token-or-link> <table-id>',
		description: 'List the views of a Base table',
		examples: [
			{ command: 'woctl feishu base view list bascnXXXX tblXXXX --page-all --json' },
		],
		options: [
			feishuOptions.userIdType,
			...feishuOptions.page(100),
		],
		table: feishuCliTable('baseViews'),
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give an app token or Base link and a table ID');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const tableId = feishuArg(context.args, 1, 'Table ID');
			return { appToken, tableId, userIdType: feishuUserIdType(context.options), ...feishuPageInput(context.options, 100) };
		},
	}),
	createBaseView: feishuCommand('createBaseView', {
		group: 'base view',
		name: 'create',
		arguments: '<app-token-or-link> <table-id>',
		description: 'Create a view in a Base table',
		examples: [
			{ command: 'woctl feishu base view create bascnXXXX tblXXXX --name "Kanban" --type kanban --yes --json' },
		],
		options: [
			{ name: 'name', description: 'View name' },
			{ name: 'type', description: 'View type: grid (default), kanban, gallery, gantt or form' },
		],
		table: feishuCliTable('baseView'),
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give an app token or Base link and a table ID');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const tableId = feishuArg(context.args, 1, 'Table ID');
			const viewName = feishuRequired(context.options, 'name');
			const viewType = feishuEnum(context.options, 'type', ['grid', 'kanban', 'gallery', 'gantt', 'form'] as const);
			return { appToken, tableId, viewName, viewType };
		},
	}),
	deleteBaseView: feishuCommand('deleteBaseView', {
		group: 'base view',
		name: 'delete',
		arguments: '<app-token-or-link> <table-id> <view-id>',
		description: 'Delete a Base table view',
		examples: [
			{ command: 'woctl feishu base view delete bascnXXXX tblXXXX vewXXXX --yes --confirm-high-risk' },
		],
		input(context) {
			if (context.args.length > 3) throw new ServiceCliInputError('Give an app token or Base link, a table ID and a view ID');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const tableId = feishuArg(context.args, 1, 'Table ID');
			const viewId = feishuArg(context.args, 2, 'View ID');
			return { appToken, tableId, viewId };
		},
	}),
	batchGetBaseRecords: feishuCommand('batchGetBaseRecords', {
		group: 'base record',
		name: 'get',
		arguments: '<app-token-or-link> <table-id>',
		description: 'Batch get Base records by record ID (up to 100)',
		examples: [
			{ command: 'woctl feishu base record get bascnXXXX tblXXXX --record-id recXXXX --json' },
		],
		options: [
			{ name: 'record-id', description: 'Record ID to fetch; repeat for up to 100 records', repeatable: true },
			{ name: 'with-shared-url', description: 'Include each record\'s share link', type: 'boolean' },
			{ name: 'automatic-fields', description: 'Also return created and modified time and user', type: 'boolean' },
			feishuOptions.userIdType,
		],
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give an app token or Base link and a table ID');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const tableId = feishuArg(context.args, 1, 'Table ID');
			const recordIds = serviceCliStrings(context.options, 'record-id');
			if (!recordIds?.length) throw new ServiceCliInputError('Provide at least one --record-id');
			const withSharedUrl = feishuFlag(context.options, 'with-shared-url');
			const automaticFields = feishuFlag(context.options, 'automatic-fields');
			return { appToken, tableId, recordIds, withSharedUrl, automaticFields, userIdType: feishuUserIdType(context.options) };
		},
	}),
	createBaseRecord: feishuCommand('createBaseRecord', {
		group: 'base record',
		name: 'create',
		arguments: '<app-token-or-link> <table-id>',
		description: 'Create one record in a Base table',
		examples: [
			{ command: 'woctl feishu base record create bascnXXXX tblXXXX --fields \'{"Title":"Alpha"}\' --yes --json' },
		],
		options: [
			{ name: 'fields', description: 'Field values as a JSON object, @file or - for stdin' },
			{ name: 'idempotency-key', description: 'Client token for idempotent creation' },
			{ name: 'ignore-consistency-check', description: 'Skip read/write consistency checks', type: 'boolean' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('baseRecord'),
		async input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give an app token or Base link and a table ID');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const tableId = feishuArg(context.args, 1, 'Table ID');
			const clientToken = serviceCliString(context.options, 'idempotency-key');
			const ignoreConsistencyCheck = feishuFlag(context.options, 'ignore-consistency-check');
			const _raw_fields = serviceCliString(context.options, 'fields');
			if (_raw_fields === undefined) throw new ServiceCliInputError('--fields is required');
			const fields = await feishuCliJsonObject(context, _raw_fields, 'fields', 1048576);
			return { appToken, tableId, clientToken, ignoreConsistencyCheck, fields, userIdType: feishuUserIdType(context.options) };
		},
	}),
	updateBaseRecord: feishuCommand('updateBaseRecord', {
		group: 'base record',
		name: 'update',
		arguments: '<app-token-or-link> <table-id> <record-id>',
		description: 'Update one record in a Base table',
		examples: [
			{ command: 'woctl feishu base record update bascnXXXX tblXXXX recXXXX --fields \'{"Title":"Beta"}\' --yes --json' },
		],
		options: [
			{ name: 'fields', description: 'Field values as a JSON object, @file or - for stdin' },
			{ name: 'ignore-consistency-check', description: 'Skip read/write consistency checks', type: 'boolean' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('baseRecord'),
		async input(context) {
			if (context.args.length > 3) throw new ServiceCliInputError('Give an app token or Base link, a table ID and a record ID');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const tableId = feishuArg(context.args, 1, 'Table ID');
			const recordId = feishuArg(context.args, 2, 'Record ID');
			const ignoreConsistencyCheck = feishuFlag(context.options, 'ignore-consistency-check');
			const _raw_fields = serviceCliString(context.options, 'fields');
			if (_raw_fields === undefined) throw new ServiceCliInputError('--fields is required');
			const fields = await feishuCliJsonObject(context, _raw_fields, 'fields', 1048576);
			return { appToken, tableId, recordId, ignoreConsistencyCheck, fields, userIdType: feishuUserIdType(context.options) };
		},
	}),
	deleteBaseRecord: feishuCommand('deleteBaseRecord', {
		group: 'base record',
		name: 'delete',
		arguments: '<app-token-or-link> <table-id> <record-id>',
		description: 'Delete one record from a Base table',
		examples: [
			{ command: 'woctl feishu base record delete bascnXXXX tblXXXX recXXXX --yes --confirm-high-risk' },
		],
		input(context) {
			if (context.args.length > 3) throw new ServiceCliInputError('Give an app token or Base link, a table ID and a record ID');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const tableId = feishuArg(context.args, 1, 'Table ID');
			const recordId = feishuArg(context.args, 2, 'Record ID');
			return { appToken, tableId, recordId };
		},
	}),
	batchCreateBaseRecords: feishuCommand('batchCreateBaseRecords', {
		group: 'base record',
		name: 'batch-create',
		arguments: '<app-token-or-link> <table-id>',
		description: 'Batch create up to 500 records in a Base table',
		examples: [
			{ command: 'woctl feishu base record batch-create bascnXXXX tblXXXX --records \'[{"fields":{"Title":"One"}}]\' --yes --json' },
		],
		options: [
			{ name: 'records', description: 'Up to 500 records as a JSON array of {"fields":{...}}, @file or - for stdin' },
			{ name: 'idempotency-key', description: 'Client token for idempotent creation' },
			{ name: 'ignore-consistency-check', description: 'Skip read/write consistency checks', type: 'boolean' },
			feishuOptions.userIdType,
		],
		async input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give an app token or Base link and a table ID');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const tableId = feishuArg(context.args, 1, 'Table ID');
			const clientToken = serviceCliString(context.options, 'idempotency-key');
			const ignoreConsistencyCheck = feishuFlag(context.options, 'ignore-consistency-check');
			const _raw_records = serviceCliString(context.options, 'records');
			if (_raw_records === undefined) throw new ServiceCliInputError('--records is required');
			const records = (await feishuCliJsonArray(context, _raw_records, 'records', 4194304)) as never;
			return { appToken, tableId, clientToken, ignoreConsistencyCheck, records, userIdType: feishuUserIdType(context.options) };
		},
	}),
	batchUpdateBaseRecords: feishuCommand('batchUpdateBaseRecords', {
		group: 'base record',
		name: 'batch-update',
		arguments: '<app-token-or-link> <table-id>',
		description: 'Batch update up to 500 records in a Base table',
		examples: [
			{ command: 'woctl feishu base record batch-update bascnXXXX tblXXXX --records \'[{"record_id":"recXXXX","fields":{"Title":"Two"}}]\' --yes --json' },
		],
		options: [
			{ name: 'records', description: 'Up to 500 records as a JSON array of {"record_id":"...","fields":{...}}, @file or - for stdin' },
			{ name: 'ignore-consistency-check', description: 'Skip read/write consistency checks', type: 'boolean' },
			feishuOptions.userIdType,
		],
		async input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give an app token or Base link and a table ID');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const tableId = feishuArg(context.args, 1, 'Table ID');
			const ignoreConsistencyCheck = feishuFlag(context.options, 'ignore-consistency-check');
			const _raw_records = serviceCliString(context.options, 'records');
			if (_raw_records === undefined) throw new ServiceCliInputError('--records is required');
			const records = (await feishuCliJsonArray(context, _raw_records, 'records', 4194304)) as never;
			return { appToken, tableId, ignoreConsistencyCheck, records, userIdType: feishuUserIdType(context.options) };
		},
	}),
	batchDeleteBaseRecords: feishuCommand('batchDeleteBaseRecords', {
		group: 'base record',
		name: 'batch-delete',
		arguments: '<app-token-or-link> <table-id>',
		description: 'Batch delete up to 500 records from a Base table',
		examples: [
			{ command: 'woctl feishu base record batch-delete bascnXXXX tblXXXX --record-id rec1 --record-id rec2 --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'record-id', description: 'Record ID to delete; repeat for up to 500 records', repeatable: true },
		],
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give an app token or Base link and a table ID');
			const appToken = feishuCliBaseRef(context, feishuArg(context.args, 0, 'App token'), 'App token');
			const tableId = feishuArg(context.args, 1, 'Table ID');
			const records = serviceCliStrings(context.options, 'record-id');
			if (!records?.length) throw new ServiceCliInputError('Provide at least one --record-id');
			return { appToken, tableId, records };
		},
	}),
};

export const feishuBaseWriteCommands = [
	feishuBaseWriteGeneratedCommands.createBaseApp,
	feishuBaseWriteGeneratedCommands.copyBaseApp,
	feishuBaseWriteGeneratedCommands.updateBaseApp,
	feishuBaseWriteGeneratedCommands.createBaseTable,
	feishuBaseWriteGeneratedCommands.renameBaseTable,
	feishuBaseWriteGeneratedCommands.deleteBaseTable,
	feishuBaseWriteGeneratedCommands.createBaseField,
	feishuBaseWriteGeneratedCommands.updateBaseField,
	feishuBaseWriteGeneratedCommands.deleteBaseField,
	feishuBaseWriteGeneratedCommands.listBaseViews,
	feishuBaseWriteGeneratedCommands.createBaseView,
	feishuBaseWriteGeneratedCommands.deleteBaseView,
	feishuBaseWriteGeneratedCommands.batchGetBaseRecords,
	feishuBaseWriteGeneratedCommands.createBaseRecord,
	feishuBaseWriteGeneratedCommands.updateBaseRecord,
	feishuBaseWriteGeneratedCommands.deleteBaseRecord,
	feishuBaseWriteGeneratedCommands.batchCreateBaseRecords,
	feishuBaseWriteGeneratedCommands.batchUpdateBaseRecords,
	feishuBaseWriteGeneratedCommands.batchDeleteBaseRecords,
];
