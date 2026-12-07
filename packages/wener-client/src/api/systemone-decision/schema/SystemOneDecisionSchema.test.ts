import { describe, expect, expectTypeOf, test } from 'vitest';
import {
	countSystemOneDecisionImages,
	replaceSystemOneDecisionImages,
	SystemOneDecisionRequestSchema,
	SystemOneDecisionResponseSchema,
	SystemOneKnownDecisionAnswerSchema,
	systemOneDecisionUsesImages,
} from '../../index';

describe('SystemOne Decision schemas', () => {
	test('解析三类问题、结构化 instructions 与可选 criteria', () => {
		const request = SystemOneDecisionRequestSchema.parse({
			model: 'jev-1.13.0',
			state: { subject: 'Refund request', plan: 'enterprise' },
			questions: {
				escalate: { type: 'noul', instructions: 'Should `subject` escalate?', criteria: { true: 'urgent' } },
				team: {
					type: 'choice',
					instructions: ['Route to the right team'],
					criteria: { billing: 'Invoices and refunds', support: null },
				},
				urgency: { type: 'score', instructions: 'Rate urgency', criteria: ['low', 'medium', 'high'] },
			},
			extra: true,
		});
		expect(request).toMatchObject({ model: 'jev-1.13.0', extra: true });
		expect(
			SystemOneDecisionRequestSchema.parse({ state: ['a', 'b'], questions: { q: { type: 'noul', instructions: 'x' } } })
				.state,
		).toEqual(['a', 'b']);
	});

	test.each([
		['缺少 state', { questions: { q: { type: 'noul', instructions: 'x' } } }],
		['空 questions', { state: 'x', questions: {} }],
		['问题缺 type', { state: 'x', questions: { q: { instructions: 'x' } } }],
		['问题 type 为空', { state: 'x', questions: { q: { type: '', instructions: 'x' } } }],
		['choice 无选项', { state: 'x', questions: { q: { type: 'choice', instructions: 'x', criteria: {} } } }],
		['score 只有一级', { state: 'x', questions: { q: { type: 'score', instructions: 'x', criteria: ['a'] } } }],
		['box 缺少 instructions', { state: 'x', questions: { q: { type: 'box' } } }],
		['assets 不是对象', { state: 'x', questions: { q: { type: 'box', instructions: 'x' } }, assets: [] }],
		['state 为数字', { state: 1, questions: { q: { type: 'noul', instructions: 'x' } } }],
	])('拒绝%s', (_name, value) => {
		expect(SystemOneDecisionRequestSchema.safeParse(value).success).toBe(false);
	});

	test('拒绝空 questions 或空 choice criteria 时保留对应字段路径', () => {
		const failures = [
			SystemOneDecisionRequestSchema.safeParse({ state: 'x', questions: {} }),
			SystemOneDecisionRequestSchema.safeParse({
				state: 'x',
				questions: { q: { type: 'choice', instructions: 'x', criteria: {} } },
			}),
		];
		expect(failures.map((result) => result.error?.issues[0]?.path)).toEqual([
			['questions'],
			['questions', 'q', 'criteria'],
		]);
	});

	test('解析三类答案及官方/托管版/OpenRouter usage', () => {
		expect(
			SystemOneDecisionResponseSchema.parse({
				model: 'jev-1.13.0',
				answers: {
					escalate: { type: 'noul', noul: 0.94 },
					team: { type: 'choice', choice: 'billing', probabilities: { billing: 0.9, support: 0.1 }, confidence: 0.8 },
					urgency: {
						type: 'score',
						score: 1.7,
						legend: { '0': 'low', '1': 'medium', '2': 'high' },
						probabilities: { '0': 0.1, '1': 0.2, '2': 0.7 },
						confidence: 0.7,
					},
				},
				usage: { input_tokens: 120, output_tokens: 15, cost_usd: 0.001, credits_remaining_usd: 9.999 },
			}),
		).toMatchObject({ model: 'jev-1.13.0', usage: { input_tokens: 120, output_tokens: 15 } });
		expect(
			SystemOneDecisionResponseSchema.parse({
				id: 'dec-123',
				model: 'typesafe/jev-1.13',
				provider: 'TypeSafe',
				answers: { ok: { type: 'noul', noul: 0.5 } },
				usage: { input_tokens: 10, output_tokens: 1, cost: 0.0001 },
			}),
		).toMatchObject({ id: 'dec-123', provider: 'TypeSafe' });
		expect(
			SystemOneDecisionResponseSchema.parse({
				model: 'jev-1.13.0',
				answers: { ok: { type: 'noul', noul: 0.5 } },
				usage: { input_tokens: 10, output_tokens: 1, cost_usd: 0.001, credits_remaining_usd: -0.5 },
			}).usage?.credits_remaining_usd,
		).toBe(-0.5);
	});

	test('choice 选项描述支持 null，且未知字段原样保留', () => {
		expect(
			SystemOneDecisionRequestSchema.safeParse({
				state: 'x',
				questions: { q: { type: 'choice', instructions: 'x', criteria: { a: null } } },
			}).success,
		).toBe(true);
	});

	test('Jev 1.14：box 题型支持内联、multipart 与 OpenRouter 图片输入', () => {
		const questions = { mug: { type: 'box', instructions: 'the coffee mug in `photo`' } };
		const assets = {
			inlinePhoto: { type: 'image', format: 'png', data_base64: 'iVBORw0KGgo=', future: 1 },
			partPhoto: { type: 'image', part: 'photo' },
		};
		expect(
			SystemOneDecisionRequestSchema.parse({ state: { photo: ['inlinePhoto', 'partPhoto'] }, questions, assets }),
		).toMatchObject({ questions, assets });
		const state = [{ type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0KGgo=' } }];
		expect(SystemOneDecisionRequestSchema.parse({ state, questions }).state).toEqual(state);
	});

	test('未知问题与答案类型原样放行；已知类型保留精确字段错误', () => {
		const request = SystemOneDecisionRequestSchema.parse({
			state: 'x',
			questions: { q: { type: 'rank', instructions: 'x', items: ['a', 'b'] } },
		});
		expect(request.questions.q).toEqual({ type: 'rank', instructions: 'x', items: ['a', 'b'] });
		expect(
			SystemOneDecisionResponseSchema.parse({ model: 'jev-9', answers: { q: { type: 'rank', order: ['b', 'a'] } } })
				.answers.q,
		).toEqual({ type: 'rank', order: ['b', 'a'] });
	});

	test('box 答案支持空 confidence，已知答案 schema 可按 type 收窄', () => {
		const box = { top: 0.25, bottom: 0.82, left: 0.44, right: 0.84 };
		const answers = {
			mug: { type: 'box', box, confidence: null },
			team: { type: 'choice', choice: 'payments', probabilities: { payments: 1 } },
		};
		const response = SystemOneDecisionResponseSchema.parse({ model: 'jev-1.14.0', answers });
		expect(response.answers).toEqual(answers);
		const team = SystemOneKnownDecisionAnswerSchema.parse(response.answers.team);
		if (team.type !== 'choice') throw new Error('Expected a choice answer');
		expectTypeOf(team.probabilities).toEqualTypeOf<Record<string, number>>();
		expect(
			SystemOneDecisionResponseSchema.safeParse({
				model: 'jev-1.14.0',
				answers: { mug: { type: 'box', box: { ...box, top: '0.25' } } },
			}).success,
		).toBe(false);
	});

	test('Valen bbox 按图片索引定位，保留原始坐标与扩展字段', () => {
		const imagePart = { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0KGgo=' } };
		const state = { messages: [{ role: 'user', content: [imagePart, imagePart] }] };
		const questions = {
			mug: { type: 'bbox', instructions: 'Box the mug.', image: 1 },
			cup: { type: 'bbox', instructions: 'Box the cup.' },
		};
		const request = { model: 'valen-decision-1.5-0.8b', state, questions };
		expect(SystemOneDecisionRequestSchema.parse(request)).toEqual(request);
		expect(systemOneDecisionUsesImages({ state: 'x', questions })).toBe(true);
		expect(
			systemOneDecisionUsesImages({ state, questions: { q: { type: 'noul', instructions: 'Is it blue?' } } }),
		).toBe(true);

		const mug = { type: 'bbox', bbox: [0.2604, 0.3091, 0.821, 0.8243], point: [0.5407, 0.5667], confidence: 0.9507 };
		const response = { model: request.model, answers: { mug, cup: { ...mug, source: 'projector' } } };
		expect(SystemOneDecisionResponseSchema.parse(response)).toEqual(response);
		const answer = SystemOneKnownDecisionAnswerSchema.parse(response.answers.mug);
		if (answer.type !== 'bbox') throw new Error('Expected a bbox answer');
		expectTypeOf(answer.bbox).toEqualTypeOf<[number, number, number, number]>();
	});

	test('Valen bbox 的已知字段校验保留问题和答案路径', () => {
		for (const [invalid, field] of [
			[{ image: -1 }, 'image'],
			[{ image: 0.5 }, 'image'],
			[{ instructions: ' ' }, 'instructions'],
		] as const) {
			const result = SystemOneDecisionRequestSchema.safeParse({
				state: 'x',
				questions: { mug: { type: 'bbox', instructions: 'Box the mug.', ...invalid } },
			});
			expect(result.error?.issues[0]?.path).toEqual(['questions', 'mug', field]);
		}
		const result = SystemOneDecisionResponseSchema.safeParse({
			model: 'valen-decision-1.5-0.8b',
			answers: { mug: { type: 'bbox', bbox: [0.1, 0.2, 0.3] } },
		});
		expect(result.error?.issues[0]?.path).toEqual(['answers', 'mug', 'bbox']);
	});

	test('systemOneDecisionUsesImages 与图片识别/替换工具', () => {
		const noul = { q: { type: 'noul', instructions: 'x' } };
		expect(systemOneDecisionUsesImages({ state: 'x', questions: noul })).toBe(false);
		expect(systemOneDecisionUsesImages({ state: 'x', questions: noul, assets: {} })).toBe(false);
		expect(systemOneDecisionUsesImages({ state: { a: 'r' }, questions: noul, assets: { r: {} } })).toBe(true);
		expect(systemOneDecisionUsesImages({ state: 'x', questions: { b: { type: 'box', instructions: 'x' } } })).toBe(
			true,
		);
		expect(
			systemOneDecisionUsesImages({ state: [{ type: 'image_url', image_url: { url: 'data:' } }], questions: noul }),
		).toBe(true);
		expect(systemOneDecisionUsesImages('x')).toBe(false);

		const body = {
			state: 'See data:image/png;base64,iVBORw0KGgo= here',
			assets: { photo: { type: 'image', format: 'png', data_base64: 'iVBORw0KGgo=' } },
		};
		expect(countSystemOneDecisionImages(body)).toEqual({ count: 2, bytes: 16 });
		expect(replaceSystemOneDecisionImages(body, ({ format }) => `<${format}>`)).toEqual({
			state: 'See <png> here',
			assets: { photo: { type: 'image', format: 'png', data_base64: '<png>' } },
		});

		let deep: unknown = 'data:image/png;base64,iVBORw0KGgo=';
		for (let i = 0; i < 40; i++) deep = { nested: deep };
		const deepBody = { state: deep };
		expect(countSystemOneDecisionImages(deepBody)).toEqual({ count: 1, bytes: 8 });
		const replacedDeep = replaceSystemOneDecisionImages(deepBody, ({ format }) => `<${format}>`);
		expect(JSON.stringify(replacedDeep)).toContain('"<png>"');
		expect(JSON.stringify(replacedDeep)).not.toContain('iVBORw0KGgo=');
	});

	test('拒绝缺少判别字段的答案', () => {
		expect(
			SystemOneDecisionResponseSchema.safeParse({ model: 'jev', answers: { q: { type: 'choice', probabilities: {} } } })
				.success,
		).toBe(false);
	});
});
