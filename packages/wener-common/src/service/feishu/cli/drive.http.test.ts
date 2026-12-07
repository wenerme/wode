import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFeishuServiceToolClient } from './client';
import { byteSource, cliContext, command, routeHarness, runCommand, TENANT, USER } from './routes.fixture';

/** Drive writes end to end: CLI → tool client → runtime → provider → fake fetch. */
afterEach(() => vi.useRealTimers());

const writes = {
	'POST drive/v1/files/create_folder': () => ({ token: 'fld_new', url: 'https://x.test/fld_new' }),
	'POST drive/v1/files/doc_1/copy': () => ({ file: { token: 'doc_2', type: 'docx', name: 'Copy' } }),
	'POST drive/v1/files/doc_1/move': () => ({}),
	'DELETE drive/v1/files/file_1': () => ({}),
	'GET drive/v1/files/task_check': () => ({ status: 'success' }),
};

describe('Feishu drive writes over HTTP', () => {
	it.each([
		[
			'mkdir',
			[],
			{ parent: 'fld_root', name: 'Reports', yes: true },
			['POST', 'drive/v1/files/create_folder', {}, { name: 'Reports', folder_token: 'fld_root' }],
		],
		[
			'copy',
			['doc_1'],
			{ type: 'docx', to: 'fld_root', name: 'Copy', yes: true },
			['POST', 'drive/v1/files/doc_1/copy', {}, { name: 'Copy', type: 'docx', folder_token: 'fld_root' }],
		],
		[
			'move',
			['doc_1'],
			{ type: 'docx', to: 'fld_root', yes: true },
			['POST', 'drive/v1/files/doc_1/move', {}, { type: 'docx', folder_token: 'fld_root' }],
		],
		[
			'delete',
			['file_1'],
			{ type: 'file', yes: true, 'confirm-high-risk': true },
			['DELETE', 'drive/v1/files/file_1', { type: 'file', async: 'true' }, undefined],
		],
		['task', ['task_1'], {}, ['GET', 'drive/v1/files/task_check', { task_id: 'task_1' }, undefined]],
	] as const)('drive %s sends the documented request as bot and as user', async (name, args, options, expected) => {
		for (const identity of ['tenant', 'user'] as const) {
			const { seen } = await runCommand('drive', name, [...args], options, writes, { identity });
			expect(seen.map((entry) => [entry.method, entry.path, entry.query, entry.body])).toEqual([expected]);
			expect(seen.map((entry) => entry.auth)).toEqual([identity === 'user' ? USER : TENANT]);
		}
	});

	it('previews every write from its route template on a read-only service, with no request or credential', async () => {
		for (const [name, args, options] of [
			['mkdir', [], { parent: 'fld_private', name: 'private-name' }],
			['copy', ['doc_private'], { type: 'docx', to: 'fld_private', name: 'private-name' }],
			['move', ['doc_private'], { type: 'docx', to: 'fld_private' }],
			['delete', ['file_private'], { type: 'file' }],
		] as const) {
			const { result, fetch, getEnv, store } = await runCommand(
				'drive',
				name,
				[...args],
				{ ...options, 'dry-run': true },
				{},
				{ readOnly: true },
			);
			expect(result).toMatchObject({
				dryRun: true,
				requests: [{ path: expect.stringMatching(/^\/open-apis\/drive\//u) }],
			});
			expect(JSON.stringify(result)).not.toContain('private');
			expect(fetch).not.toHaveBeenCalled();
			expect(getEnv).not.toHaveBeenCalled();
			expect(store.load).not.toHaveBeenCalled();
		}
		const waited = await runCommand(
			'drive',
			'delete',
			['file_1'],
			{ type: 'folder', 'dry-run': true, wait: true },
			{},
			{ readOnly: true },
		);
		// With --wait the preview covers the submission only and says it may run asynchronously.
		expect(waited.result).toEqual({
			dryRun: true,
			async: true,
			requests: [
				{
					method: 'DELETE',
					path: '/open-apis/drive/v1/files/{file_token}',
					query: { type: 'folder', async: '<redacted>' },
				},
			],
		});
	});

	it('gates before any request: read-only, --yes, --confirm-high-risk, identity and the type', async () => {
		const rejects = async (
			name: string,
			args: string[],
			options: Record<string, unknown>,
			message: string,
			extra = {},
		) => {
			const test = routeHarness(writes);
			const ctx = cliContext(args, options as never, extra);
			await expect(Promise.resolve().then(() => command('drive', name).prepare(ctx))).rejects.toThrow(message);
			expect(test.fetch).not.toHaveBeenCalled();
			await test.runtime.close();
		};
		await rejects('mkdir', [], { parent: 'f', name: 'n', yes: true }, 'read-only', { readOnly: true });
		await rejects('copy', ['doc_1'], { type: 'docx', to: 'f', name: 'n' }, 'requires --yes');
		await rejects('delete', ['file_1'], { type: 'file', yes: true }, '--confirm-high-risk');
		await rejects(
			'delete',
			['file_1'],
			{ type: 'wiki', yes: true, 'confirm-high-risk': true },
			'--type must be one of',
		);
		await rejects('move', ['doc_1'], { type: 'docx', yes: true }, '--to is required');
		// Search is user-only; asking for the bot is refused before the query is read.
		await rejects('list', [], { query: 'x' }, 'identity is not supported', { identity: 'tenant' });
	});
});

describe('Feishu drive --wait', () => {
	const taskRoutes = (statuses: string[]) => {
		let index = 0;
		return {
			'POST drive/v1/files/fld_1/move': () => ({ task_id: 'task_7' }),
			'GET drive/v1/files/task_check': () => ({ status: statuses[Math.min(index++, statuses.length - 1)] }),
			'DELETE drive/v1/files/file_1': () => ({}),
		};
	};
	const options = { type: 'folder', to: 'fld_root', yes: true, wait: true };

	it('polls a returned task with backoff until it succeeds, as the same account', async () => {
		vi.useFakeTimers();
		const pending = runCommand('drive', 'move', ['fld_1'], options, taskRoutes(['process', 'process', 'success']), {
			identity: 'user',
		});
		await vi.advanceTimersByTimeAsync(2_000 + 4_000 + 8_000);
		const { result, seen } = await pending;
		expect(result).toMatchObject({ task_id: 'task_7', ready: true, task: { status: 'success' } });
		expect(seen.map((entry) => `${entry.method} ${entry.path}`)).toEqual([
			'POST drive/v1/files/fld_1/move',
			'GET drive/v1/files/task_check',
			'GET drive/v1/files/task_check',
			'GET drive/v1/files/task_check',
		]);
		expect(new Set(seen.map((entry) => entry.auth))).toEqual(new Set([USER]));
	});

	it('returns at once when the write finished synchronously', async () => {
		const { result, seen } = await runCommand(
			'drive',
			'delete',
			['file_1'],
			{ type: 'file', yes: true, 'confirm-high-risk': true, wait: true },
			taskRoutes(['success']),
		);
		expect(result).toEqual({ ready: true });
		expect(seen.map((entry) => entry.path)).toEqual(['drive/v1/files/file_1']);
	});

	it('stops after the attempt budget with the task ID and a command to check it later', async () => {
		vi.useFakeTimers();
		const pending = runCommand('drive', 'move', ['fld_1'], { ...options, service: 'im' }, taskRoutes(['process']), {
			identity: 'user',
		});
		// The suggested command keeps the selection flags the user passed, and nothing else.
		const assertion = expect(pending).rejects.toThrow(
			'Feishu drive move task task_7 did not finish in time; check it with: woctl feishu drive task task_7 --service im --as user',
		);
		await vi.advanceTimersByTimeAsync(30 * 10_000);
		await assertion;
	});

	it('stops at the first failed check with the task ID and the command to check it later', async () => {
		vi.useFakeTimers();
		const routes = {
			...taskRoutes([]),
			'GET drive/v1/files/task_check': () => Response.json({ code: 99991400, msg: 'private upstream detail' }),
		};
		const pending = runCommand('drive', 'move', ['fld_1'], options, routes);
		const assertion = expect(pending).rejects.toThrow(
			/^Feishu drive move could not check task task_7: [^;]+; check it with: woctl feishu drive task task_7$/u,
		);
		await vi.advanceTimersByTimeAsync(2_000);
		await assertion;
		await expect(pending).rejects.not.toThrow('private upstream detail');
	});

	// Deleting a docx, sheet or Base returns a task ID with a `|` (real tenant, 2026-11-28; this one is made up).
	const pipeTask = 'schedule|7000000000000000000';
	const deleteDocx = (statuses: string[]) => {
		let index = 0;
		return {
			'DELETE drive/v1/files/doc_1': () => ({ task_id: pipeTask }),
			'GET drive/v1/files/task_check': () => ({ status: statuses[Math.min(index++, statuses.length - 1)] }),
		};
	};
	const deleteOptions = { type: 'docx', yes: true, 'confirm-high-risk': true };

	it('accepts the task ID a document deletion returns and polls it with --wait', async () => {
		const once = await runCommand('drive', 'delete', ['doc_1'], deleteOptions, deleteDocx(['success']));
		expect(once.result).toEqual({ task_id: pipeTask });
		vi.useFakeTimers();
		const pending = runCommand('drive', 'delete', ['doc_1'], { ...deleteOptions, wait: true }, deleteDocx(['success']));
		await vi.advanceTimersByTimeAsync(2_000);
		const { result, seen } = await pending;
		expect(result).toMatchObject({ task_id: pipeTask, ready: true, task: { status: 'success' } });
		expect(seen[1]).toMatchObject({ method: 'GET', path: 'drive/v1/files/task_check', query: { task_id: pipeTask } });
	});

	it('quotes a task ID with shell characters in the command it suggests', async () => {
		vi.useFakeTimers();
		const pending = runCommand('drive', 'delete', ['doc_1'], { ...deleteOptions, wait: true }, deleteDocx(['process']));
		const assertion = expect(pending).rejects.toThrow(`check it with: woctl feishu drive task '${pipeTask}'`);
		await vi.advanceTimersByTimeAsync(30 * 10_000);
		await assertion;
	});

	it('declares the follow-up tool for the host check and refuses --wait where it does not apply', async () => {
		expect(command('drive', 'move').optionTools).toEqual({ wait: ['getDriveTask'] });
		expect(command('drive', 'copy').optionTools).toBeUndefined();
		const rejects = (group: string, name: string, args: string[], options: Record<string, unknown>, message: string) =>
			expect(
				Promise.resolve().then(() => command(group, name).prepare(cliContext(args, options as never))),
			).rejects.toThrow(message);
		await rejects('chat', 'list', [], { 'page-all': true, wait: true }, '--wait cannot be combined with --page-all');
		await rejects(
			'drive',
			'copy',
			['doc_1'],
			{ type: 'docx', to: 'f', name: 'n', yes: true, wait: true },
			'--wait does not apply to feishu drive copy',
		);
		await rejects(
			'message',
			'send',
			[],
			{ chat: 'oc_1', text: 'x', yes: true, 'page-all': true },
			'--page-all does not apply',
		);
	});

	it('reports a failed task and stops when cancelled', async () => {
		vi.useFakeTimers();
		const failed = runCommand('drive', 'move', ['fld_1'], options, taskRoutes(['failed']));
		const failure = expect(failed).rejects.toThrow('Feishu drive move task task_7 failed');
		await vi.advanceTimersByTimeAsync(2_000);
		await failure;
		const controller = new AbortController();
		const pending = runCommand('drive', 'move', ['fld_1'], options, taskRoutes(['process']), {
			signal: controller.signal,
		});
		const assertion = expect(pending).rejects.toThrow('stopped');
		await vi.advanceTimersByTimeAsync(2_500);
		controller.abort(new Error('stopped'));
		await assertion;
	});
});

describe('Feishu drive upload preview', () => {
	it('previews an upload in this process, without the runtime', async () => {
		const test = routeHarness({}, { readOnly: true });
		const call = vi.spyOn(test.runtime, 'call');
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: true });
		const file = byteSource(4);
		const readBytes = vi.fn();
		const ctx = cliContext(
			['./a.bin'],
			{ folder: 'fld_1', 'dry-run': true },
			{ readOnly: true, readBytes, openBytes: file.openBytes },
		);
		const preview = await (await command('drive', 'upload').prepare(ctx))(client, {});
		expect(preview).toMatchObject({ dryRun: true, requests: [{ body: { file: '<4 bytes>', size: '<redacted>' } }] });
		// The preview measured the file and read none of it.
		expect(file.openBytes).toHaveBeenCalledWith('@./a.bin', { label: 'Feishu drive upload' });
		expect(file.read).not.toHaveBeenCalled();
		expect(file.close).toHaveBeenCalled();
		expect(readBytes).not.toHaveBeenCalled();
		expect(call).not.toHaveBeenCalled();
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});
});
