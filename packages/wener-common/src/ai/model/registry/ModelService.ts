import type { GetModelRequest, IModelService, ListModelRequest, ModelServiceRequestOptions } from '../IModelService';
import {
	ModelCapabilities,
	type ModelCapability,
	type ModelHandler,
	type ModelHandlers,
	type ModelInput,
	type ModelOptions,
	type ModelOutput,
	type ModelStreamPart,
} from './types';

/** Explicit handlers only; unsupported capabilities never fall back to message generation. */
export class ModelService implements IModelService {
	readonly capabilities: readonly ModelCapability[];
	readonly #handlers: Readonly<ModelHandlers>;
	readonly #catalog?: Pick<IModelService, 'listModel' | 'getModel'>;

	constructor(handlers: ModelHandlers, catalog?: Pick<IModelService, 'listModel' | 'getModel'>) {
		for (const key of Object.keys(handlers)) {
			if (!ModelCapabilities.includes(key as ModelCapability)) throw new Error('Unknown model capability');
		}
		this.#handlers = Object.freeze({ ...handlers });
		this.#catalog = catalog;
		this.capabilities = Object.freeze(ModelCapabilities.filter((key) => typeof handlers[key] === 'function'));
	}

	generateMessage(input: ModelInput<'message-generation'>, options?: ModelOptions<'message-generation'>) {
		return this.invoke('message-generation', input, options);
	}
	streamMessage(
		input: ModelInput<'message-streaming'>,
		options: ModelOptions<'message-streaming'> = {},
	): ModelOutput<'message-streaming'> {
		const invoke = async (signal: AbortSignal) => this.#handler('message-streaming')(input, { ...options, signal });
		return {
			[Symbol.asyncIterator]() {
				let source: AsyncIterator<ModelStreamPart> | undefined;
				const controller = new AbortController();
				const done = { done: true, value: undefined } as const;
				let ready: Promise<void> | undefined;
				let closed = false;
				const pending = new Set<() => void>();
				let listening = false;
				const detach = () => {
					if (listening) options.signal?.removeEventListener('abort', abort);
					listening = false;
				};
				const closeSource = async () => {
					const current = source;
					source = undefined;
					await current?.return?.();
				};
				const stop = () => {
					detach();
					for (const settle of pending) settle();
					pending.clear();
					controller.abort(options.signal?.reason);
					return closeSource();
				};
				const abort = () => {
					void stop().catch(() => {});
				};
				return {
					next: () =>
						new Promise<IteratorResult<ModelStreamPart>>((resolve, reject) => {
							if (closed) return resolve(done);
							options.signal?.throwIfAborted();
							const cancel = () => (closed ? resolve(done) : reject(options.signal?.reason));
							pending.add(cancel);
							if (options.signal && !listening) {
								listening = true;
								options.signal?.addEventListener('abort', abort, { once: true });
							}
							if (!ready) {
								ready = invoke(controller.signal).then(async (stream) => {
									source = stream[Symbol.asyncIterator]();
									if (controller.signal.aborted) await closeSource();
								});
							}
							void ready
								.then(() => (controller.signal.aborted ? done : source!.next()))
								.then(
									(result) => {
										pending.delete(cancel);
										if (result.done && !pending.size) detach();
										resolve(result);
									},
									(error) => {
										pending.delete(cancel);
										if (!pending.size) detach();
										reject(error);
									},
								);
						}),
					return: async () => {
						if (!closed) {
							closed = true;
							await stop();
						}
						return done;
					},
				};
			},
		};
	}
	embed(input: ModelInput<'embedding'>, options?: ModelOptions<'embedding'>) {
		return this.invoke('embedding', input, options);
	}
	rerank(input: ModelInput<'rerank'>, options?: ModelOptions<'rerank'>) {
		return this.invoke('rerank', input, options);
	}
	generateImage(input: ModelInput<'image-generation'>, options?: ModelOptions<'image-generation'>) {
		return this.invoke('image-generation', input, options);
	}
	editImage(input: ModelInput<'image-edit'>, options?: ModelOptions<'image-edit'>) {
		return this.invoke('image-edit', input, options);
	}
	decide(input: ModelInput<'decision'>, options?: ModelOptions<'decision'>) {
		return this.invoke('decision', input, options);
	}
	countTokens(input: ModelInput<'token-count'>, options?: ModelOptions<'token-count'>) {
		return this.invoke('token-count', input, options);
	}
	async listModel(input?: ListModelRequest, options?: ModelServiceRequestOptions) {
		if (!this.#catalog) throw new Error('Unsupported model capability: listModel');
		options?.signal?.throwIfAborted();
		const result = await this.#catalog.listModel(input, options);
		options?.signal?.throwIfAborted();
		return result;
	}
	async getModel(input: GetModelRequest, options?: ModelServiceRequestOptions) {
		if (!this.#catalog) throw new Error('Unsupported model capability: getModel');
		options?.signal?.throwIfAborted();
		const result = await this.#catalog.getModel(input, options);
		options?.signal?.throwIfAborted();
		return result;
	}

	async invoke<C extends ModelCapability>(
		capability: C,
		input: ModelInput<C>,
		options: ModelOptions<C> = {},
	): Promise<ModelOutput<C>> {
		const handler = this.#handler(capability);
		options.signal?.throwIfAborted();
		const output = await handler(input, options);
		options.signal?.throwIfAborted();
		return output;
	}

	#handler<C extends ModelCapability>(capability: C): ModelHandler<C> {
		const handler = this.#handlers[capability] as ModelHandler<C> | undefined;
		if (!this.capabilities.includes(capability) || !handler)
			throw new Error(`Unsupported model capability: ${capability}`);
		return handler;
	}
}
