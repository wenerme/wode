import { z } from 'zod';

/**
 * SystemOne Decision 线协议：TypeSafe `POST /v1/systemone`、托管版 `POST /api/v1/decide`、
 * OpenRouter `POST /api/alpha/decisions`，以及支持 decision 模型的 llama.cpp 构建 `POST /v1/systemone`。
 * 各实现共用命名 questions/answers 的结构，图片输入和定位题随模型而异。
 * 上游文档给出的上限（choice 最多 255 个选项、score 最多 10 级、约 64k token、图片尺寸与 32MiB 请求体）由上游校验，
 * 这里只保证结构正确，避免比上游更严格。
 *
 * jev-1.14（2026-10-14）起：
 * - `box` 问题（只有 instructions，没有 criteria），答案是一个框，四边为 0–1 比例、原点在左上角，`confidence` 可为 null；
 * - 图片：TypeSafe 原生用顶层 `assets`（key 为引用字符串，按纯文本替换出现在 state/instructions/criteria 中的引用），
 *   OpenRouter Decisions 用 state 数组里的 `{type:'image_url', image_url:{url:'data:...'}}`；带图片或 box 时 TypeSafe 原生
 *   要求请求头 `TypeSafe-Danger-Zone-Images: true`（见 `SystemOneDecisionDangerZoneHeaders`）。
 * - llama.cpp Valen 用 `state.messages[].content` 传入输入图，`bbox` 题用 `image` 选择图片，答案为 xyxy 坐标数组。
 * - 未知的问题/答案类型原样放行（只要求 `type` 是非空字符串），上游再加类型时不会提前拦截。
 */

/** 通用 instructions、criteria 描述和 state 可为文本或结构化数据；Valen bbox 的 instructions 只接受非空白文本。 */
const SystemOneStructuredSchema = z.union([z.string(), z.array(z.unknown()), z.record(z.string(), z.unknown())]);

export const SystemOneDecisionStateSchema = SystemOneStructuredSchema;
export const SystemOneDecisionInstructionsSchema = SystemOneStructuredSchema;

/** noul：校准后的是/否问题；criteria 可选，分别描述 yes 与 no 的含义。 */
export const SystemOneNoulQuestionSchema = z.looseObject({
	type: z.literal('noul'),
	instructions: SystemOneDecisionInstructionsSchema,
	criteria: z
		.looseObject({
			true: SystemOneStructuredSchema.nullish(),
			false: SystemOneStructuredSchema.nullish(),
		})
		.optional(),
});

/** choice：从命名选项中选出一个；选项描述可为 null。 */
export const SystemOneChoiceQuestionSchema = z.looseObject({
	type: z.literal('choice'),
	instructions: SystemOneDecisionInstructionsSchema,
	criteria: z
		// 选项描述为 null 是上游线协议的合法值（只给选项名不给描述）；record value 没有缺省语义，保留 nullable。
		.record(z.string().min(1), SystemOneStructuredSchema.nullable())
		.refine((criteria) => Object.keys(criteria).length > 0, 'choice criteria must contain at least one option'),
});

/** score：按从低到高排列的等级描述打分，至少两级。 */
export const SystemOneScoreQuestionSchema = z.looseObject({
	type: z.literal('score'),
	instructions: SystemOneDecisionInstructionsSchema,
	criteria: z.array(SystemOneStructuredSchema).min(2),
});

/** box（jev-1.14 起）：在请求的图片里定位 instructions 描述的目标；不带 criteria。 */
export const SystemOneBoxQuestionSchema = z.looseObject({
	type: z.literal('box'),
	instructions: SystemOneDecisionInstructionsSchema,
});

/** Valen 定位题。省略 image 时由后端选择第一张图。 */
export const SystemOneBBoxQuestionSchema = z.looseObject({
	type: z.literal('bbox'),
	instructions: z.string().refine((value) => value.trim().length > 0, 'bbox instructions must be nonempty text'),
	image: z.number().multipleOf(1).nonnegative().optional().describe('Zero-based index of the input image.'),
});

/** 已知类型的问题（判别联合，错误消息精确到字段）。 */
export const SystemOneKnownDecisionQuestionSchema = z.discriminatedUnion('type', [
	SystemOneNoulQuestionSchema,
	SystemOneChoiceQuestionSchema,
	SystemOneScoreQuestionSchema,
	SystemOneBoxQuestionSchema,
	SystemOneBBoxQuestionSchema,
]);

export const SystemOneDecisionQuestionTypes = ['noul', 'choice', 'score', 'box', 'bbox'] as const;
const KnownQuestionTypes = new Set<string>(SystemOneDecisionQuestionTypes);

/**
 * 问题：已知类型按各自 schema 校验；未知类型只要求 `type` 是非空字符串，原样交给上游判断。
 * 用 superRefine 而不是 union：union 会把已知类型的精确错误包成 invalid_union。
 */
export const SystemOneDecisionQuestionSchema = openTypedSchema(
	SystemOneKnownDecisionQuestionSchema,
	KnownQuestionTypes,
);

/**
 * 图片资产（jev-1.14 文档，1.13 也接受）：`data_base64`（标准 base64、无 `data:` 前缀）配 `format`，
 * 或 multipart 里的 `part`。格式、尺寸（每边 280–1568px）、大小（解码后 16MiB）由上游校验。
 */
export const SystemOneDecisionAssetSchema = z.looseObject({
	type: z.string().optional(),
	format: z.string().optional(),
	data_base64: z.string().optional(),
	part: z.string().optional(),
});

export const SystemOneDecisionRequestSchema = z.looseObject({
	/** 模型名：TypeSafe 的 `jev-latest` 或固定版本（如 `jev-1.13.0`、OpenRouter 的 `typesafe/jev-1.13`）；TypeSafe 上游缺省时为 `jev-latest`。 */
	model: z.string().min(1).optional(),
	state: SystemOneDecisionStateSchema,
	/** 问题 key 由调用方命名，答案按相同 key 返回；key 不参与推理。 */
	questions: z
		.record(z.string().min(1), SystemOneDecisionQuestionSchema)
		.refine((questions) => Object.keys(questions).length > 0, 'questions must contain at least one question'),
	/** 图片资产，key 为引用字符串；每个资产都必须在 state、instructions 或 criteria 中被引用（上游校验）。 */
	assets: z.record(z.string().min(1), SystemOneDecisionAssetSchema).optional(),
});

const Probability = z.number().finite();
const Probabilities = z.record(z.string(), Probability);

export const SystemOneNoulAnswerSchema = z.looseObject({
	type: z.literal('noul'),
	/** 回答为 yes 的概率，0 表示 no，1 表示 yes。 */
	noul: Probability,
});

export const SystemOneChoiceAnswerSchema = z.looseObject({
	type: z.literal('choice'),
	choice: z.string(),
	probabilities: Probabilities,
	confidence: Probability.optional(),
});

export const SystemOneScoreAnswerSchema = z.looseObject({
	type: z.literal('score'),
	/** 按概率加权的等级值，可能落在两级之间。 */
	score: z.number().finite(),
	/** 等级序号（字符串 key）到等级描述的映射。 */
	legend: z.record(z.string(), SystemOneStructuredSchema).optional(),
	probabilities: Probabilities,
	confidence: Probability.optional(),
});

/** box 的四条边：比例 0–1，原点在左上角（left/right 相对宽度，top/bottom 相对高度）。范围由上游保证，这里只校验是数。 */
export const SystemOneBoxSchema = z.looseObject({
	top: z.number().finite(),
	bottom: z.number().finite(),
	left: z.number().finite(),
	right: z.number().finite(),
});

export const SystemOneBoxAnswerSchema = z.looseObject({
	type: z.literal('box'),
	box: SystemOneBoxSchema,
	/** 模型不给 confidence 时为 null（官方 OpenAPI）。 */
	confidence: Probability.nullish(),
});

/** Valen 原始框的顺序为 [x1, y1, x2, y2]，相对于选中图片归一化。 */
export const SystemOneBBoxSchema = z.tuple([z.number(), z.number(), z.number(), z.number()]);

export const SystemOneBBoxAnswerSchema = z.looseObject({
	type: z.literal('bbox'),
	bbox: SystemOneBBoxSchema,
	point: z.tuple([z.number(), z.number()]).optional().describe('Normalized center of the box.'),
	confidence: Probability.nullish(),
});

/** 已知类型的答案（判别联合）。 */
export const SystemOneKnownDecisionAnswerSchema = z.discriminatedUnion('type', [
	SystemOneNoulAnswerSchema,
	SystemOneChoiceAnswerSchema,
	SystemOneScoreAnswerSchema,
	SystemOneBoxAnswerSchema,
	SystemOneBBoxAnswerSchema,
]);

/** 答案：已知类型按各自 schema 校验，未知类型原样放行（只要求 `type` 是非空字符串）。 */
export const SystemOneDecisionAnswerSchema = openTypedSchema(SystemOneKnownDecisionAnswerSchema, KnownQuestionTypes);

/** 官方 usage 只含 token；托管版追加 cost_usd/credits_remaining_usd，OpenRouter 追加 cost。 */
export const SystemOneDecisionUsageSchema = z.looseObject({
	input_tokens: z.number().int().nonnegative().optional(),
	output_tokens: z.number().int().nonnegative().optional(),
	cost: z.number().nonnegative().optional(),
	cost_usd: z.number().nonnegative().optional(),
	credits_remaining_usd: z.number().optional(),
});

export const SystemOneDecisionResponseSchema = z.looseObject({
	/** OpenRouter 返回生成 ID，官方与托管版不返回。 */
	id: z.string().optional(),
	/** 实际执行的模型版本，例如 `jev-1.13.0`。 */
	model: z.string(),
	provider: z.string().optional(),
	answers: z.record(z.string(), SystemOneDecisionAnswerSchema),
	usage: SystemOneDecisionUsageSchema.optional(),
});

/**
 * TypeSafe 原生的「danger zone」开关头：带图片（assets）或 box 问题时必须 `TypeSafe-Danger-Zone-Images: true`，
 * 否则 400；长上下文（262k）要 `TypeSafe-Danger-Zone-Long-Context: true`。OpenRouter 不需要，但收到也无害。
 */
export const SystemOneDecisionDangerZoneHeaders = Object.freeze({
	images: 'TypeSafe-Danger-Zone-Images',
	longContext: 'TypeSafe-Danger-Zone-Long-Context',
} as const);

/** 请求是否用到图片能力，包括 assets、定位题或 state 中的 image_url 部分。 */
export function systemOneDecisionUsesImages(body: unknown): boolean {
	if (!isRecord(body)) return false;
	if (isRecord(body.assets) && Object.keys(body.assets).length > 0) return true;
	if (
		isRecord(body.questions) &&
		Object.values(body.questions).some((q) => isRecord(q) && (q.type === 'box' || q.type === 'bbox'))
	)
		return true;
	const isImagePart = (part: unknown) => isRecord(part) && part.type === 'image_url';
	const { state } = body;
	if (Array.isArray(state)) return state.some(isImagePart);
	return (
		isRecord(state) &&
		Array.isArray(state.messages) &&
		state.messages.some(
			(message) => isRecord(message) && Array.isArray(message.content) && message.content.some(isImagePart),
		)
	);
}

/**
 * 已知 `type` 走判别联合（保留字段级错误）；未知 `type` 只要求是非空字符串。输出类型是已知联合或带 `type` 的宽松对象。
 */
function openTypedSchema<T extends z.ZodType<{ type: string }>>(known: T, types: ReadonlySet<string>) {
	return z
		.looseObject({ type: z.string().min(1) })
		.pipe(z.custom<z.infer<T> | SystemOneUnknownTyped>())
		.superRefine((value, context) => {
			if (!types.has(value.type)) return;
			const parsed = known.safeParse(value);
			if (parsed.success) return;
			for (const issue of parsed.error.issues) context.addIssue({ ...issue } as never);
		});
}

/** 未知类型的问题或答案：只有 `type`，其余字段原样保留。 */
export type SystemOneUnknownTyped = { type: string; [key: string]: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export type SystemOneKnownDecisionQuestion = z.infer<typeof SystemOneKnownDecisionQuestionSchema>;
export type SystemOneKnownDecisionAnswer = z.infer<typeof SystemOneKnownDecisionAnswerSchema>;
export type SystemOneDecisionQuestion = SystemOneKnownDecisionQuestion | SystemOneUnknownTyped;
export type SystemOneDecisionAnswer = SystemOneKnownDecisionAnswer | SystemOneUnknownTyped;
export type SystemOneDecisionAsset = z.infer<typeof SystemOneDecisionAssetSchema>;
export type SystemOneBox = z.infer<typeof SystemOneBoxSchema>;
export type SystemOneBBox = z.infer<typeof SystemOneBBoxSchema>;
export type SystemOneBBoxQuestion = z.infer<typeof SystemOneBBoxQuestionSchema>;
export type SystemOneBBoxAnswer = z.infer<typeof SystemOneBBoxAnswerSchema>;
export type SystemOneDecisionUsage = z.infer<typeof SystemOneDecisionUsageSchema>;
export type SystemOneDecisionRequest = z.infer<typeof SystemOneDecisionRequestSchema>;
export type SystemOneDecisionResponse = z.infer<typeof SystemOneDecisionResponseSchema>;
