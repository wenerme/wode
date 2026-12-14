// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import type { FeishuHandlers } from './types';

export const feishuBaseWriteHandlers: FeishuHandlers<'createBaseApp' | 'copyBaseApp' | 'updateBaseApp' | 'createBaseTable' | 'renameBaseTable' | 'deleteBaseTable' | 'createBaseField' | 'updateBaseField' | 'deleteBaseField' | 'listBaseViews' | 'createBaseView' | 'deleteBaseView' | 'batchGetBaseRecords' | 'createBaseRecord' | 'updateBaseRecord' | 'deleteBaseRecord' | 'batchCreateBaseRecords' | 'batchUpdateBaseRecords' | 'batchDeleteBaseRecords'> = {
	createBaseApp(client, input, { call }) {
		const body = {
			...(input.name === undefined ? {} : { name: input.name }),
			...(input.folderToken === undefined ? {} : { folder_token: input.folderToken }),
			...(input.timeZone === undefined ? {} : { time_zone: input.timeZone }),
		};
		return client.baseWrite.createBaseApp({ body }, call);
	},
	copyBaseApp(client, input, { call }) {
		const body = {
			...(input.name === undefined ? {} : { name: input.name }),
			...(input.folderToken === undefined ? {} : { folder_token: input.folderToken }),
			...(input.withoutContent === undefined ? {} : { without_content: input.withoutContent }),
			...(input.timeZone === undefined ? {} : { time_zone: input.timeZone }),
		};
		return client.baseWrite.copyBaseApp({ appToken: input.appToken, body }, call);
	},
	updateBaseApp(client, input, { call }) {
		const body = {
			...(input.name === undefined ? {} : { name: input.name }),
			...(input.isAdvanced === undefined ? {} : { is_advanced: input.isAdvanced }),
		};
		return client.baseWrite.updateBaseApp({ appToken: input.appToken, body }, call);
	},
	createBaseTable(client, input, { call }) {
		const _obj0 = {
			...(input.name === undefined ? {} : { name: input.name }),
			...(input.defaultViewName === undefined ? {} : { default_view_name: input.defaultViewName }),
			...(input.fields === undefined ? {} : { fields: input.fields }),
		};
		const body = {
			table: _obj0,
		};
		return client.baseWrite.createBaseTable({ appToken: input.appToken, body }, call);
	},
	renameBaseTable(client, input, { call }) {
		const body = {
			...(input.name === undefined ? {} : { name: input.name }),
		};
		return client.baseWrite.renameBaseTable({ appToken: input.appToken, tableId: input.tableId, body }, call);
	},
	deleteBaseTable: (client, input, { call }) => client.baseWrite.deleteBaseTable({ appToken: input.appToken, tableId: input.tableId }, call),
	createBaseField(client, input, { call }) {
		const body = {
			...(input.fieldName === undefined ? {} : { field_name: input.fieldName }),
			...(input.type === undefined ? {} : { type: input.type }),
			...(input.uiType === undefined ? {} : { ui_type: input.uiType }),
			...(input.property === undefined ? {} : { property: input.property }),
			...(input.description === undefined ? {} : { description: input.description }),
		};
		return client.baseWrite.createBaseField({ appToken: input.appToken, tableId: input.tableId, clientToken: input.clientToken, body }, call);
	},
	updateBaseField(client, input, { call }) {
		const body = {
			...(input.fieldName === undefined ? {} : { field_name: input.fieldName }),
			...(input.type === undefined ? {} : { type: input.type }),
			...(input.uiType === undefined ? {} : { ui_type: input.uiType }),
			...(input.property === undefined ? {} : { property: input.property }),
			...(input.description === undefined ? {} : { description: input.description }),
		};
		return client.baseWrite.updateBaseField({ appToken: input.appToken, tableId: input.tableId, fieldId: input.fieldId, body }, call);
	},
	deleteBaseField: (client, input, { call }) => client.baseWrite.deleteBaseField({ appToken: input.appToken, tableId: input.tableId, fieldId: input.fieldId }, call),
	listBaseViews: (client, input, { call }) => client.baseWrite.listBaseViews({ appToken: input.appToken, tableId: input.tableId, pageSize: input.pageSize, pageToken: input.pageToken, userIdType: input.userIdType }, call),
	createBaseView(client, input, { call }) {
		const body = {
			...(input.viewName === undefined ? {} : { view_name: input.viewName }),
			...(input.viewType === undefined ? {} : { view_type: input.viewType }),
		};
		return client.baseWrite.createBaseView({ appToken: input.appToken, tableId: input.tableId, body }, call);
	},
	deleteBaseView: (client, input, { call }) => client.baseWrite.deleteBaseView({ appToken: input.appToken, tableId: input.tableId, viewId: input.viewId }, call),
	batchGetBaseRecords(client, input, { call }) {
		const body = {
			...(input.recordIds === undefined ? {} : { record_ids: input.recordIds }),
			...(input.userIdType === undefined ? {} : { user_id_type: input.userIdType }),
			...(input.withSharedUrl === undefined ? {} : { with_shared_url: input.withSharedUrl }),
			...(input.automaticFields === undefined ? {} : { automatic_fields: input.automaticFields }),
		};
		return client.baseWrite.batchGetBaseRecords({ appToken: input.appToken, tableId: input.tableId, body }, call);
	},
	createBaseRecord(client, input, { call }) {
		const body = {
			...(input.fields === undefined ? {} : { fields: input.fields }),
		};
		return client.baseWrite.createBaseRecord({ appToken: input.appToken, tableId: input.tableId, userIdType: input.userIdType, clientToken: input.clientToken, ignoreConsistencyCheck: input.ignoreConsistencyCheck, body }, call);
	},
	updateBaseRecord(client, input, { call }) {
		const body = {
			...(input.fields === undefined ? {} : { fields: input.fields }),
		};
		return client.baseWrite.updateBaseRecord({ appToken: input.appToken, tableId: input.tableId, recordId: input.recordId, userIdType: input.userIdType, ignoreConsistencyCheck: input.ignoreConsistencyCheck, body }, call);
	},
	deleteBaseRecord: (client, input, { call }) => client.baseWrite.deleteBaseRecord({ appToken: input.appToken, tableId: input.tableId, recordId: input.recordId }, call),
	batchCreateBaseRecords(client, input, { call }) {
		const body = {
			...(input.records === undefined ? {} : { records: input.records }),
		};
		return client.baseWrite.batchCreateBaseRecords({ appToken: input.appToken, tableId: input.tableId, userIdType: input.userIdType, clientToken: input.clientToken, ignoreConsistencyCheck: input.ignoreConsistencyCheck, body }, call);
	},
	batchUpdateBaseRecords(client, input, { call }) {
		const body = {
			...(input.records === undefined ? {} : { records: input.records }),
		};
		return client.baseWrite.batchUpdateBaseRecords({ appToken: input.appToken, tableId: input.tableId, userIdType: input.userIdType, ignoreConsistencyCheck: input.ignoreConsistencyCheck, body }, call);
	},
	batchDeleteBaseRecords(client, input, { call }) {
		const body = {
			...(input.records === undefined ? {} : { records: input.records }),
		};
		return client.baseWrite.batchDeleteBaseRecords({ appToken: input.appToken, tableId: input.tableId, body }, call);
	},
};
