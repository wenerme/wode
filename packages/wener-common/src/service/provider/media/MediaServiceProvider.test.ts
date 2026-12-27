import { ApiType } from '@wener/client/api/schema';
import { describe, expect, it, vi } from 'vitest';
import { type MediaInput, type VideoGenerationRequest, VideoSubmissionUnknown, type VideoTask, waitForVideoTask } from '../../video';
import { createArkImageService, createArkVideoService, createKlingVideoService, createOpenAIImageService } from './index';

const taskId = 'task-123';
const asset = 'https://cdn.example.test/result';
const frame = (role: 'first-frame' | 'middle-frame' | 'last-frame'): MediaInput => ({ kind: 'image', role, source: { url: `${asset}/${role}` } });
const conn = { service: 'studio', taskScope: 'project-one', apiKey: 'fictional-test-key' };
const seedance = { model: 'fixture', modelProfile: 'seedance-2.0' } as const;
const seedream = { model: 'fixture', modelProfile: 'seedream-4.0' } as const;
const profiles = [
	{
		name: 'Kling text', path: '/text-to-video/kling-4.0', query: `/tasks?task_ids=${taskId}`,
		create: (fetch: typeof globalThis.fetch, patch = {}) => createKlingVideoService({ ...conn, ...patch, fetch, apiType: ApiType.KlingTextToVideo }),
		request: { prompt: 'Sky', durationSeconds: 5, watermark: false },
		accepted: { code: 0, request_id: 'create-receipt', data: { id: taskId, status: 'submitted' } },
		task: { code: 0, data: [{ id: taskId, status: 'succeeded', outputs: [{ type: 'video', url: asset, duration: '5.0' }] }] },
	},
	{
		name: 'Kling image', path: '/image-to-video/kling-4.0', query: `/tasks?task_ids=${taskId}`,
		create: (fetch: typeof globalThis.fetch, patch = {}) => createKlingVideoService({ ...conn, ...patch, fetch, apiType: ApiType.KlingImageToVideo }),
		request: { prompt: 'Sky', inputs: [frame('first-frame'), frame('middle-frame'), frame('last-frame')], durationSeconds: 5, watermark: false },
		accepted: { code: 0, data: { id: taskId, status: 'submitted' } },
		task: { code: 0, data: [{ id: taskId, status: 'succeeded', outputs: [{ type: 'video', url: asset, duration: '5.0' }] }] },
	},
	{
		name: 'Ark ModelArk', path: '/api/v3/contents/generations/tasks', query: `/api/v3/contents/generations/tasks/${taskId}`,
		create: (fetch: typeof globalThis.fetch, patch = {}) => createArkVideoService({ ...conn, ...seedance, profile: 'modelark-ap-southeast', ...patch, fetch }),
		request: { model: 'fixture', prompt: 'Sky', durationSeconds: 5, seed: 0, generateAudio: false, returnLastFrame: false, watermark: false },
		accepted: { id: taskId },
		task: { id: taskId, status: 'succeeded', content: { video_url: asset }, duration: 5 },
	},
] satisfies { name: string; path: string; query: string; create: (fetch: typeof globalThis.fetch, patch?: object) => ReturnType<typeof createArkVideoService>; request: VideoGenerationRequest; accepted: object; task: object }[];

describe('image service SDK transport', () => {
	it('routes OpenAI image generation and Seedream to separate paths and retains artifacts/errors', async () => {
		const fetch = vi.fn<typeof globalThis.fetch>(async (input) => str(input).includes('openai')
			? Response.json({ created: 1, data: [{ b64_json: 'AQID' }, { url: asset }], output_format: 'png' })
			: Response.json({ data: [{ url: asset }, { b64_json: 'BAUG' }, { error: { code: 'fixture', message: 'Item failed' } }], usage: { generated_images: 2 } }));
		const openai = createOpenAIImageService({ apiKey: conn.apiKey, model: 'fixture', fetch });
		const ark = createArkImageService({ apiKey: conn.apiKey, ...seedream, profile: 'ark-cn-beijing', fetch });
		const a = await openai.generate({ prompt: 'Sky', count: 2, stream: false, compression: 0 });
		const b = await ark.generate({ prompt: 'Sky', maxGroupImages: 3, watermark: false, stream: false });
		expect(a.artifacts).toHaveLength(2);
		expect(b).toMatchObject({ artifacts: [{ kind: 'image', source: { url: asset } }, { kind: 'image', source: { base64: 'BAUG' } }], errors: [{ code: 'fixture' }] });
		expect(fetch.mock.calls.map(([url, init]) => [str(url), init?.method, JSON.parse(String(init?.body))])).toEqual([
			['https://api.openai.com/v1/images/generations', 'POST', { model: 'fixture', prompt: 'Sky', n: 2, stream: false, output_compression: 0 }],
			['https://ark.cn-beijing.volces.com/api/v3/images/generations', 'POST', {
				model: 'fixture', prompt: 'Sky', stream: false, watermark: false, sequential_image_generation: 'auto', sequential_image_generation_options: { max_images: 3 },
			}],
		]);
	});

	it('fails an invalid Ark image profile or nonmatching endpoint before authentication or transport', () => {
		const emit = vi.fn<typeof globalThis.fetch>();
		const connection = { ...seedream, fetch: emit, headers: { 'invalid:header': 'fixture' } };
		for (const profile of ['kling-4.0', 'bad', '__proto__']) {
			expect(() => createArkImageService({ ...connection, profile: profile as never })).toThrow('Invalid Ark regional profile');
		}
		expect(() => createArkImageService({ ...connection, profile: 'ark-cn-beijing', baseUrl: 'https://api-singapore.klingai.com/' })).toThrow(/regional profile/u);
		expect(emit).not.toHaveBeenCalled();
	});

	it('reports only the fixed redacted configuration error for header construction failures', () => {
		const emit = vi.fn<typeof globalThis.fetch>();
		const invalid: Array<{ apiKey?: string; headers?: HeadersInit }> = [
			{ apiKey: 'private-synthetic\r\nheader' },
			{ headers: { 'x-private': 'private-synthetic\r\nheader' } },
			{ apiKey: 'fixture', headers: { 'private-synthetic invalid': 'fixture' } },
		];
		for (const options of invalid) {
			for (const make of [
				() => createOpenAIImageService({ fetch: emit, ...options }),
				() => createArkImageService({ fetch: emit, ...options, ...seedream, profile: 'ark-cn-beijing' }),
				() => createKlingVideoService({ ...conn, fetch: emit, ...options, apiType: ApiType.KlingTextToVideo }),
			]) {
				let failure: unknown;
				try { make(); } catch (error) { failure = error; }
				expect(failure).toBeInstanceOf(TypeError);
				expect(failure).toHaveProperty('message', 'Invalid media service authentication or headers');
				expect(failure).not.toHaveProperty('cause');
			}
		}
		expect(emit).not.toHaveBeenCalled();
	});

	it('requires an explicit Ark model binding and rejects differing request models without sending', async () => {
		const fetch = vi.fn<typeof globalThis.fetch>();
		const connection = { profile: 'modelark-ap-southeast' as const, fetch, ...conn };
		expect(() => createArkImageService({ ...connection, model: 'fixture', modelProfile: 'new-unknown' as never })).toThrow(/capability profile/u);
		for (const fields of [{}, { model: 'fixture' }, { modelProfile: seedance.modelProfile }, { ...seedance, modelProfile: 'new-unknown' as never }]) {
			const service = createArkVideoService({ ...connection, ...fields });
			await expect(service.generate({ prompt: 'sky', model: 'fixture' })).rejects.toThrow(/capability profile/u);
		}
		const image = createArkImageService({ ...connection, ...seedream });
		const video = createArkVideoService({ ...connection, ...seedance });
		await expect(image.generate({ prompt: 'sky', model: 'override' })).rejects.toThrow(/^model:/u);
		await expect(video.generate({ prompt: 'sky', model: 'override' })).rejects.toThrow(/^model:/u);
		expect(fetch).not.toHaveBeenCalled();
	});
});

function str(input: RequestInfo | URL) { return String(input); }

describe.each(profiles)('$name SDK video service', (profile) => {
	it('submits once, queries the same task after same-scope rotation, and rejects changed domains', async () => {
		const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
			const target = new URL(str(url));
			expect(target.pathname + target.search).toBe(init?.method === 'POST' ? profile.path : profile.query);
			return Response.json(init?.method === 'POST' ? profile.accepted : profile.task, {
				headers: { 'x-request-id': 'fixture-header-request-id' },
			});
		});
		const service = profile.create(fetch);
		const receipt = await service.generate(profile.request);
		expect(receipt.ref).toMatchObject({ service: 'studio', taskId, binding: { taskScope: 'project-one' } });
		expect(JSON.stringify(receipt.ref)).not.toContain(conn.apiKey);
		const restored = JSON.parse(JSON.stringify(receipt.ref));
		const changed = profile.create(fetch, { taskScope: 'other-account' });
		await expect(changed.getTask(restored)).rejects.toThrow(/does not match/u);
		await expect(profile.create(fetch, { service: 'other' }).getTask(restored)).rejects.toThrow(/does not match/u);
		expect(fetch).toHaveBeenCalledOnce();
		const rotated = profile.create(fetch, { apiKey: 'rotated-fixture', readOnly: true });
		const task = await rotated.getTask(restored);
		expect(task).toMatchObject({ ref: restored, requestId: 'fixture-header-request-id', status: 'succeeded', artifacts: [{ kind: 'video', source: { url: asset } }] });
		expect(new Headers(fetch.mock.lastCall![1]?.headers).get('authorization')).toBe('Bearer rotated-fixture');
		await expect(rotated.generate(profile.request)).rejects.toThrow(/read-only/u);
		expect(fetch.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'GET']);
	});

	it('delivers a validated receipt on late abort, but an unacknowledged submit is unknown and not repeated', async () => {
		const controller = new AbortController();
		const onAccepted = vi.fn();
		const fetch = vi.fn<typeof globalThis.fetch>(async () => {
			const response = new Response();
			response.json = async () => { controller.abort(); return profile.accepted; };
			return response;
		});
		const receipt = await profile.create(fetch, { onAccepted }).generate(profile.request, { signal: controller.signal });
		expect(receipt.ref.taskId).toBe(taskId);
		expect(onAccepted).toHaveBeenCalledExactlyOnceWith('studio', receipt);
		expect(fetch).toHaveBeenCalledOnce();
		const lost = vi.fn<typeof globalThis.fetch>(async () => { throw new Error('Connection lost without an acknowledgement'); });
		await expect(profile.create(lost).generate(profile.request)).rejects.toBeInstanceOf(VideoSubmissionUnknown);
		expect(lost).toHaveBeenCalledOnce();
	});

	it('preflights the local ref before creating, and accepts valid configured service names without a 128-character cap', async () => {
		const emit = vi.fn<typeof globalThis.fetch>(async () => Response.json(profile.accepted));
		for (const service of ['studio:bad', 'bad name', '.hidden']) {
			await expect(profile.create(emit, { service }).generate(profile.request)).rejects.toThrow(/reference context/u);
		}
		expect(emit).not.toHaveBeenCalled();
		const service = 's'.repeat(160);
		await expect(profile.create(emit, { service }).generate(profile.request)).resolves.toMatchObject({ ref: { service } });
		expect(emit).toHaveBeenCalledOnce();
	});
});

it('queries and waits for the original Ark task with no creation model, still requiring its authenticated domain', async () => {
	const profile = 'modelark-ap-southeast';
	const fetch = vi.fn<typeof globalThis.fetch>(async (_url, init) => Response.json(init?.method === 'POST'
		? { id: taskId } : { id: taskId, status: 'succeeded', content: { video_url: asset } }));
	const { ref } = await createArkVideoService({ ...conn, profile, ...seedance, fetch }).generate({ prompt: 'sky' });
	const options = { ...conn, profile, apiKey: 'rotated-fixture', readOnly: true, fetch } as const;
	const reader = createArkVideoService(options);
	await expect(reader.generate({ prompt: 'sky' })).rejects.toThrow(/read-only/u);
	await expect(createArkVideoService({ ...options, profile: 'ark-cn-beijing' }).getTask(ref)).rejects.toThrow(/does not match/u);
	await expect(createArkVideoService({ ...options, taskScope: 'other-project' }).getTask(ref)).rejects.toThrow(/does not match/u);
	await expect(createArkVideoService({ ...options, service: 'other' }).getTask(ref)).rejects.toThrow(/does not match/u);
	await expect(reader.getTask({ ...ref, apiType: ApiType.KlingTextToVideo })).rejects.toThrow(/does not match/u);
	await expect(reader.getTask({ ...ref, binding: { ...ref.binding, endpoint: 'https://example.test/' } })).rejects.toThrow(/does not match/u);
	expect(() => createArkVideoService({ ...options, apiKey: undefined })).toThrow(/authentication/u);
	expect(() => createArkVideoService({ ...options, baseUrl: 'https://example.test/' })).toThrow(/regional profile/u);
	expect(fetch).toHaveBeenCalledOnce();
	const expected = { ref, status: 'succeeded', artifacts: [{ kind: 'video', source: { url: asset } }] };
	await expect(reader.getTask(ref)).resolves.toMatchObject(expected);
	await expect(waitForVideoTask((current, call) => reader.getTask(current, call), ref)).resolves.toMatchObject(expected);
	expect(fetch.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'GET', 'GET']);
	for (const [url, init] of fetch.mock.calls.slice(1)) {
		expect(str(url)).toBe(`https://ark.ap-southeast.bytepluses.com/api/v3/contents/generations/tasks/${taskId}`);
		expect(new Headers(init?.headers).get('authorization')).toBe('Bearer rotated-fixture');
		expect(init?.body).toBeUndefined();
	}
});

it('rejects Ark region switches before query and bounds waits even when a supplied query ignores cancellation', async () => {
	const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ id: taskId }));
	const asia = createArkVideoService({ ...conn, ...seedance, profile: 'modelark-ap-southeast', fetch });
	const receipt = await asia.generate({ prompt: 'sky' });
	const china = createArkVideoService({ ...conn, ...seedance, profile: 'ark-cn-beijing', fetch });
	await expect(china.getTask(receipt.ref)).rejects.toThrow(/does not match/u);
	await expect(createArkVideoService({ ...conn, ...seedance, taskScope: undefined, profile: 'ark-cn-beijing', fetch })
		.generate({ prompt: 'sky' })).rejects.toThrow(/taskScope/u);
	expect(fetch).toHaveBeenCalledOnce();
	const hanging = vi.fn(() => new Promise<VideoTask>(() => {}));
	await expect(waitForVideoTask(hanging, receipt.ref, { timeoutMs: 20, pollMs: 2 })).rejects.toMatchObject({
		reason: 'timeout', ref: receipt.ref,
	});
	expect(hanging).toHaveBeenCalledOnce();
	const blocking = vi.fn(async () => {
		const until = performance.now() + 35;
		while (performance.now() < until) { /* verify deadline even when the timer cannot run yet */ }
		return { ...receipt, status: 'succeeded' as const };
	});
	await expect(waitForVideoTask(blocking, receipt.ref, { timeoutMs: 15 })).rejects.toMatchObject({ reason: 'timeout', ref: receipt.ref });
	expect(blocking).toHaveBeenCalledOnce();
	const invalid = vi.fn(async () => ({ ...receipt, status: 'not-a-status' as never }));
	await expect(waitForVideoTask(invalid, receipt.ref)).rejects.toThrow(/status/u);
	expect(invalid).toHaveBeenCalledOnce();
});

it('does not change the auth, permission or task scope when the caller mutates its original SDK options', async () => {
	const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ id: taskId }));
	const options = { ...conn, ...seedance, profile: 'modelark-ap-southeast' as const, readOnly: false, fetch };
	const sdk = createArkVideoService(options);
	options.taskScope = 'changed-domain';
	options.apiKey = 'changed-key';
	options.readOnly = true;
	const created = await sdk.generate({ prompt: 'sky' });
	expect(created.ref.binding.taskScope).toBe(conn.taskScope);
	expect(new Headers(fetch.mock.lastCall![1]?.headers).get('authorization')).toBe(`Bearer ${conn.apiKey}`);
	const wrong = vi.fn(async () => ({ ...created, status: 'succeeded' as const, ref: { ...created.ref, taskId: 'wrong' } }));
	await expect(waitForVideoTask(wrong, created.ref)).rejects.toThrow(/different task ref/u);
	expect(wrong).toHaveBeenCalledOnce();
});
