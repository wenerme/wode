import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { ApiType } from '@wener/client/api/schema';
import type { ServiceCliPaths } from '@wener/common/service/cli';
import { createMemoryCliConfigStore } from 'common/context';
import { describe, expect, it, vi } from 'vitest';
import { createNativePaths, NATIVE_WRITE_POLICIES, writeNativeFile } from './native/file-output';
import { createWebCli } from './web';

const taskId = 'task-123';
const cdn = 'https://media.example.test/final';
const KlingText = { type: 'kling', options: { apiType: ApiType.KlingTextToVideo } };
const KlingImage = { type: 'kling', options: { apiType: ApiType.KlingImageToVideo } };
const Ark = { type: 'ark', options: { profile: 'modelark-ap-southeast', videoModel: 'fixture', videoModelProfile: 'seedance-2.0' } };
const seedream = { profile: 'ark-cn-beijing', imageModel: 'fixture', imageModelProfile: 'seedream-4.0' };
const frames = ['first', 'middle', 'last'].map((name) => `--${name}-frame https://example.test/${name}.png`).join(' ');
const cases = [
	{ name: 'Kling text', setup: KlingText, path: '/text-to-video/kling-4.0', options: '--no-watermark' },
	{ name: 'Kling image', setup: KlingImage, path: '/image-to-video/kling-4.0', options: `--no-watermark ${frames}` },
	{ name: 'Ark', setup: Ark, path: '/api/v3/contents/generations/tasks', options: '--no-audio --seed 0 --no-watermark --no-last-frame-output' },
];

type Setup = { type: string; options: Record<string, unknown> };
type Scenario = 'success' | 'pending' | 'failed' | 'lost' | 'late-abort' | 'blocking-success' | 'extra-artifact';

const virtualPath = (value: string) => posix.resolve('/media-fixture', value);
const virtualPaths: ServiceCliPaths = {
	resolve: virtualPath, join: posix.join, dirname: posix.dirname, relative: posix.relative,
	directory: async (value) => virtualPath(value), file: async (value) => virtualPath(value), newFile: async (value) => virtualPath(value),
};
const virtualFilePorts = { paths: virtualPaths, writePolicies: ['refuse'] as const };

function fixture(setup: Setup, scenario: Scenario = 'success', originalReadOnly = false) {
	const controller = new AbortController();
	const calls: { target: URL; method: string; body?: unknown; auth: string | null }[] = [];
	let pendingCount = 0;
	const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
		const target = new URL(String(url));
		const method = init?.method ?? 'GET';
		const body = init?.body ? JSON.parse(String(init.body)) : undefined;
		calls.push({ target, method, body, auth: new Headers(init?.headers).get('authorization') });
		const kling = target.host === 'api-singapore.klingai.com';
		if (!kling && !['ark.ap-southeast.bytepluses.com', 'ark.cn-beijing.volces.com'].includes(target.host)) {
			throw new Error('Unexpected fixture destination');
		}
		if (method === 'POST') {
			if (scenario === 'lost') throw new Error('Fixture connection lost before acknowledgement');
			const accepted = kling ? { code: 0, request_id: 'req-create', data: { id: taskId, status: 'submitted' } } : { id: taskId };
			if (scenario === 'late-abort') {
				const response = new Response();
				response.json = async () => kling ? { code: 0, data: { id: taskId, status: 'submitted' } } : accepted;
				response.headers.get = () => {
					// The provider asks for the fallback ID only after the acknowledgement is decoded.
					controller.abort(new DOMException('Fixture SIGINT', 'AbortError'));
					return null;
				};
				return response;
			}
			return Response.json(accepted);
		}
		if (kling) expect(`${target.pathname}${target.search}`).toBe(`/tasks?task_ids=${taskId}`);
		else expect(target.pathname).toBe(`/api/v3/contents/generations/tasks/${taskId}`);
		if (scenario === 'failed') return Response.json(kling
			? { code: 0, data: [{ id: taskId, status: 'failed', message: 'Fixture task failed' }] }
			: { id: taskId, status: 'failed', error: { code: 'fixture', message: 'Fixture task failed' } });
		if (scenario === 'blocking-success') {
			const until = performance.now() + 80;
			while (performance.now() < until) { /* timer cannot run until the query releases the event loop */ }
		}
		if (scenario === 'pending' || (scenario !== 'blocking-success' && pendingCount++ === 0)) return Response.json(kling
			? { code: 0, data: [{ id: taskId, status: 'processing' }] } : { id: taskId, status: 'running' });
		const extra = scenario === 'extra-artifact';
		return Response.json(kling
			? { code: 0, data: [{ id: taskId, status: 'succeeded', outputs: [{ type: 'video', url: cdn, duration: '5.0', ...(extra && { watermark_url: `${cdn}/watermarked` }) }] }] }
			: { id: taskId, status: 'succeeded', duration: 5, content: { video_url: cdn, ...(extra && { last_frame_url: `${cdn}/last-frame` }) } });
	});
	const stdout = vi.fn();
	const stderr = vi.fn();
	const getEnv = vi.fn(() => 'fixture-key');
	const readText = vi.fn(async () => '{"prompt":"sky"}');
	const writeBytes = vi.fn();
	const io = { stdout, stderr, signal: controller.signal };
	function cli(state: { readOnly?: boolean; key?: string; scope?: string; selectOther?: boolean; omitCreateModel?: boolean; patch?: Record<string, unknown> } = {}) {
		const options: Record<string, unknown> = {
			...setup.options, apiKey: state.key ?? 'env://FIXTURE_KEY', taskScope: state.scope ?? 'project-one', ...state.patch,
		};
		if (state.omitCreateModel) {
			delete options.videoModel;
			delete options.videoModelProfile;
		}
		const config = createMemoryCliConfigStore({
			defaults: { video: state.selectOther ? 'other' : 'studio' },
			services: [
				{ ...setup, name: 'studio', readOnly: state.readOnly ?? originalReadOnly, options },
				{ ...KlingText, name: 'other', readOnly: true, options: { ...KlingText.options, apiKey: 'unused', taskScope: 'other-project' } },
			],
		});
		return createWebCli({ config, fetch, getEnv, readText, writeBytes, ...virtualFilePorts });
	}
	return { cli, fetch, calls, getEnv, io, readText, writeBytes, run: (command: string) => cli().executeLine(command, io) };
}

describe.each(cases)('$name actual video CLI', ({ setup, path, options }) => {
	it('submits only once, preserves the native wire and resumes get/wait after a default and key change', async () => {
		const f = fixture(setup);
		await f.run('video gen --help');
		await f.run('video gen --list-services --json');
		expect(f.getEnv).not.toHaveBeenCalled();
		expect(f.fetch).not.toHaveBeenCalled();
		f.io.stdout.mockClear();
		await expect(f.run(`video gen --service studio --yes --no-wait --json --duration 5 ${options} sky`)).resolves.toMatchObject({ exitCode: 0 });
		const receipt = JSON.parse(f.io.stdout.mock.lastCall![0]);
		expect(receipt.ref).toMatchObject({ service: 'studio', taskId, binding: { taskScope: 'project-one' } });
		expect(JSON.stringify(receipt.ref)).not.toContain('fixture-key');
		expect(f.calls).toHaveLength(1);
		expect(f.getEnv).toHaveBeenCalledExactlyOnceWith('FIXTURE_KEY');
		expect(f.calls[0].auth).toBe('Bearer fixture-key');
		expect(f.calls[0].target.pathname).toBe(path);
		if (setup.type === 'ark') expect(f.calls[0].body).toMatchObject({
			content: [{ type: 'text', text: 'sky' }], duration: 5, seed: 0, generate_audio: false, watermark: false, return_last_frame: false,
		});
		else expect(f.calls[0].body).toMatchObject({ settings: { duration: 5 }, options: { watermark_info: { enabled: false } } });
		if (path.startsWith('/image-to-video')) expect(f.calls[0].body).toMatchObject({ contents: [
			{ type: 'prompt' }, { type: 'first_frame' }, { type: 'middle_frame' }, { type: 'last_frame' },
		] });
		const ref = `'${JSON.stringify(receipt.ref)}'`;
		const readOnly = { selectOther: true, readOnly: true, key: 'rotated-fixture-key', omitCreateModel: setup.type === 'ark' };
		const next = f.cli(readOnly);
		await next.executeLine(`video get --json ${ref}`, f.io);
		expect(JSON.parse(f.io.stdout.mock.lastCall![0])).toMatchObject({ ref: receipt.ref, status: 'running' });
		await next.executeLine(`video wait --wait-timeout-ms 1000 --poll-ms 1 --json ${ref}`, f.io);
		expect(JSON.parse(f.io.stdout.mock.lastCall![0])).toMatchObject({ ref: receipt.ref, status: 'succeeded', artifacts: [{ kind: 'video', source: { url: cdn } }] });
		expect(f.calls.map(({ method }) => method)).toEqual(['POST', 'GET', 'GET']);
		expect(f.calls.slice(1).map(({ auth }) => auth)).toEqual(['Bearer rotated-fixture-key', 'Bearer rotated-fixture-key']);
		await expect(f.cli({ ...readOnly, scope: 'other-account' }).executeLine(`video get --json ${ref}`, f.io)).rejects.toThrow(/does not match/u);
		if (setup.type === 'ark') {
			const wrongRef = `'${JSON.stringify({ ...receipt.ref, apiType: ApiType.KlingTextToVideo })}'`;
			await expect(next.executeLine(`video get --json ${wrongRef}`, f.io)).rejects.toThrow(/does not match/u);
			await expect(f.cli({ ...readOnly, patch: { profile: 'ark-cn-beijing' } }).executeLine(`video wait --json ${ref}`, f.io)).rejects.toThrow(/does not match/u);
		} else {
			const apiType = path.startsWith('/image-to-video') ? ApiType.KlingTextToVideo : ApiType.KlingImageToVideo;
			await expect(f.cli({ patch: { apiType } }).executeLine(`video get --json ${ref}`, f.io)).rejects.toThrow(/does not match/u);
		}
		expect(f.calls).toHaveLength(3);
	});

	it('retains the validated receipt on late cancellation and does not GET or write after abort', async () => {
		const f = fixture(setup, 'late-abort');
		const result = await f.run(`video gen --service studio --yes --json --duration 5 ${options} --output-file result.mp4 sky`);
		expect(result).toMatchObject({ exitCode: 130 });
		expect(f.io.stdout).toHaveBeenCalledOnce();
		const receipt = JSON.parse(f.io.stdout.mock.lastCall![0]);
		expect(receipt).toMatchObject({ ref: { service: 'studio', taskId }, stop: 'aborted' });
		expect(f.calls.map(({ method }) => method)).toEqual(['POST']);
		expect(f.writeBytes).not.toHaveBeenCalled();
		const nextIo = { signal: new AbortController().signal, stdout: vi.fn() };
		await f.cli({ selectOther: true, readOnly: true, omitCreateModel: setup.type === 'ark' }).executeLine(
			`video wait --poll-ms 1 --wait-timeout-ms 1000 --json '${JSON.stringify(receipt.ref)}'`, nextIo,
		);
		expect(JSON.parse(nextIo.stdout.mock.lastCall![0])).toMatchObject({ ref: receipt.ref, status: 'succeeded' });
		expect(f.calls.map(({ method }) => method)).toEqual(['POST', 'GET', 'GET']);
	});

	it('keeps a ref on bounded timeout, never retries an unknown submission, and exposes remote failure', async () => {
		const command = `video gen --service studio --yes --json --duration 5 ${options}`;
		const delayed = fixture(setup, 'pending');
		await expect(delayed.run(`${command} --poll-ms 5 --wait-timeout-ms 75 sky`)).resolves.toMatchObject({ exitCode: 124 });
		expect(JSON.parse(delayed.io.stdout.mock.lastCall![0])).toMatchObject({ ref: { taskId }, stop: 'timeout' });
		expect(delayed.calls.filter(({ method }) => method === 'POST')).toHaveLength(1);
		const lost = fixture(setup, 'lost');
		await expect(lost.run(`${command} sky`)).rejects.toThrow(/outcome is unknown/u);
		expect(lost.calls.map(({ method }) => method)).toEqual(['POST']);
		expect(lost.io.stdout).not.toHaveBeenCalled();
		const failed = fixture(setup, 'failed');
		await expect(failed.run(`${command} sky`)).resolves.toMatchObject({ exitCode: 1 });
		expect(JSON.parse(failed.io.stdout.mock.lastCall![0])).toMatchObject({ status: 'failed', ref: { taskId }, artifacts: [] });
	});
});

it('refuses missing write confirmation, read-only services, and unsupported frame roles before creation', async () => {
	const f = fixture(Ark);
	await expect(f.run('video gen --input @prompt.json --service studio')).rejects.toThrow(/--yes/u);
	await expect(f.cli({ readOnly: true }).executeLine('video gen --input @prompt.json --service studio --yes', f.io)).rejects.toThrow(/read-only/u);
	await expect(f.run('video gen --service studio --yes --no-wait --output-file out.mp4 sky')).rejects.toThrow(/--no-wait/u);
	await expect(f.run('service call studio generate-video --input @prompt.json --yes')).rejects.toThrow(/Use video gen/u);
	expect(f.readText).not.toHaveBeenCalled();
	expect(f.getEnv).not.toHaveBeenCalled();
	await expect(f.run(`video gen --service studio --yes ${frames} sky`)).rejects.toThrow(/middle frame/u);
	await expect(f.cli({ omitCreateModel: true }).executeLine(
		'video gen --service studio --yes --model fixture sky', f.io,
	)).rejects.toThrow(/capability profile/u);
	expect(f.fetch).not.toHaveBeenCalled();
});

it.each([
	{
		name: 'a single video with extra targets', setup: KlingText, scenario: 'success', flags: '',
		targets: '--output-file one.mp4 --output-file two.mp4',
		artifacts: [{ kind: 'video', variant: 'original', source: { url: cdn }, durationSeconds: 5 }],
	},
	{
		name: 'a Kling video and its watermarked variant with too few targets', setup: KlingText, scenario: 'extra-artifact', flags: '--watermark',
		targets: '--output-file one.mp4', artifacts: [
			{ kind: 'video', variant: 'original', source: { url: cdn }, durationSeconds: 5 },
			{ kind: 'video', variant: 'watermarked', source: { url: `${cdn}/watermarked` }, durationSeconds: 5 },
		],
	},
	{
		name: 'an Ark video and last frame with too few targets', setup: Ark, scenario: 'extra-artifact', flags: '--last-frame-output',
		targets: '--output-file one.mp4', artifacts: [
			{ kind: 'video', source: { url: cdn }, durationSeconds: 5 },
			{ kind: 'last-frame', source: { url: `${cdn}/last-frame` } },
		],
	},
] as const)('keeps the final task and saves nothing for $name', async ({ setup, scenario, flags, targets, artifacts }) => {
	const f = fixture(setup, scenario);
	function unsavedTask() {
		expect(f.io.stdout).toHaveBeenCalledOnce();
		expect(f.io.stderr).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('one explicit --output-file for each final artifact'));
		const task = JSON.parse(f.io.stdout.mock.lastCall![0]);
		expect(task).toMatchObject({ ref: { taskId, service: 'studio' }, status: 'succeeded', nativeStatus: 'succeeded' });
		expect(task.artifacts).toEqual(artifacts);
		expect(task).not.toHaveProperty('stop');
		expect(task).not.toHaveProperty('files');
		return task;
	}
	await expect(f.run(`video gen --yes --json --poll-ms 1 --wait-timeout-ms 1000 ${flags} ${targets} sky`)).resolves.toMatchObject({ exitCode: 1 });
	const task = unsavedTask();
	for (const verb of ['get', 'wait']) {
		f.io.stdout.mockClear();
		f.io.stderr.mockClear();
		await expect(f.run(`video ${verb} --json ${targets} '${JSON.stringify(task.ref)}'`)).resolves.toMatchObject({ exitCode: 1 });
		expect(unsavedTask()).toEqual(task);
	}
	expect(f.calls.map(({ method }) => method)).toEqual(['POST', 'GET', 'GET', 'GET', 'GET']);
	expect(f.calls.every(({ target }) => target.origin === new URL(task.ref.binding.endpoint).origin)).toBe(true);
	expect(f.writeBytes).not.toHaveBeenCalled();
});

it('does not accept a success or save a file after a synchronously blocking query crosses the deadline', async () => {
	const f = fixture(KlingText, 'blocking-success');
	await expect(f.run('video gen --service studio --yes --json --wait-timeout-ms 50 --output-file result.mp4 sky')).resolves.toMatchObject({ exitCode: 124 });
	const task = JSON.parse(f.io.stdout.mock.lastCall![0]);
	expect(task).toMatchObject({ ref: { taskId }, stop: 'timeout' });
	expect(task).not.toMatchObject({ status: 'succeeded' });
	expect(f.calls.map(({ method }) => method)).toEqual(['POST', 'GET']);
	expect(f.writeBytes).not.toHaveBeenCalled();
});

it('validates image and video output modes before input, credentials or transport', async () => {
	const f = fixture({ ...Ark, options: { ...Ark.options, ...seedream } });
	for (const line of [
		'image gen --service studio --yes --json --output csv --input @prompt.json',
		'video gen --service studio --yes --output not-a-renderer --input -',
		'video wait --ref @task.json --json --output yaml',
	]) {
		await expect(f.run(line)).rejects.toThrow(/conflicts|Supported output formats/u);
	}
	for (const effect of [f.readText, f.getEnv, f.fetch, f.writeBytes]) expect(effect).not.toHaveBeenCalled();
});

const openaiPreview = { b64_json: 'AQID', background: 'opaque', created_at: 1, output_format: 'png', quality: 'low', size: '1024x1024' };
const usage = { input_tokens: 0, output_tokens: 1, total_tokens: 1, input_tokens_details: { image_tokens: 0, text_tokens: 0 } };
function events(...values: object[]) {
	return new Response(values.map((value) => `data: ${JSON.stringify(value)}\r\n\r\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
}

it('image gen streams OpenAI previews separately and never saves them as final files', async () => {
	const fetch = vi.fn<typeof globalThis.fetch>(async () => events(
		{ ...openaiPreview, type: 'image_generation.partial_image', partial_image_index: 0 },
		{ ...openaiPreview, b64_json: 'BAUG', type: 'image_generation.completed', usage },
	));
	const writeBytes = vi.fn();
	const config = createMemoryCliConfigStore({ services: [{ name: 'art', type: 'openai-image', readOnly: false, options: { apiKey: 'fixture', model: 'fixture' } }] });
	const cli = createWebCli({ fetch, writeBytes, config, ...virtualFilePorts });
	const io = { stdout: vi.fn(), signal: new AbortController().signal };
	await expect(cli.executeLine('image gen --service art sky', io)).rejects.toThrow(/--yes/u);
	expect(fetch).not.toHaveBeenCalled();
	await expect(cli.executeLine('image gen --service art --yes --stream --partial-images 1 --output-file final.png --json sky', io)).resolves.toMatchObject({ exitCode: 0 });
	expect(JSON.parse(io.stdout.mock.lastCall![0]).artifacts.map(({ kind }: { kind: string }) => kind)).toEqual(['preview', 'image']);
	expect(writeBytes).toHaveBeenCalledExactlyOnceWith('/media-fixture/final.png', Uint8Array.of(4, 5, 6), { signal: io.signal, existing: 'refuse' });
	expect(JSON.parse(String(fetch.mock.lastCall?.[1]?.body))).toMatchObject({ partial_images: 1, stream: true });
});

it('image gen keeps Seedream partial failures and saves only a requested final URL without provider authentication', async () => {
	const fetch = vi.fn<typeof globalThis.fetch>(async (url) => str(url) === cdn ? new Response(Uint8Array.of(4, 5, 6)) : events(
		{ type: 'image_generation.partial_succeeded', image_index: 0, url: cdn, size: '2048x2048' },
		{ type: 'image_generation.partial_failed', image_index: 1, error: { code: 'fixture', message: 'One image failed' } },
		{ type: 'image_generation.completed', usage: { generated_images: 1 } },
	));
	const writeBytes = vi.fn();
	const config = createMemoryCliConfigStore({ services: [{ name: 'studio', type: 'ark', readOnly: false, options: {
		apiKey: 'fixture', ...seedream,
	} }] });
	const cli = createWebCli({ fetch, writeBytes, config, ...virtualFilePorts });
	const io = { stdout: vi.fn(), signal: new AbortController().signal };
	await expect(cli.executeLine('image gen --service studio --yes --stream --no-watermark --max-group-images 2 --output-file final.png --json sky', io)).resolves.toMatchObject({ exitCode: 0 });
	const result = JSON.parse(io.stdout.mock.lastCall![0]);
	expect(result).toMatchObject({ artifacts: [{ kind: 'image', source: { url: cdn } }], errors: [{ code: 'fixture', index: 1 }], files: ['/media-fixture/final.png'] });
	expect(new Headers(fetch.mock.calls[0][1]?.headers).get('authorization')).toBe('Bearer fixture');
	expect(fetch.mock.calls[1]).toEqual([cdn, { credentials: 'omit', redirect: 'error', signal: io.signal }]);
});

it('OpenAI URL mode and Seedream base64 groups do not truncate multiple final outputs', async () => {
	const fetch = vi.fn<typeof globalThis.fetch>(async (url) => str(url).includes('openai')
		? Response.json({ created: 1, data: [{ url: cdn }, { url: `${cdn}/second` }] })
		: Response.json({ data: [{ b64_json: 'AQID' }, { b64_json: 'BAUG' }] }));
	const writeBytes = vi.fn();
	const config = createMemoryCliConfigStore({ services: [
		{ name: 'art', type: 'openai-image', readOnly: false, options: { apiKey: 'fixture', model: 'fixture' } },
		{ name: 'studio', type: 'ark', readOnly: false, options: { apiKey: 'fixture', ...seedream } },
	] });
	const cli = createWebCli({ fetch, writeBytes, config, ...virtualFilePorts });
	const io = { stdout: vi.fn(), stderr: vi.fn(), signal: new AbortController().signal };
	await expect(cli.executeLine('image gen --service art --yes --count 2 --output-file one.png --json sky', io)).rejects.toThrow(/file count/u);
	expect(fetch).not.toHaveBeenCalled();
	await expect(cli.executeLine('image gen --service art --yes --response-format url --output-file one.png --json sky', io)).resolves.toMatchObject({ exitCode: 1 });
	const first = JSON.parse(io.stdout.mock.lastCall![0]);
	const a = JSON.parse(String(fetch.mock.lastCall?.[1]?.body));
	const warning = io.stderr.mock.lastCall?.[0];
	expect(first.artifacts.map(({ source }: { source: unknown }) => source)).toEqual([{ url: cdn }, { url: `${cdn}/second` }]);
	expect(a).toMatchObject({ response_format: 'url' });
	expect(warning).toContain('one explicit --output-file for each final artifact');
	expect(writeBytes).not.toHaveBeenCalled();
	await expect(cli.executeLine('image gen --service studio --yes --max-group-images 2 --response-format base64 --output-file a.png --output-file b.png --json sky', io)).resolves.toMatchObject({ exitCode: 0 });
	const result = JSON.parse(io.stdout.mock.lastCall![0]);
	expect(result.artifacts).toHaveLength(2);
	expect(result.files).toEqual(['/media-fixture/a.png', '/media-fixture/b.png']);
	expect(writeBytes.mock.calls.map(([file]) => file)).toEqual(['/media-fixture/a.png', '/media-fixture/b.png']);
	expect(JSON.parse(String(fetch.mock.lastCall?.[1]?.body))).toMatchObject({ response_format: 'b64_json' });
	expect(fetch.mock.calls).toHaveLength(2);
});

it('leaves files untouched and reports an incomplete Seedream success count with the validated artifacts', async () => {
	const fetch = vi.fn<typeof globalThis.fetch>(async () => events(
		{ type: 'image_generation.partial_succeeded', image_index: 0, b64_json: 'AQID' },
		{ type: 'image_generation.completed', usage: { generated_images: 2 } },
	));
	const writeBytes = vi.fn();
	const config = createMemoryCliConfigStore({ services: [{ name: 'studio', type: 'ark', readOnly: false, options: { apiKey: 'fixture', ...seedream } }] });
	const cli = createWebCli({ fetch, writeBytes, config, ...virtualFilePorts });
	const io = { stdout: vi.fn(), signal: new AbortController().signal };
	await expect(cli.executeLine('image gen --service studio --yes --stream --output-file a.png --json sky', io)).resolves.toMatchObject({ exitCode: 1 });
	expect(JSON.parse(io.stdout.mock.lastCall![0])).toMatchObject({
		incomplete: true, artifacts: [{ kind: 'image' }], errors: [{ code: 'generated-image-count-mismatch' }],
	});
	expect(fetch).toHaveBeenCalledOnce();
	expect(writeBytes).not.toHaveBeenCalled();
});

it('preflights existing, equivalent and nested native output paths and refuses a late-created entry', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'media-output-'));
	try {
		await mkdir(join(dir, 'folder'));
		await symlink(join(dir, 'folder'), join(dir, 'alias'), 'dir');
		await writeFile(join(dir, 'existing.png'), 'original');
		await symlink(join(dir, 'absent'), join(dir, 'dangling.png'));
		const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ created: 1, data: [{ b64_json: 'AQID' }] }));
		const readText = vi.fn(async () => '{"prompt":"sky"}');
		const config = createMemoryCliConfigStore({ services: [{ name: 'art', type: 'openai-image', readOnly: false, options: { apiKey: 'fixture', model: 'fixture' } }] });
		const ports = { paths: createNativePaths(dir), writePolicies: NATIVE_WRITE_POLICIES };
		const cli = createWebCli({ config, fetch, readText, writeBytes: writeNativeFile, ...ports });
		const io = { stdout: vi.fn(), signal: new AbortController().signal };
		await expect(cli.executeLine('image gen --service art --yes --output-file existing.png --input @in.json', io)).rejects.toThrow(/already exists/u);
		await expect(cli.executeLine('image gen --service art --yes --output-file dangling.png --input @in.json', io)).rejects.toThrow(/already exists/u);
		await expect(cli.executeLine('image gen --service art --yes --output-file folder/x.png --output-file alias/./x.png --input @in.json', io)).rejects.toThrow(/distinct/u);
		await expect(cli.executeLine('image gen --service art --yes --output-file out --output-file out/child.png --input @in.json', io)).rejects.toThrow(/folder/u);
		await expect(cli.executeLine('image gen --service art --yes --output-file a.png --output-file A.PNG --input @in.json', io)).rejects.toThrow(/distinct/u);
		expect(fetch).not.toHaveBeenCalled();
		expect(readText).not.toHaveBeenCalled();
		expect(await readdir(join(dir, 'folder'))).toEqual([]);
		const racing = createWebCli({ config, fetch, ...ports, writeBytes: async (path, bytes, options) => {
			await writeFile(path, 'late-owned', { flag: 'wx' });
			await writeNativeFile(path, bytes, options);
		} });
		await expect(racing.executeLine('image gen --service art --yes --output-file late.png sky', io)).rejects.toThrow(/already exists/u);
		expect(await readFile(join(dir, 'late.png'), 'utf8')).toBe('late-owned');
		expect(await readFile(join(dir, 'existing.png'), 'utf8')).toBe('original');
		expect(fetch).toHaveBeenCalledOnce();
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

function str(value: RequestInfo | URL) { return String(value); }
