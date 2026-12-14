import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import type { LinearServiceClient } from '../client';
import { inferLinearContentType, LINEAR_ATTACHMENT_MAX_BYTES, uploadIssueAttachment } from '../flows/attachment';
import { parseLinearIssueRef } from '../flows/resolve';
import { linearConfirmOptions, linearDryRunOption, linearGateRisk, linearLocalPreviewInvoke } from './command';
import { linearCliTable } from './output';
import { linearCliReadOptionalString } from './spec-runtime';

function extractBasename(filePath: string): string {
	const cleaned = filePath.replace(/\\/gu, '/').replace(/\/+$/u, '');
	const slash = cleaned.lastIndexOf('/');
	const base = slash >= 0 ? cleaned.slice(slash + 1) : cleaned;
	if (!base || base === '.' || base === '..') {
		throw new ServiceCliInputError('Attachment file path must point to a named file');
	}
	return base;
}

const ATTACH_OPTIONS: readonly ServiceCliOption[] = [
	{ name: 'title', description: 'Attachment display title (defaults to filename)' },
	{ name: 'subtitle', description: 'Attachment subtitle' },
	{ name: 'content-type', description: 'Override MIME content type (defaults to extension inference)' },
	{ name: 'public', description: 'Make uploaded asset publicly accessible', type: 'boolean' },
	...linearConfirmOptions('write'),
	linearDryRunOption,
];

/**
 * CLI command `woctl linear issue attach <issue> <file> [--title --subtitle]`.
 * - Enforces write gate (`readOnly: false` + `--yes`) before touching the filesystem or credentials.
 * - Live upload reads bytes via the host `readBytes` port (capped at 20 MiB).
 * - `--dry-run` measures size via `openBytes` without reading file content, credentials, or HTTP.
 */
export const linearIssueAttachCliCommand: ServiceCliOperation<LinearServiceClient> = {
	group: 'issue',
	name: 'attach',
	description: 'Upload a local file (up to 20 MiB) and attach it to a Linear issue',
	arguments: '<issue> <file>',
	examples: [
		{
			command: 'woctl linear issue attach ENG-123 ./screenshot.png --title "Error dialog" --yes',
			description: 'Upload a local file and link it as an issue attachment.',
		},
		{
			command: 'woctl linear issue attach ENG-123 ./report.pdf --dry-run --json',
			description: 'Preview the upload and bind requests without reading file bytes or calling the network.',
		},
	],
	mutating: true,
	supportsDryRun: true,
	localOptions: ['dry-run'],
	options: ATTACH_OPTIONS,
	table: linearCliTable('attachment'),
	async prepare(context) {
		const dryRun = context.options['dry-run'] === true;
		if (!dryRun) {
			linearGateRisk(context, { risk: 'write' }, 'issue attach');
		}

		const rawIssue = context.args[0]?.trim() ?? '';
		if (!rawIssue) throw new ServiceCliInputError('Issue ID or identifier is required');
		let issueId: string;
		try {
			issueId = parseLinearIssueRef(rawIssue).value;
		} catch (error) {
			throw new ServiceCliInputError(error instanceof Error ? error.message : 'Invalid issue reference');
		}

		const rawFile = context.args[1]?.trim() ?? '';
		if (!rawFile) throw new ServiceCliInputError('Attachment file path is required');
		if (rawFile === '-') {
			throw new ServiceCliInputError('Linear issue attach requires a local file path, not stdin (-)');
		}

		const plainPath = rawFile.startsWith('@') ? rawFile.slice(1) : rawFile;
		if (!plainPath) throw new ServiceCliInputError('Attachment file path is required');
		const atPath = `@${plainPath}`;
		const filename = extractBasename(plainPath);

		const title = linearCliReadOptionalString(context.options, 'title')?.trim() || undefined;
		const subtitle = linearCliReadOptionalString(context.options, 'subtitle')?.trim() || undefined;
		const explicitType = linearCliReadOptionalString(context.options, 'content-type')?.trim() || undefined;
		const contentType = explicitType ?? inferLinearContentType(filename);
		const makePublic = context.options.public === true ? true : undefined;

		if (dryRun) {
			if (!context.openBytes) {
				throw new ServiceCliInputError(
					'Linear issue attach --dry-run requires ranged file input (openBytes) to measure file size without reading content',
				);
			}
			const opened = await context.openBytes(atPath, { label: 'Linear attachment file' });
			let size: number;
			try {
				size = opened.size;
			} finally {
				await opened.close();
			}
			if (!Number.isSafeInteger(size) || size < 1) {
				throw new ServiceCliInputError('Linear attachment file must not be empty');
			}
			if (size > LINEAR_ATTACHMENT_MAX_BYTES) {
				throw new ServiceCliInputError(
					`Linear attachment exceeds maximum size of ${LINEAR_ATTACHMENT_MAX_BYTES} bytes`,
				);
			}
			return linearLocalPreviewInvoke((service, callOptions) =>
				uploadIssueAttachment(
					service,
					{
						dryRun: true,
						issueId,
						filename,
						contentType,
						size,
						...(title !== undefined ? { title } : {}),
						...(subtitle !== undefined ? { subtitle } : {}),
						...(makePublic !== undefined ? { makePublic } : {}),
					},
					callOptions,
				),
			);
		}

		if (!context.readBytes) {
			throw new ServiceCliInputError(
				'Linear issue attach requires binary file input (readBytes), which this host does not support',
			);
		}
		const bytes = await context.readBytes(atPath, {
			label: 'Linear attachment file',
			maxBytes: LINEAR_ATTACHMENT_MAX_BYTES,
		});
		if (bytes.byteLength < 1) {
			throw new ServiceCliInputError('Linear attachment file must not be empty');
		}
		if (bytes.byteLength > LINEAR_ATTACHMENT_MAX_BYTES) {
			throw new ServiceCliInputError(`Linear attachment exceeds maximum size of ${LINEAR_ATTACHMENT_MAX_BYTES} bytes`);
		}

		return (client, { signal }) =>
			uploadIssueAttachment(
				client,
				{
					issueId,
					filename,
					contentType,
					bytes,
					...(title !== undefined ? { title } : {}),
					...(subtitle !== undefined ? { subtitle } : {}),
					...(makePublic !== undefined ? { makePublic } : {}),
				},
				{ signal },
			);
	},
};
