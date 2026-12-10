import { z } from 'zod';

const wireString = z.string().min(1);

// Jina AI POST /v1/rerank wire protocol (text, v3/v3.5, and multimodal m0 rerankers).
export const JinaRerankUsageSchema = z.looseObject({
	total_tokens: z.number().int().nonnegative().describe('Total number of tokens processed'),
	prompt_tokens: z.number().int().nonnegative().optional().describe('Number of prompt tokens processed'),
});
export type JinaRerankUsage = z.infer<typeof JinaRerankUsageSchema>;

export const JinaRerankTextDocSchema = z.looseObject({
	text: z.string().describe('Text content'),
});
export type JinaRerankTextDoc = z.infer<typeof JinaRerankTextDocSchema>;

export const JinaRerankImageDocSchema = z.looseObject({
	image: z.string().describe('Image URL or base64-encoded string'),
});
export type JinaRerankImageDoc = z.infer<typeof JinaRerankImageDocSchema>;

export const JinaRerankDocumentSchema = z.union([
	z.string(),
	JinaRerankTextDocSchema,
	JinaRerankImageDocSchema,
	z.looseObject({}),
]);
export type JinaRerankDocument = z.infer<typeof JinaRerankDocumentSchema>;

export const JinaRerankQuerySchema = z.union([wireString, JinaRerankTextDocSchema, JinaRerankImageDocSchema]);
export type JinaRerankQuery = z.infer<typeof JinaRerankQuerySchema>;

export const JinaRerankRequestSchema = z.looseObject({
	model: wireString.describe('Reranking model identifier'),
	query: JinaRerankQuerySchema.describe('Search query to rank documents against'),
	documents: z.array(JinaRerankDocumentSchema).min(1).describe('Documents to rank'),
	top_n: z.number().int().positive().nullish().describe('Maximum number of top results to return'),
	return_documents: z.boolean().nullish().describe('Include document content in each result'),
	// Model-specific ceilings (e.g. 8192 on v3/v3.5) are enforced upstream so wire validation stays future-proof.
	max_doc_length: z.number().int().positive().nullish().describe('Maximum tokens per document'),
	return_embeddings: z.boolean().nullish().describe('Include document embeddings alongside relevance scores'),
});
export type JinaRerankRequest = z.infer<typeof JinaRerankRequestSchema>;

export const JinaRerankResultSchema = z.looseObject({
	index: z.number().int().nonnegative().describe('Original index of the document in the input list'),
	relevance_score: z.number().describe('Relevance score; higher is more relevant'),
	document: JinaRerankDocumentSchema.nullish().describe('Document content when return_documents is enabled'),
	embedding: z.array(z.number()).nullish().describe('Document embedding when return_embeddings is enabled'),
});
export type JinaRerankResult = z.infer<typeof JinaRerankResultSchema>;

export const JinaRerankResponseSchema = z.looseObject({
	model: z.string().optional().describe('Model used for reranking'),
	object: z.string().optional().describe('Object type, typically list'),
	results: z.array(JinaRerankResultSchema).describe('Ranked documents sorted by relevance score descending'),
	usage: JinaRerankUsageSchema.optional().describe('Token usage statistics'),
});
export type JinaRerankResponse = z.infer<typeof JinaRerankResponseSchema>;
