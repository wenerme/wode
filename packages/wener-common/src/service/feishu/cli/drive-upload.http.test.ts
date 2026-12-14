import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ServiceCliInputContext } from '../../cli/ServiceCliDefinition';
import { createFeishuServiceToolClient } from './client';
import {
	type Answer,
	byteSource,
	cliContext,
	command,
	routeHarness,
	runCommand,
	type Seen,
	USER,
} from './routes.fixture';

/** `drive upload` over a fake fetch: one request up to 20 MiB, the three-step upload above it or with --multipart. */
const MIB = 1024 * 1024;
const BLOCK = 4 * MIB;
const PREPARE = 'POST drive/v1/files/upload_prepare';
const PART = 'POST drive/v1/files/upload_part';
const FINISH = 'POST drive/v1/files/upload_finish';
const failure = (status: number, code: number) => () => Response.json({ code, msg: 'upstream text' }, { status });

/** Feishu plans `block_size` blocks for whatever size was declared. */
function routes(blockSize = BLOCK, overrides: Record<string, Answer> = {}) {
	return {
		[PREPARE]: (seen: Seen) => {
			const size = (seen.body as { size: number }).size;
			return { upload_id: 'upAbc123456', block_size: blockSize, block_num: Math.ceil(size / blockSize) };
		},
		[PART]: () => ({}),
		[FINISH]: () => ({ file_token: 'boxNew', version: '7' }),
		'POST drive/v1/files/upload_all': () => ({ file_token: 'boxSmall' }),
		...overrides,
	};
}
const writes = (seen: Seen[]) => seen.map((entry) => `${entry.method} ${entry.path}`);

afterEach(() => vi.useRealTimers());

/** Run `drive upload ./a.bin --folder fld_1 --yes` and keep the requests whether it succeeds or fails. */
async function attempt(
	options: Record<string, unknown>,
	answers: ReturnType<typeof routes>,
	context: Partial<ServiceCliInputContext>,
	signal?: AbortSignal,
) {
	const test = routeHarness(answers);
	try {
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: false });
		const run = await command('drive', 'upload').prepare(
			cliContext(['./a.bin'], { folder: 'fld_1', yes: true, ...options } as never, context),
		);
		return { seen: test.seen, result: await run(client, { signal }), error: undefined };
	} catch (error) {
		return { seen: test.seen, error: error as Error };
	} finally {
		await test.runtime.close();
	}
}

describe('Feishu drive upload', () => {
	it('sends a file up to 20 MiB in one request, read through the ranged port', async () => {
		const file = byteSource(5);
		const { seen, result } = await runCommand(
			'drive',
			'upload',
			['./a.bin'],
			{ folder: 'fld_1', yes: true },
			routes(),
			{
				context: { openBytes: file.openBytes },
			},
		);
		expect(result).toEqual({ file_token: 'boxSmall' });
		expect(writes(seen)).toEqual(['POST drive/v1/files/upload_all']);
		expect(seen[0]!.form).toMatchObject({ file_name: 'a.bin', parent_node: 'fld_1', size: '5', file: '<5 bytes>' });
		expect(file.read.mock.calls.map(([offset, length]) => [offset, length])).toEqual([[0, 5]]);
		expect(file.close).toHaveBeenCalledTimes(1);
	});

	// The only test that moves real block sizes: just over 20 MiB crosses the automatic switch, and its six 4 MiB parts
	// go through the wire projection as Base64. It takes about a second; the budget covers a loaded machine.
	it('uploads a larger file in Feishu-planned parts, bound to one user, with progress on stderr only', {
		timeout: 30_000,
	}, async () => {
		const size = 20 * MIB + 5;
		const file = byteSource(size);
		const progress = vi.fn();
		const { seen, result } = await runCommand(
			'drive',
			'upload',
			['./big.bin'],
			{ folder: 'fld_1', yes: true },
			routes(),
			{ identity: 'user', context: { identity: 'user', openBytes: file.openBytes, progress } },
		);
		expect(writes(seen)).toEqual([PREPARE, ...Array(6).fill(PART), FINISH]);
		expect(seen.every((entry) => entry.auth === USER)).toBe(true);
		expect(seen[0]!.body).toEqual({ file_name: 'big.bin', parent_type: 'explorer', parent_node: 'fld_1', size });
		expect(seen.slice(1, 7).map((entry) => entry.form)).toEqual(
			[0, 1, 2, 3, 4, 5].map((seq) => ({
				upload_id: 'upAbc123456',
				seq: String(seq),
				size: String(seq < 5 ? BLOCK : 5),
				file: `<${seq < 5 ? BLOCK : 5} bytes>`,
			})),
		);
		expect(seen[7]!.body).toEqual({ upload_id: 'upAbc123456', block_num: 6 });
		expect(result).toEqual({ file_token: 'boxNew', version: '7', multipart: { size, blocks: 6 } });
		// One block in memory at a time, read in order; the file was measured once and opened again to upload.
		expect(file.read.mock.calls).toEqual(
			[0, 1, 2, 3, 4, 5].map((seq) => [seq * BLOCK, seq < 5 ? BLOCK : 5, expect.anything()]),
		);
		expect(file.openBytes).toHaveBeenCalledTimes(2);
		expect(file.close).toHaveBeenCalledTimes(2);
		expect(progress.mock.calls.map(([line]) => line)).toEqual([
			`Feishu drive upload: ${size} bytes in 6 parts`,
			...[1, 2, 3, 4, 5, 6].map(
				(part) => `Feishu drive upload: sent part ${part} of 6 (${Math.floor((part * 100) / 6)}%)`,
			),
		]);
		expect(JSON.stringify(progress.mock.calls)).not.toContain('big.bin');
	});

	it('stops a part when the account behind the grant changes, before sending it', async () => {
		const probe = routeHarness({});
		let current = await probe.store.load();
		await probe.runtime.close();
		const harness = routeHarness(
			routes(4, {
				[PART]: () => {
					current = { ...current, accessToken: 'u-other', openId: 'ou_other' };
					return {};
				},
			}),
		);
		harness.store.load.mockImplementation(async () => current);
		const client = await createFeishuServiceToolClient(harness.runtime, 'im', { readOnly: false, identity: 'user' });
		const file = byteSource(10);
		const run = await command('drive', 'upload').prepare(
			cliContext(
				['./a.bin'],
				{ folder: 'fld_1', yes: true, multipart: true },
				{ identity: 'user', openBytes: file.openBytes },
			),
		);
		await expect(run(client, {})).rejects.toThrow(
			'Feishu drive upload failed at part 2 of 3: Feishu caller does not match the bound principal; no file was created',
		);
		expect(writes(harness.seen)).toEqual([PREPARE, PART]);
		await harness.runtime.close();
	});

	it('retries a part after a transient failure or a rate limit, and stops on any other refusal', async () => {
		vi.useFakeTimers();
		let calls = 0;
		const answers = [failure(503, 0), failure(400, 99991400)];
		const retried = routes(4, {
			[PART]: (seen) => ((seen.form as { seq: string }).seq === '1' && calls < 2 ? answers[calls++]!() : {}),
		});
		const progress = vi.fn();
		const file = byteSource(10);
		const pending = runCommand(
			'drive',
			'upload',
			['./a.bin'],
			{ folder: 'fld_1', yes: true, multipart: true },
			retried,
			{
				context: { openBytes: file.openBytes, progress },
			},
		);
		await vi.runAllTimersAsync();
		const { seen, result } = await pending;
		expect(result).toMatchObject({ file_token: 'boxNew', multipart: { size: 10, blocks: 3 } });
		expect(writes(seen)).toEqual([PREPARE, PART, PART, PART, PART, PART, FINISH]);
		expect(progress.mock.calls.map(([line]) => line)).toContain(
			'Feishu drive upload: part 2 of 3 failed; retrying (attempt 3 of 3)',
		);
		vi.useRealTimers();

		const refused = routes(4, {
			[PART]: (seen) => ((seen.form as { seq: string }).seq === '1' ? failure(400, 1061002)() : {}),
		});
		const error = await runCommand(
			'drive',
			'upload',
			['./a.bin'],
			{ folder: 'fld_1', yes: true, multipart: true },
			refused,
			{
				context: { openBytes: byteSource(10).openBytes },
			},
		).catch((caught: Error) => caught);
		expect((error as Error).message).toMatch(
			/^Feishu drive upload failed at part 2 of 3: .+; no file was created, and the parts already sent are dropped with the unfinished upload$/u,
		);
		expect((error as Error).message).not.toContain('upstream text');
	});

	it('retries a part whose token Feishu rejected, after the client replayed it once with a fresh token', async () => {
		vi.useFakeTimers();
		let stale = 0;
		const rotating = routes(4, {
			[PART]: (seen) => ((seen.form as { seq: string }).seq === '1' && stale++ < 2 ? failure(400, 99991663)() : {}),
		});
		const pending = runCommand(
			'drive',
			'upload',
			['./a.bin'],
			{ folder: 'fld_1', yes: true, multipart: true },
			rotating,
			{
				context: { openBytes: byteSource(10).openBytes },
			},
		);
		await vi.runAllTimersAsync();
		const { seen, result } = await pending;
		expect(result).toMatchObject({ file_token: 'boxNew' });
		// Part 2: the client's own replay, then one more attempt from the command.
		expect(writes(seen)).toEqual([PREPARE, PART, PART, PART, PART, PART, FINISH]);
	});

	it('gives up on a part after three attempts', async () => {
		vi.useFakeTimers();
		const down = routes(4, { [PART]: failure(502, 0) });
		const pending = runCommand('drive', 'upload', ['./a.bin'], { folder: 'fld_1', yes: true, multipart: true }, down, {
			context: { openBytes: byteSource(10).openBytes },
		}).catch((caught: Error) => caught);
		await vi.runAllTimersAsync();
		const error = (await pending) as Error;
		expect(error.message).toMatch(/^Feishu drive upload failed at part 1 of 3: .+; no file was created/u);
	});

	it('reports an unconfirmed finish as possibly created, naming only a prefix of the upload', async () => {
		const error = await runCommand(
			'drive',
			'upload',
			['./a.bin'],
			{ folder: 'fld_1', yes: true, multipart: true },
			routes(4, { [FINISH]: failure(500, 0) }),
			{ context: { openBytes: byteSource(10).openBytes } },
		).catch((caught: Error) => caught);
		expect((error as Error).message).toMatch(
			/^Feishu drive upload could not confirm its last step \(upload_finish\) of upload upAbc1…: .+; the file may have been created, check the folder before uploading again$/u,
		);
		expect((error as Error).message).not.toContain('upAbc123456');
	});

	it('refuses to start from a file that changed after it was measured', async () => {
		const file = byteSource(10);
		file.openBytes.mockImplementationOnce(async () => {
			const opened = { size: 10, version: 'v1', read: file.read, stat: file.stat, close: file.close };
			file.file.version = 'v2';
			return opened;
		});
		const { seen, error } = await attempt({ multipart: true }, routes(4), { openBytes: file.openBytes });
		expect(error?.message).toBe('The drive upload file changed after it was checked; nothing was uploaded');
		expect(seen).toEqual([]);
		expect(file.close).toHaveBeenCalledTimes(2);
	});

	it.each([
		['an append', (file: ReturnType<typeof byteSource>['file']) => void (file.size = 12)],
		['a rewrite in place', (file: ReturnType<typeof byteSource>['file']) => void (file.version = 'v2')],
	])('does not finish after %s during the upload', async (_name, change) => {
		const file = byteSource(10);
		const mutating = routes(4, {
			[PART]: (seen) => {
				if ((seen.form as { seq: string }).seq === '0') change(file.file);
				return {};
			},
		});
		const { seen, error } = await attempt({ multipart: true }, mutating, { openBytes: file.openBytes });
		expect(writes(seen)).toEqual([PREPARE, PART, PART, PART]);
		expect(error?.message).toBe(
			'Feishu drive upload stopped before its last step (upload_finish): the file changed during the upload; ' +
				'no file was created',
		);
		// One handle for the whole run: opened once to measure and once to upload, both closed.
		expect(file.openBytes).toHaveBeenCalledTimes(2);
		expect(file.close).toHaveBeenCalledTimes(2);
	});

	it('stops at the block a truncation cuts short, before sending it', async () => {
		const file = byteSource(10);
		const truncating = routes(4, {
			[PART]: () => {
				file.file.size = 6;
				return {};
			},
		});
		const { seen, error } = await attempt({ multipart: true }, truncating, { openBytes: file.openBytes });
		expect(writes(seen)).toEqual([PREPARE, PART]);
		expect(error?.message).toBe(
			'Feishu drive upload failed at part 2 of 3: the file changed during the upload; no file was created, and the ' +
				'parts already sent are dropped with the unfinished upload',
		);
	});

	it('refuses a single-request upload whose file changed while it was read', async () => {
		const file = byteSource(5);
		file.read.mockImplementationOnce(async () => {
			file.file.version = 'v2';
			return new Uint8Array(5);
		});
		const { seen, error } = await attempt({}, routes(), { openBytes: file.openBytes });
		expect(error?.message).toBe('The drive upload file changed while it was read; nothing was uploaded');
		expect(seen).toEqual([]);
	});

	it('treats a cancellation before upload_finish as plain, and one while it is sent as unconfirmed', async () => {
		const before = new AbortController();
		const progress = vi.fn((line: string) => {
			if (line.includes('sent part 3 of 3')) before.abort(new Error('stopped'));
		});
		const early = await attempt(
			{ multipart: true },
			routes(4),
			{ openBytes: byteSource(10).openBytes, progress },
			before.signal,
		);
		expect(early.error?.message).toBe('stopped');
		expect(writes(early.seen)).toEqual([PREPARE, PART, PART, PART]);

		const during = new AbortController();
		const inFlight = routes(4, {
			[FINISH]: (_seen, init) =>
				new Promise((_resolve, reject) => {
					init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
					queueMicrotask(() => during.abort(new Error('stopped')));
				}),
		});
		const late = await attempt({ multipart: true }, inFlight, { openBytes: byteSource(10).openBytes }, during.signal);
		expect(writes(late.seen)).toEqual([PREPARE, PART, PART, PART, FINISH]);
		expect(late.error?.message).toMatch(
			/^Feishu drive upload could not confirm its last step \(upload_finish\) of upload upAbc1….*; the file may have been created, check the folder before uploading again$/u,
		);
	});

	it('stops at once when cancelled while waiting to retry', async () => {
		vi.useFakeTimers();
		const controller = new AbortController();
		const pending = runCommand(
			'drive',
			'upload',
			['./a.bin'],
			{ folder: 'fld_1', yes: true, multipart: true },
			routes(4, { [PART]: failure(503, 0) }),
			{ signal: controller.signal, context: { openBytes: byteSource(10).openBytes } },
		);
		const assertion = expect(pending).rejects.toThrow('stopped');
		await vi.advanceTimersByTimeAsync(10);
		controller.abort(new Error('stopped'));
		await assertion;
	});

	it('previews the three steps from the size alone, reading nothing', async () => {
		const file = byteSource(9 * MIB);
		const test = routeHarness({}, { readOnly: true });
		const run = await command('drive', 'upload').prepare(
			cliContext(
				['./a.bin'],
				{ folder: 'fld_1', multipart: true, 'dry-run': true },
				{ readOnly: true, openBytes: file.openBytes },
			),
		);
		expect(run.local).toBeTypeOf('function');
		const preview = await run.local!({});
		expect(preview).toEqual({
			dryRun: true,
			multipart: { size: 9 * MIB, blockSize: BLOCK, blocks: 3 },
			requests: [
				{
					method: 'POST',
					path: '/open-apis/drive/v1/files/upload_prepare',
					query: {},
					body: { file_name: '<redacted>', parent_type: '<redacted>', parent_node: '<redacted>', size: '<redacted>' },
				},
				{
					method: 'POST',
					path: '/open-apis/drive/v1/files/upload_part',
					query: {},
					body: { upload_id: '<redacted>', seq: '<redacted>', size: '<redacted>', file: `<${BLOCK} bytes>` },
					uses: ['upload_id from step 1'],
					repeat: 3,
				},
				{
					method: 'POST',
					path: '/open-apis/drive/v1/files/upload_finish',
					query: {},
					body: { upload_id: '<redacted>', block_num: '<redacted>' },
					uses: ['upload_id from step 1'],
				},
			],
		});
		expect(file.read).not.toHaveBeenCalled();
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});

	it.each([
		[{ folder: 'fld_1' }, {}, 'requires --yes'],
		[{ folder: 'fld_1', yes: true }, { readOnly: true }, 'Selected service is read-only'],
		[{ folder: 'fld_1', name: 'a', yes: true, multipart: true }, { args: ['-'] }, '--multipart needs a file path'],
		[
			{ folder: 'fld_1', name: 'a', 'dry-run': true },
			{ args: ['-'] },
			'preview needs a file path; it does not read stdin',
		],
		[{ folder: 'https://acme.feishu.cn/docx/AbCdEfGhIjKl', yes: true }, {}, '--folder must be a folder link or ID'],
	] as const)('refuses %j before the file is touched', async (options, extra, message) => {
		const file = byteSource(10);
		const readBytes = vi.fn();
		const ctx = cliContext([...((extra as { args?: string[] }).args ?? ['./a.bin'])], options, {
			openBytes: file.openBytes,
			readBytes,
			...((extra as { readOnly?: boolean }).readOnly ? { readOnly: true } : {}),
		});
		await expect(Promise.resolve().then(() => command('drive', 'upload').prepare(ctx))).rejects.toThrow(message);
		expect(file.openBytes).not.toHaveBeenCalled();
		expect(readBytes).not.toHaveBeenCalled();
	});

	it('refuses an empty file, one over the 2 GiB bound, and a host without ranged input', async () => {
		const prepare = (size: number) =>
			command('drive', 'upload').prepare(
				cliContext(['./a.bin'], { folder: 'fld_1', yes: true }, { openBytes: byteSource(size).openBytes }),
			);
		await expect(prepare(0)).rejects.toThrow('drive upload must not be empty');
		await expect(prepare(2 * 1024 * MIB + 1)).rejects.toThrow('drive upload exceeds 2 GiB');
		await expect(
			command('drive', 'upload').prepare(
				cliContext(['./a.bin'], { folder: 'fld_1', yes: true }, { readBytes: vi.fn() }),
			),
		).rejects.toThrow('Feishu drive upload needs ranged file input, which this host does not support');
	});
});
