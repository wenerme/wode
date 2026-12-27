import type { EnumValues } from './types';

/** Known hosted API services with vendor-specific wire definitions. Independent of the wire protocol. */
export const ApiServiceType = Object.freeze({
	__proto__: null,
	DeepSeek: 'deepseek',
	BigModel: 'bigmodel',
	Kimi: 'kimi',
	Bailian: 'bailian',
	OpenRouter: 'openrouter',
} as const);
export type ApiServiceType = EnumValues<typeof ApiServiceType>;
