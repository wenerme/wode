import { describe, expect, it, vi } from 'vitest';
import type { IFeishuService } from '../IFeishuService';
import { feishuEachDocxImage } from '../flows/docx';

/** The image loop on its own, with a client that answers every download with the same 30 MiB of bytes. */
describe('feishuEachDocxImage', () => {
	it('hands over one image at a time and stops when the images exceed 512 MiB in all', async () => {
		const data = new Uint8Array(30 * 1024 * 1024);
		const client = {
			downloadDriveMedia: vi.fn(async () => ({ data, contentType: 'image/png' })),
		} as unknown as IFeishuService;
		const tokens = Array.from({ length: 18 }, (_, index) => `boxcnBig${String(index).padStart(12, '0')}`);
		const blocks = tokens.map((token) => ({ block_id: token, block_type: 27, image: { token } }));
		const seen: string[] = [];
		await expect(
			feishuEachDocxImage(
				client,
				blocks,
				{ label: 'docs pull', option: '--assets', binding: {}, done: (count) => `${count} handled` },
				async (image) => {
					seen.push(image.name);
				},
			),
		).rejects.toThrow('Feishu docs pull images exceed 512 MiB at image 18; 17 handled');
		expect(seen).toHaveLength(17);
		expect(seen[0]).toBe(`${tokens[0]}.png`);
	});
});
