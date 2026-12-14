import type { FetchLike } from '@wener/utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertValidFeishuWebhookUrl, FEISHU_WEBHOOK_MAX_RESPONSE_BYTES, sendWebhook } from './sendWebhook';

afterEach(() => {
	vi.clearAllTimers();
	vi.useRealTimers();
});

describe('sendWebhook 安全基线', () => {
	it.each([
		'http://open.feishu.cn/open-apis/bot/v2/hook/secret-token',
		'ftp://open.feishu.cn/hook/secret-token',
		'file:///etc/passwd',
		'https://user:pass@open.feishu.cn/open-apis/bot/v2/hook/secret-token',
		'https://user@open.feishu.cn/open-apis/bot/v2/hook/secret-token',
		'not-a-valid-url',
	])('拒绝非 https 或含 userinfo 的 webhook URL (%s) 且不回显地址', async (badUrl) => {
		const fetch = vi.fn<FetchLike>();
		expect(() => assertValidFeishuWebhookUrl(badUrl)).toThrow();
		const err = await sendWebhook({ url: badUrl, text: 'hello', fetch }).catch((e: unknown) => e);
		expect(err).toBeInstanceOf(Error);
		const message = (err as Error).message;
		expect(message).not.toContain('secret-token');
		expect(message).not.toContain('user:pass');
		expect(fetch).not.toHaveBeenCalled();
	});

	it('请求强制传递 redirect: error 与 AbortSignal，且 3xx 响应直接拒绝', async () => {
		const fetch = vi.fn<FetchLike>(async () => Response.json({ code: 0, msg: 'success', data: {} }));
		const controller = new AbortController();
		const res = await sendWebhook({
			url: 'https://open.feishu.cn/open-apis/bot/v2/hook/fixture',
			text: 'hello',
			fetch,
			signal: controller.signal,
		});
		expect(res).toMatchObject({ code: 0 });
		const [, init] = fetch.mock.calls[0]!;
		expect(init?.redirect).toBe('error');
		expect(init?.signal).toBeInstanceOf(AbortSignal);
		expect(init?.signal?.aborted).toBe(false);
		controller.abort();
		expect(init?.signal?.aborted).toBe(true);

		const redirectFetch = vi.fn<FetchLike>(
			async () => new Response(null, { status: 302, headers: { location: 'https://evil.test/' } }),
		);
		await expect(
			sendWebhook({
				url: 'https://open.feishu.cn/open-apis/bot/v2/hook/fixture',
				text: 'hello',
				fetch: redirectFetch,
			}),
		).rejects.toThrow('redirect rejected');
	});

	it('拒绝超大响应体（Content-Length 超限与流式超 64 KiB 均中止读取）', async () => {
		const headerTooLargeFetch = vi.fn<FetchLike>(
			async () =>
				new Response(JSON.stringify({ code: 0 }), {
					status: 200,
					headers: {
						'content-type': 'application/json',
						'content-length': String(FEISHU_WEBHOOK_MAX_RESPONSE_BYTES + 1),
					},
				}),
		);
		await expect(
			sendWebhook({
				url: 'https://open.feishu.cn/open-apis/bot/v2/hook/fixture',
				text: 'hello',
				fetch: headerTooLargeFetch,
			}),
		).rejects.toThrow(`exceeds ${FEISHU_WEBHOOK_MAX_RESPONSE_BYTES} bytes`);

		let cancelled = false;
		const stream = new ReadableStream<Uint8Array>({
			pull(controller) {
				controller.enqueue(new Uint8Array(16 * 1024));
			},
			cancel() {
				cancelled = true;
			},
		});
		const streamTooLargeFetch = vi.fn<FetchLike>(async () => new Response(stream, { status: 200 }));
		await expect(
			sendWebhook({
				url: 'https://open.feishu.cn/open-apis/bot/v2/hook/fixture',
				text: 'hello',
				fetch: streamTooLargeFetch,
			}),
		).rejects.toThrow(`exceeds ${FEISHU_WEBHOOK_MAX_RESPONSE_BYTES} bytes`);
		expect(cancelled).toBe(true);
	});

	it('超时通过 AbortSignal.any 中止请求且不泄露定时器', async () => {
		vi.useFakeTimers();
		let seenSignal: AbortSignal | undefined;
		const hangingFetch = vi.fn<FetchLike>(
			(_url, init) =>
				new Promise<Response>((_resolve, reject) => {
					seenSignal = init?.signal ?? undefined;
					seenSignal?.addEventListener('abort', () => reject(seenSignal!.reason), { once: true });
				}),
		);
		const external = new AbortController();
		const pending = sendWebhook({
			url: 'https://open.feishu.cn/open-apis/bot/v2/hook/fixture',
			text: 'hello',
			fetch: hangingFetch,
			signal: external.signal,
			timeoutMs: 50,
		});
		const rejected = expect(pending).rejects.toMatchObject({ name: 'TimeoutError' });
		await vi.advanceTimersByTimeAsync(49);
		expect(seenSignal?.aborted).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		await rejected;
		expect(seenSignal?.aborted).toBe(true);
		expect(external.signal.aborted).toBe(false);
		expect(vi.getTimerCount()).toBe(0);
	});
});
