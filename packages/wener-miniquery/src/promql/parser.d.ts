import type { PromqlExpr } from './ast/types';
import type { ParsePromqlOptions } from './parsePromql';

export function parse(input: string, options?: ParsePromqlOptions): PromqlExpr;
