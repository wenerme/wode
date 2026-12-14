import { type FetchLike, hmac } from '@wener/utils';

export const FEISHU_WEBHOOK_MAX_RESPONSE_BYTES = 64 * 1024;
export const FEISHU_WEBHOOK_DEFAULT_TIMEOUT_MS = 30_000;

/** 仅允许无凭据的 HTTPS Webhook URL；错误文案绝不回显原始 URL。 */
export function assertValidFeishuWebhookUrl(rawUrl: string): URL {
	let parsed: URL;
	try {
		parsed = new URL(rawUrl);
	} catch {
		throw new Error('Invalid Feishu webhook URL');
	}
	if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) {
		throw new Error('Feishu webhook URL must be a credential-free HTTPS URL');
	}
	return parsed;
}

export type FeishuWebhookMessagePayload = MessageTypeContent & {
	timestamp?: string;
	sign?: string;
};

type MessageTypeContent =
	| {
			msg_type: 'text';
			content: {
				text: string;
			};
	  }
	| {
			msg_type: 'image';
			content: {
				image_key: string;
			};
	  }
	| {
			msg_type: 'interactive';
			card: {
				elements: MessageTag[];
				header?: {
					title: {
						content: string;
						tag: 'plain_text';
					};
				};
			};
	  }
	| {
			msg_type: 'share_chat'; // 发送群名片
			content: {
				share_chat_id: string;
			};
	  }
	| {
			msg_type: 'post';
			content: {
				post: {
					zh_cn: {
						title?: string;
						content: Array<Array<MessageTag>>;
					};
				};
			};
	  };

type MessageTag =
	| {
			tag: 'text';
			text: string;
	  }
	| {
			tag: 'a';
			text: string;
			href: string;
	  }
	| {
			tag: 'at';
			// open_id
			user_id: string;
	  }
	| {
			tag: 'div';
			text: TextLikeContent;
	  }
	| {
			tag: 'button';
			text: TextLikeContent;
			url: string;
			type: string;
			value: Record<string, any>;
	  }
	| {
			tag: 'action';
			actions: Array<MessageTag>;
	  };

type TextLikeContent =
	| string
	| {
			content: string;
			tag: 'lark_md' | 'plain_text';
	  };

export interface BotHookResponse {
	StatusCode: number;
	StatusMessage: string;
	code: number; // 0
	msg: string; // success
	data: Record<string, any>;
}

export async function sendWebhook({
	url,
	secret,
	markdown,
	text,
	payload,
	fetch = globalThis.fetch,
	signal,
	timeoutMs = FEISHU_WEBHOOK_DEFAULT_TIMEOUT_MS,
	maxResponseBytes = FEISHU_WEBHOOK_MAX_RESPONSE_BYTES,
}: {
	url: string;
	secret?: string;
	// syntax https://open.feishu.cn/document/common-capabilities/message-card/message-cards-content/using-markdown-tags
	markdown?: string;
	text?: string;
	fetch?: FetchLike;
	payload?: FeishuWebhookMessagePayload;
	signal?: AbortSignal;
	timeoutMs?: number;
	maxResponseBytes?: number;
}) {
	assertValidFeishuWebhookUrl(url);
	if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1) {
		throw new Error('Invalid Feishu webhook timeout');
	}
	if (!Number.isSafeInteger(maxResponseBytes) || maxResponseBytes < 1) {
		throw new Error('Invalid Feishu webhook response byte limit');
	}
	const responseLimit = Math.min(maxResponseBytes, FEISHU_WEBHOOK_MAX_RESPONSE_BYTES);
	if (!payload) {
		if (markdown) {
			payload = {
				msg_type: 'interactive',
				card: {
					elements: [
						{
							tag: 'div',
							text: {
								content: markdown,
								tag: 'lark_md',
							},
						},
					],
				},
			};
		} else if (text) {
			payload = {
				msg_type: 'text',
				content: {
					text,
				},
			};
		}
	}
	if (!payload) {
		throw new Error('No payload');
	}

	signal?.throwIfAborted();
	let data: FeishuWebhookMessagePayload = payload;
	if (secret) {
		const timestamp = `${Math.floor(Date.now() / 1000)}`;
		const sign = await createSign(secret, timestamp);
		data = {
			timestamp,
			sign,
			...data,
		};
	}

	const timeoutController = new AbortController();
	const effectiveSignal = signal ? AbortSignal.any([signal, timeoutController.signal]) : timeoutController.signal;
	const timer = setTimeout(() => {
		const error = new Error('Feishu webhook request timed out');
		error.name = 'TimeoutError';
		timeoutController.abort(error);
	}, timeoutMs);
	try {
		effectiveSignal.throwIfAborted();
		const res = await fetch(url, {
			method: 'POST',
			body: JSON.stringify(data),
			headers: {
				'Content-Type': 'application/json',
			},
			redirect: 'error',
			signal: effectiveSignal,
		});
		if (res.status >= 300 && res.status < 400) {
			await res.body?.cancel().catch(() => undefined);
			throw new Error(`Feishu webhook redirect rejected (HTTP ${res.status})`);
		}
		if (!res.ok) {
			await res.body?.cancel().catch(() => undefined);
			throw new Error(`Feishu webhook failed with HTTP ${res.status}`);
		}
		const rawText = await readBoundedWebhookText(res, responseLimit, effectiveSignal);
		let out: BotHookResponse;
		try {
			out = JSON.parse(rawText) as BotHookResponse;
		} catch {
			throw new Error('Invalid Feishu webhook JSON response');
		}
		if (out.code !== 0) {
			throw Object.assign(new Error(`FeishuWebhook(${out.code}) ${out.msg}`), { payload: out });
		}
		return out;
	} finally {
		clearTimeout(timer);
	}
}

async function readBoundedWebhookText(response: Response, maxBytes: number, signal: AbortSignal): Promise<string> {
	signal.throwIfAborted();
	const declaredLength = Number(response.headers.get('content-length'));
	if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
		await response.body?.cancel().catch(() => undefined);
		throw new Error(`Feishu webhook response exceeds ${maxBytes} bytes`);
	}
	if (!response.body) {
		const bytes = new Uint8Array(await response.arrayBuffer());
		signal.throwIfAborted();
		if (bytes.byteLength > maxBytes) {
			throw new Error(`Feishu webhook response exceeds ${maxBytes} bytes`);
		}
		return new TextDecoder().decode(bytes);
	}
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	try {
		while (true) {
			const part = await readWebhookChunk(reader, signal);
			if (part.done) break;
			size += part.value.byteLength;
			if (size > maxBytes) {
				await reader.cancel().catch(() => undefined);
				throw new Error(`Feishu webhook response exceeds ${maxBytes} bytes`);
			}
			chunks.push(part.value);
		}
	} finally {
		reader.releaseLock();
	}
	const bytes = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return new TextDecoder().decode(bytes);
}

function readWebhookChunk(
	reader: ReadableStreamDefaultReader<Uint8Array>,
	signal: AbortSignal,
): ReturnType<ReadableStreamDefaultReader<Uint8Array>['read']> {
	if (signal.aborted) return Promise.reject(signal.reason ?? new Error('Feishu webhook request aborted'));
	return new Promise((resolve, reject) => {
		const onAbort = () => {
			void reader.cancel().catch(() => undefined);
			reject(signal.reason ?? new Error('Feishu webhook request aborted'));
		};
		signal.addEventListener('abort', onAbort, { once: true });
		reader.read().then(
			(value) => {
				signal.removeEventListener('abort', onAbort);
				resolve(value);
			},
			(error) => {
				signal.removeEventListener('abort', onAbort);
				reject(error);
			},
		);
	});
}

export async function createSign(secret: string, timestamp: number | string) {
	// https://open.feishu.cn/document/ukTMukTMukTM/ucTM5YjL3ETO24yNxkjN#348211be
	const stringToSign = `${timestamp}\n${secret}`;
	return await hmac('sha256', stringToSign, '', 'base64');
	// const hmac = createHmac('sha256', stringToSign);
	// hmac.update('');
	// return hmac.digest('base64');
}
