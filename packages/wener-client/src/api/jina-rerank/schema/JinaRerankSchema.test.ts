import { JinaRerankRequestSchema, JinaRerankResponseSchema } from '@wener/client/api/jina-rerank/schema';
import { describe, expect, test } from 'vitest';
import * as api from '../../index';

test('API 根入口与 Jina 协议子路径导出同一 schema', () => {
	expect(api.JinaRerankRequestSchema).toBe(JinaRerankRequestSchema);
	expect(api.JinaRerankResponseSchema).toBe(JinaRerankResponseSchema);
});

describe('Jina Rerank schemas', () => {
	test('解析文本、对象、多模态图片文档与 v3/m0 请求字段', () => {
		expect(
			JinaRerankRequestSchema.parse({
				model: 'jina-reranker-v3',
				query: 'q',
				documents: ['a', { text: 'b', title: 't' }, { image: 'https://example.test/a.png' }],
				top_n: 2,
				return_documents: true,
				max_doc_length: 2048,
				return_embeddings: true,
				extra_param: 'keep',
			}),
		).toMatchObject({
			model: 'jina-reranker-v3',
			top_n: 2,
			max_doc_length: 2048,
			return_embeddings: true,
			extra_param: 'keep',
		});

		expect(
			JinaRerankRequestSchema.parse({
				model: 'jina-reranker-m0',
				query: { image: 'https://example.test/q.png' },
				documents: [{ image: 'https://example.test/d.png' }, { pdf: 'future-doc' }],
				top_n: null,
				return_documents: null,
			}),
		).toMatchObject({
			query: { image: 'https://example.test/q.png' },
			documents: [{ image: 'https://example.test/d.png' }, { pdf: 'future-doc' }],
			top_n: null,
		});
	});

	test('拒绝空文档列表与缺失 query', () => {
		expect(JinaRerankRequestSchema.safeParse({ model: 'm', query: 'q', documents: [] }).success).toBe(false);
		expect(JinaRerankRequestSchema.safeParse({ model: 'm', documents: ['a'] }).success).toBe(false);
	});

	test('只应用 OpenAPI 声明的 query 与整数边界，不补文档默认值', () => {
		const request = { model: 'jina-reranker-v3.5', query: '', documents: ['a'], top_n: 2 ** 53 };
		expect(JinaRerankRequestSchema.parse(request)).toStrictEqual(request);
		expect(JinaRerankRequestSchema.safeParse({ ...request, top_n: 0 }).success).toBe(false);
		const response = {
			model: request.model,
			results: [{ index: -1, relevance_score: 0 }],
			usage: { total_tokens: 2 ** 53, extension: 'keep' },
		};
		expect(JinaRerankResponseSchema.parse(response)).toStrictEqual(response);
	});

	test('解析字符串/对象/图片/null 文档与 embedding 响应', () => {
		expect(
			JinaRerankResponseSchema.parse({
				model: 'jina-reranker-v3',
				object: 'list',
				results: [
					{ index: 1, relevance_score: 0.9, document: { text: 'b' }, embedding: [0.1, 0.2] },
					{ index: 0, relevance_score: 0.4, document: 'a', embedding: null },
					{ index: 2, relevance_score: 0.2, document: { image: 'https://example.test/a.png' } },
					{ index: 3, relevance_score: 0.1, document: null },
				],
				usage: { total_tokens: 128 },
			}),
		).toMatchObject({
			object: 'list',
			results: [
				{ index: 1, relevance_score: 0.9, embedding: [0.1, 0.2] },
				{ index: 0, document: 'a', embedding: null },
				{ index: 2, document: { image: 'https://example.test/a.png' } },
				{ index: 3, document: null },
			],
			usage: { total_tokens: 128 },
		});
	});
});
