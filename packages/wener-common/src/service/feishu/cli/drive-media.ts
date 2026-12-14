import * as s from '../schema';
import { encodeFeishuBase64 } from '../transport';
import { feishuCommand } from './command';
import { feishuArg, feishuDownloadOptions, feishuDownloadTarget, feishuInteger } from './input';
import { feishuCliTable } from './output';

/** `drive export-download`: the file an export task produced, to `--out` or as Base64 with `--json`. */
export const feishuDriveExportDownloadCommand = feishuCommand('downloadDriveExport', {
	group: 'drive',
	name: 'export-download',
	output: 'fixed',
	argument: 'file-token',
	description: 'Download the file of a finished export task (its file_token) to --out, or return Base64 with --json',
	examples: [
		{ command: 'woctl feishu drive export-download box_xxx --out ./report.pdf' },
		{ command: 'woctl feishu drive export-download box_xxx --json' },
	],
	options: feishuDownloadOptions,
	requires: [{ when: ['out'], ports: ['writeBytes'], writePolicies: ['refuse'] }],
	table: feishuCliTable('resource'),
	input(context) {
		feishuDownloadTarget(context);
		return {
			fileToken: feishuArg(context.args, 0, 'File token'),
			maxBytes: feishuInteger(context.options, 'max-bytes', 1, s.FEISHU_MAX_RESOURCE_BYTES),
		};
	},
	run(context) {
		const out = feishuDownloadTarget(context);
		return async (client, input, { signal }) => {
			const { data, contentType, filename } = await client.downloadDriveExport(input, { signal });
			const metadata = { fileToken: input.fileToken, byteLength: data.byteLength, contentType, filename };
			if (out === undefined) return { ...metadata, contentBase64: encodeFeishuBase64(data) };
			signal?.throwIfAborted();
			await context.writeBytes!(out, data, { existing: 'refuse', signal });
			return { ...metadata, path: out };
		};
	},
});
