import type {
	GenerateMessage,
	GenerateMessageDiagnostic,
	GenerateMessageResponse,
	GenerateMessageResponseFormat,
	GenerateMessageUsage,
} from '@wener/client/api/generate-message/adapter';
import type { ApiType } from '@wener/client/api/schema';

export type ModelServiceRequestOptions = Readonly<{ signal?: AbortSignal }>;

export interface GenerateMessageRequest {
	messages: GenerateMessage[];
	system?: string;
	temperature?: number;
	topP?: number;
	maxOutputTokens?: number;
	responseFormat?: GenerateMessageResponseFormat;
}

export interface ModelMessageResult {
	text: string;
	model?: string;
	response: GenerateMessageResponse;
	usage?: GenerateMessageUsage;
	diagnostics: GenerateMessageDiagnostic[];
}

export type ModelStreamPart = { type: 'text-delta'; delta: string } | { type: 'finish'; result: ModelMessageResult };

export interface EmbedRequest {
	input: string | readonly string[];
	dimensions?: number;
}

export interface ModelEmbedResult {
	embeddings: number[][];
	model?: string;
	usage?: { inputTokens: number };
}

export interface RerankRequest {
	query: string;
	documents: readonly string[];
	topN?: number;
}

export interface ModelRerankResult {
	results: Array<{ index: number; score: number }>;
}

export interface DecideRequest {
	input: string;
	choices: readonly string[];
}

export interface ModelDecideResult {
	decision: string;
	reason?: string;
	confidence?: number;
}

export interface GenerateImageRequest {
	prompt: string;
	count?: number;
	width?: number;
	height?: number;
}

export type ModelImage = { url: string; mediaType?: string } | { data: Uint8Array; mediaType: string };

export interface EditImageRequest extends GenerateImageRequest {
	images: readonly ModelImage[];
	mask?: ModelImage;
}

export interface ModelImageResult {
	images: ModelImage[];
	model?: string;
}

export interface CountTokensRequest {
	messages: GenerateMessageRequest['messages'];
	system?: string;
}

export interface ModelTokenCountResult {
	inputTokens: number;
}

export interface ModelInfo {
	id: string;
	title?: string;
	description?: string;
	ownedBy?: string;
	createdAt?: number;
	apis?: ApiType[];
	inputs?: string[];
	outputs?: string[];
	contextWindow?: number;
	maxOutputTokens?: number;
	supportedParameters?: string[];
}

export interface ListModelRequest {
	refresh?: boolean;
}

export interface ModelListResult {
	models: ModelInfo[];
}

export interface GetModelRequest {
	id: string;
}

export interface IModelService {
	generateMessage(input: GenerateMessageRequest, options?: ModelServiceRequestOptions): Promise<ModelMessageResult>;
	streamMessage(input: GenerateMessageRequest, options?: ModelServiceRequestOptions): AsyncIterable<ModelStreamPart>;
	embed(input: EmbedRequest, options?: ModelServiceRequestOptions): Promise<ModelEmbedResult>;
	rerank(input: RerankRequest, options?: ModelServiceRequestOptions): Promise<ModelRerankResult>;
	decide(input: DecideRequest, options?: ModelServiceRequestOptions): Promise<ModelDecideResult>;
	generateImage(input: GenerateImageRequest, options?: ModelServiceRequestOptions): Promise<ModelImageResult>;
	editImage(input: EditImageRequest, options?: ModelServiceRequestOptions): Promise<ModelImageResult>;
	countTokens(input: CountTokensRequest, options?: ModelServiceRequestOptions): Promise<ModelTokenCountResult>;
	listModel(input?: ListModelRequest, options?: ModelServiceRequestOptions): Promise<ModelListResult>;
	getModel(input: GetModelRequest, options?: ModelServiceRequestOptions): Promise<ModelInfo>;
}
