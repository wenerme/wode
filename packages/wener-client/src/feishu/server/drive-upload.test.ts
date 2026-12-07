import { describe, expect, it } from 'vitest';
import { fixture, ok } from './client.fixture';
import { feishuAdler32 } from './drive';
import { FEISHU_DRIVE_UPLOAD_BLOCK } from './types';

const MIB = 1024 * 1024;

async function form(init: RequestInit) {
	const body = init.body as FormData;
	const entries: Record<string, unknown> = {};
	for (const [key, value] of body.entries() as Iterable<[string, unknown]>)
		entries[key] = value instanceof Blob ? [...new Uint8Array(await value.arrayBuffer())] : value;
	return entries;
}

describe('FeishuDriveApi multipart upload', () => {
	it('prepares, sends each block as a multipart part and finishes with the documented bodies', async () => {
		const seen: unknown[] = [];
		const { client } = fixture({
			'POST drive/v1/files/upload_prepare': (_, init) => {
				seen.push(JSON.parse(String(init.body)));
				return ok({ upload_id: 'up_1', block_size: FEISHU_DRIVE_UPLOAD_BLOCK, block_num: 6 });
			},
			'POST drive/v1/files/upload_part': async (_, init) => {
				seen.push(await form(init));
				return ok({});
			},
			'POST drive/v1/files/upload_finish': (_, init) => {
				seen.push(JSON.parse(String(init.body)));
				return ok({ file_token: 'box_1', version: 'v1' });
			},
		});
		await expect(
			client.drive.prepareUpload({ folderToken: 'fld_1', fileName: 'a.bin', size: 21 * MIB }),
		).resolves.toEqual({
			upload_id: 'up_1',
			block_size: FEISHU_DRIVE_UPLOAD_BLOCK,
			block_num: 6,
		});
		await client.drive.uploadPart({ uploadId: 'up_1', seq: 5, file: new Uint8Array([1, 2, 3]), checksum: '1234' });
		await expect(client.drive.finishUpload({ uploadId: 'up_1', blockNum: 6 })).resolves.toMatchObject({
			file_token: 'box_1',
		});
		expect(seen).toEqual([
			{ file_name: 'a.bin', parent_type: 'explorer', parent_node: 'fld_1', size: 21 * MIB },
			{ upload_id: 'up_1', seq: '5', size: '3', checksum: '1234', file: [1, 2, 3] },
			{ upload_id: 'up_1', block_num: 6 },
		]);
	});

	it.each([
		[{ upload_id: '', block_size: FEISHU_DRIVE_UPLOAD_BLOCK, block_num: 2 }],
		[{ upload_id: 'up', block_size: 0, block_num: 2 }],
		[{ upload_id: 'up', block_size: FEISHU_DRIVE_UPLOAD_BLOCK * 2, block_num: 1 }],
		[{ upload_id: 'up', block_size: FEISHU_DRIVE_UPLOAD_BLOCK, block_num: 3 }],
		[{ upload_id: 'up', block_size: FEISHU_DRIVE_UPLOAD_BLOCK, block_num: 1.5 }],
	])('refuses a block plan that does not cover the file: %j', async (plan) => {
		const { client } = fixture({ 'POST drive/v1/files/upload_prepare': () => ok(plan) });
		await expect(client.drive.prepareUpload({ folderToken: 'f', fileName: 'a', size: 5 * MIB })).rejects.toThrow(
			'response is invalid',
		);
	});

	it('bounds sizes, parts and IDs before any request, and stops on cancellation', async () => {
		const { client, fetch } = fixture({});
		await expect(client.drive.prepareUpload({ folderToken: 'f', fileName: 'a', size: 0 })).rejects.toThrow(
			'out of range',
		);
		await expect(
			client.drive.prepareUpload({ folderToken: 'f', fileName: 'a', size: 2 * 1024 * MIB + 1 }),
		).rejects.toThrow('out of range');
		await expect(
			client.drive.uploadPart({ uploadId: 'up', seq: 0, file: new Uint8Array(FEISHU_DRIVE_UPLOAD_BLOCK + 1) }),
		).rejects.toThrow('exceeds size limit');
		await expect(client.drive.uploadPart({ uploadId: 'up', seq: -1, file: new Uint8Array(1) })).rejects.toThrow(
			'seq is invalid',
		);
		await expect(client.drive.finishUpload({ uploadId: ' ', blockNum: 1 })).rejects.toThrow('upload_id is required');
		const controller = new AbortController();
		controller.abort(new Error('stopped'));
		await expect(
			client.drive.uploadPart({ uploadId: 'up', seq: 0, file: new Uint8Array(1) }, { signal: controller.signal }),
		).rejects.toThrow();
		expect(fetch.mock.calls.filter(([url]) => String(url).includes('upload_'))).toHaveLength(0);
	});

	it('sends a part again once with a fresh token after a token-invalid answer, but never replays the finish', async () => {
		let parts = 0;
		const { client, fetch, tokenCalls } = fixture({
			'POST drive/v1/files/upload_part': () =>
				parts++ === 0 ? Response.json({ code: 99991663, msg: 'token invalid' }, { status: 400 }) : ok({}),
			'POST drive/v1/files/upload_finish': () =>
				Response.json({ code: 99991663, msg: 'token invalid' }, { status: 400 }),
		});
		await client.drive.uploadPart({ uploadId: 'up', seq: 0, file: new Uint8Array([1]) });
		expect(parts).toBe(2);
		expect(tokenCalls()).toBe(2);
		await expect(client.drive.finishUpload({ uploadId: 'up', blockNum: 1 })).rejects.toThrow();
		expect(fetch.mock.calls.filter(([url]) => String(url).endsWith('/upload_finish'))).toHaveLength(1);
	});

	it('computes Adler-32 as zlib does', () => {
		expect(feishuAdler32(new TextEncoder().encode('Wikipedia'))).toBe(String(0x11e60398));
		expect(feishuAdler32(new Uint8Array())).toBe('1');
		// Long runs exercise the modulo between chunks.
		expect(feishuAdler32(new Uint8Array(100_000).fill(255))).toBe(String(0x149a302c));
	});
});
