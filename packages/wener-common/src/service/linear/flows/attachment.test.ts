import { LinearServiceErrorCodes } from '@wener/client/linear';
import { describe, expect, test, vi } from 'vitest';
import { createLinearCliFixture } from '../cli/helper.fixture';
import { attachment } from '../linear.fixture';
import {
	inferLinearContentType,
	LINEAR_ATTACHMENT_MAX_BYTES,
	LinearAttachmentBindError,
	type LinearAttachmentUploadService,
	uploadIssueAttachment,
	validateLinearUploadUrl,
} from './attachment';

function mockUploadService(overrides: Partial<LinearAttachmentUploadService> = {}) {
	const requestFileUpload = vi.fn(async () => ({
		filename: 'report.pdf',
		contentType: 'application/pdf',
		size: 5,
		uploadUrl: 'https://linear-uploads.storage.googleapis.com/upload/object-1?signature=abc',
		assetUrl: 'https://uploads.linear.app/ws/object-1/report.pdf',
		headers: [
			{ key: 'x-goog-meta-upload', value: 'yes' },
			{ key: 'authorization', value: 'Bearer should-be-stripped' },
			{ key: 'cookie', value: 'session=should-be-stripped' },
		],
	}));
	const createAttachment = vi.fn(async () => ({
		...attachment,
		title: 'Q1 Report',
		url: 'https://uploads.linear.app/ws/object-1/report.pdf',
	}));
	const service: LinearAttachmentUploadService = {
		readOnly: false,
		requestFileUpload: requestFileUpload as never,
		createAttachment: createAttachment as never,
		...overrides,
	};
	return { service, requestFileUpload, createAttachment };
}

describe('Linear attachment upload flow (P2-a)', () => {
	test('validates upload URLs strictly against SSRF (protocol, userinfo, custom port, domain allowlist)', () => {
		expect(validateLinearUploadUrl('https://uploads.linear.app/path/file').hostname).toBe('uploads.linear.app');
		expect(validateLinearUploadUrl('https://storage.googleapis.com/bucket/key').hostname).toBe(
			'storage.googleapis.com',
		);
		expect(validateLinearUploadUrl('https://linear-uploads.storage.googleapis.com/bucket/key').hostname).toBe(
			'linear-uploads.storage.googleapis.com',
		);

		for (const badUrl of [
			'not-a-url',
			'http://uploads.linear.app/file',
			'http://storage.googleapis.com/bucket/key',
			'file:///etc/passwd',
			'https://user:pass@uploads.linear.app/file',
			'https://user@storage.googleapis.com/bucket/key',
			'https://uploads.linear.app:8443/file',
			'https://evil.example.com/upload',
			'https://evilstorage.googleapis.com/bucket/key',
			'https://storage.googleapis.com.evil.com/bucket/key',
			'https://127.0.0.1/upload',
			'https://169.254.169.254/latest/meta-data/',
			'https://[::1]/upload',
			'https://localhost/upload',
		]) {
			expect(() => validateLinearUploadUrl(badUrl), badUrl).toThrow(/Linear upload URL/);
		}
	});

	test('infers MIME content types safely in browser environments', () => {
		expect(inferLinearContentType('shot.PNG')).toBe('image/png');
		expect(inferLinearContentType('report.pdf')).toBe('application/pdf');
		expect(inferLinearContentType('notes.md')).toBe('text/markdown; charset=utf-8');
		expect(inferLinearContentType('archive.unknown')).toBe('application/octet-stream');
		expect(inferLinearContentType('README')).toBe('application/octet-stream');
	});

	test('executes 3-step upload with redirect:error, strips auth headers, and never sends Linear API keys to storage', async () => {
		const { service, requestFileUpload, createAttachment } = mockUploadService();
		const uploadFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
			expect(init?.method).toBe('PUT');
			expect(init?.redirect).toBe('error');
			const headers = new Headers(init?.headers);
			expect(headers.get('x-goog-meta-upload')).toBe('yes');
			expect(headers.get('content-type')).toBe('application/pdf');
			expect(headers.get('authorization')).toBeNull();
			expect(headers.get('cookie')).toBeNull();
			return new Response('', { status: 200 });
		});

		const bytes = new Uint8Array([1, 2, 3, 4, 5]);
		const result = await uploadIssueAttachment(
			service,
			{
				issueId: 'ENG-123',
				filename: 'report.pdf',
				title: 'Q1 Report',
				subtitle: 'Final',
				bytes,
			},
			{ uploadFetch },
		);

		expect(requestFileUpload).toHaveBeenCalledWith(
			{ contentType: 'application/pdf', filename: 'report.pdf', size: 5 },
			{ signal: undefined },
		);
		expect(uploadFetch).toHaveBeenCalledTimes(1);
		expect(createAttachment).toHaveBeenCalledWith(
			{
				issueId: 'ENG-123',
				url: 'https://uploads.linear.app/ws/object-1/report.pdf',
				title: 'Q1 Report',
				subtitle: 'Final',
			},
			{ signal: undefined },
		);
		expect(result).toMatchObject({
			assetUrl: 'https://uploads.linear.app/ws/object-1/report.pdf',
			filename: 'report.pdf',
			contentType: 'application/pdf',
			size: 5,
		});
	});

	test('surfaces assetUrl in LinearAttachmentBindError when step 2 succeeds and step 3 fails', async () => {
		const { service } = mockUploadService({
			createAttachment: vi.fn(async () => {
				throw new Error('Issue permission denied');
			}) as never,
		});
		const uploadFetch = vi.fn(async () => new Response('', { status: 200 }));

		const error = await uploadIssueAttachment(
			service,
			{ issueId: 'ENG-123', filename: 'report.pdf', bytes: new Uint8Array([1, 2, 3]) },
			{ uploadFetch },
		).catch((err: unknown) => err);

		expect(error).toBeInstanceOf(LinearAttachmentBindError);
		expect((error as LinearAttachmentBindError).assetUrl).toBe('https://uploads.linear.app/ws/object-1/report.pdf');
		expect((error as Error).message).toContain('https://uploads.linear.app/ws/object-1/report.pdf');
		expect(uploadFetch).toHaveBeenCalledTimes(1);
	});

	test('rejects read-only service, empty files, oversized files (>20 MiB), and SSRF uploadUrl before PUT', async () => {
		const uploadFetch = vi.fn(async () => new Response('', { status: 200 }));

		const ro = mockUploadService({ readOnly: true });
		await expect(
			uploadIssueAttachment(
				ro.service,
				{ issueId: 'ENG-1', filename: 'a.txt', bytes: new Uint8Array([65]) },
				{ uploadFetch },
			),
		).rejects.toMatchObject({ code: LinearServiceErrorCodes.ReadOnly });
		expect(ro.requestFileUpload).not.toHaveBeenCalled();

		const normal = mockUploadService();
		await expect(
			uploadIssueAttachment(
				normal.service,
				{ issueId: 'ENG-1', filename: 'empty.txt', bytes: new Uint8Array(0) },
				{ uploadFetch },
			),
		).rejects.toMatchObject({ code: LinearServiceErrorCodes.ValidationFailed });

		await expect(
			uploadIssueAttachment(
				normal.service,
				{ issueId: 'ENG-1', filename: 'huge.bin', bytes: new Uint8Array(LINEAR_ATTACHMENT_MAX_BYTES + 1) },
				{ uploadFetch },
			),
		).rejects.toMatchObject({ code: LinearServiceErrorCodes.ValidationFailed });

		const ssrf = mockUploadService({
			requestFileUpload: vi.fn(async () => ({
				filename: 'a.txt',
				contentType: 'text/plain',
				size: 1,
				uploadUrl: 'http://169.254.169.254/latest/meta-data',
				assetUrl: 'https://uploads.linear.app/a.txt',
				headers: [],
			})) as never,
		});
		await expect(
			uploadIssueAttachment(
				ssrf.service,
				{ issueId: 'ENG-1', filename: 'a.txt', bytes: new Uint8Array([65]) },
				{ uploadFetch },
			),
		).rejects.toMatchObject({ code: LinearServiceErrorCodes.ValidationFailed });
		expect(uploadFetch).not.toHaveBeenCalled();
	});

	test('CLI issue attach enforces write gate before reading files and measures size only on --dry-run', async () => {
		// Gate fires before reading file bytes or touching client.
		const gated = createLinearCliFixture({ readOnly: false, files: { 'shot.png': new Uint8Array([1, 2, 3, 4]) } });
		await expect(
			gated.cli.execute(['linear', 'issue', 'attach', 'ENG-123', 'shot.png'], gated.context),
		).rejects.toThrow('--yes');
		expect(gated.readBytes).not.toHaveBeenCalled();
		expect(gated.openBytes).not.toHaveBeenCalled();
		expect(gated.createClient).not.toHaveBeenCalled();

		// Read-only service blocks live attach before reading bytes.
		const ro = createLinearCliFixture({ readOnly: true, files: { 'shot.png': new Uint8Array([1, 2, 3, 4]) } });
		await expect(
			ro.cli.execute(['linear', 'issue', 'attach', 'ENG-123', 'shot.png', '--yes'], ro.context),
		).rejects.toThrow('read-only');
		expect(ro.readBytes).not.toHaveBeenCalled();

		// --dry-run uses openBytes to measure size without calling readBytes, openBytes.read(), or createClient.
		const dry = createLinearCliFixture({ readOnly: true, files: { 'shot.png': new Uint8Array([1, 2, 3, 4]) } });
		await dry.cli.execute(
			['linear', 'issue', 'attach', 'ENG-123', 'shot.png', '--title', 'Screenshot', '--dry-run'],
			dry.context,
		);
		expect(dry.openBytes).toHaveBeenCalledTimes(1);
		const openedSource = await dry.openBytes.mock.results[0]!.value;
		expect(openedSource.read).not.toHaveBeenCalled();
		expect(openedSource.close).toHaveBeenCalledTimes(1);
		expect(dry.readBytes).not.toHaveBeenCalled();
		expect(dry.createClient).not.toHaveBeenCalled();
		const preview = dry.emit.mock.calls[0]?.[0] as Record<string, unknown>;
		expect(preview).toMatchObject({
			dryRun: true,
			operation: 'uploadIssueAttachment',
			risk: 'write',
			size: 4,
			contentType: 'image/png',
		});
		expect(JSON.stringify(preview)).not.toContain('Screenshot');
		expect(JSON.stringify(preview)).not.toContain('shot.png');
	});
});
