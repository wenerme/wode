import type {
	GetProviderRequest,
	GetRegistryModelRequest,
	ModelDescriptor,
	ModelFilter,
	ModelProviderInfo,
	ModelSelector,
	RegisteredModel,
} from './types';

export interface IModelRegistry {
	listModel(filter?: ModelFilter): readonly ModelDescriptor[];
	/** Exact provider and model ID, including disabled entries; throws on ambiguity. */
	getModel(input: GetRegistryModelRequest): ModelDescriptor | undefined;
	listProvider(): readonly ModelProviderInfo[];
	getProvider(input: GetProviderRequest): ModelProviderInfo | undefined;
	/** @deprecated Use listModel. */
	list(filter?: ModelFilter): readonly ModelDescriptor[];
	resolve(selector?: string | ModelSelector): RegisteredModel | undefined;
	require(selector?: string | ModelSelector): RegisteredModel;
}
