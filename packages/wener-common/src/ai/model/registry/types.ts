import type {
	CountTokensRequest,
	DecideRequest,
	EditImageRequest,
	EmbedRequest,
	GenerateImageRequest,
	GenerateMessageRequest,
	IModelService,
	ModelDecideResult,
	ModelEmbedResult,
	ModelImageResult,
	ModelMessageResult,
	ModelRerankResult,
	ModelServiceRequestOptions,
	ModelStreamPart,
	ModelTokenCountResult,
	RerankRequest,
} from '../IModelService';

export const ModelCapabilities = [
	'message-generation',
	'message-streaming',
	'embedding',
	'image-generation',
	'image-edit',
	'rerank',
	'decision',
	'token-count',
] as const;
export type ModelCapability = (typeof ModelCapabilities)[number];

/** A registered service already owns its model and protocol target. */
export type ModelContentRequest = GenerateMessageRequest;
export type ModelContentResult = ModelMessageResult;
export type MessageGenerationInput = ModelContentRequest;
export type MessageGenerationOutput = ModelContentResult;
export type EmbeddingInput = EmbedRequest;
export type EmbeddingOutput = ModelEmbedResult;
export type ImageGenerationInput = GenerateImageRequest;
export type ImageGenerationOutput = ModelImageResult;
export type ImageEditInput = EditImageRequest;
export type RerankInput = RerankRequest;
export type RerankOutput = ModelRerankResult;
export type DecisionInput = DecideRequest;
export type DecisionOutput = ModelDecideResult;
export type TokenCountInput = CountTokensRequest;
export type TokenCountOutput = ModelTokenCountResult;
export type ModelInvocationOptions = ModelServiceRequestOptions;
export type ModelContentOptions = ModelServiceRequestOptions;
export type { ModelImage, ModelStreamPart } from '../IModelService';
/** Every capability has its own request, result and invocation options. */
export interface ModelCapabilityMap {
	'message-generation': {
		input: MessageGenerationInput;
		output: MessageGenerationOutput;
		options: ModelContentOptions;
	};
	'message-streaming': {
		input: MessageGenerationInput;
		output: AsyncIterable<ModelStreamPart>;
		options: ModelContentOptions;
	};
	embedding: { input: EmbeddingInput; output: EmbeddingOutput; options: ModelInvocationOptions };
	'image-generation': { input: ImageGenerationInput; output: ImageGenerationOutput; options: ModelInvocationOptions };
	'image-edit': { input: ImageEditInput; output: ImageGenerationOutput; options: ModelInvocationOptions };
	rerank: { input: RerankInput; output: RerankOutput; options: ModelInvocationOptions };
	decision: { input: DecisionInput; output: DecisionOutput; options: ModelInvocationOptions };
	'token-count': { input: TokenCountInput; output: TokenCountOutput; options: ModelInvocationOptions };
}
export type ModelInput<C extends ModelCapability> = ModelCapabilityMap[C]['input'];
export type ModelOutput<C extends ModelCapability> = ModelCapabilityMap[C]['output'];
export type ModelOptions<C extends ModelCapability> = ModelCapabilityMap[C]['options'];
export type ModelHandler<C extends ModelCapability> = (
	input: ModelInput<C>,
	options: ModelOptions<C>,
) => ModelOutput<C> | Promise<ModelOutput<C>>;
export type ModelHandlers = { [C in ModelCapability]?: ModelHandler<C> };

export interface ModelDescriptor {
	readonly provider: string;
	readonly id: string;
	readonly alias?: string;
	readonly enabled: boolean;
	readonly capabilities: readonly ModelCapability[];
}
export interface ModelProviderInfo {
	readonly name: string;
}
export interface GetProviderRequest {
	name: string;
}
export interface GetRegistryModelRequest {
	provider: string;
	id: string;
}
export interface ModelRegistration extends Omit<ModelDescriptor, 'enabled'> {
	readonly enabled?: boolean;
	readonly service: IModelService & { readonly capabilities: readonly ModelCapability[] };
}
export interface RegisteredModel extends ModelDescriptor {
	readonly service: IModelService;
}
export interface ModelFilter {
	provider?: string;
	capability?: ModelCapability;
	enabled?: boolean;
}
export interface ModelSelector extends Omit<ModelFilter, 'enabled'> {
	/** Bare alias/id or provider-qualified alias/id. Resolution always excludes disabled entries. */
	model?: string;
}
export interface ModelRegistrationHandle {
	dispose(): void;
}
