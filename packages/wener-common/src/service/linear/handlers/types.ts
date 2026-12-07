import type { LinearCallOptions, LinearDryRunPreview } from '@wener/client/linear';
import type { LinearAdapter } from '../ILinearService';

export interface LinearHandlerContext {
	readonly adapter: LinearAdapter;
	read<T>(operation: () => Promise<T>, options?: LinearCallOptions): Promise<T>;
	write<T>(operation: () => Promise<T>, options?: LinearCallOptions): Promise<T>;
	preview(
		operation: string,
		kind: 'query' | 'mutation',
		query: string,
		variables: Record<string, unknown>,
		options?: LinearCallOptions,
	): Promise<LinearDryRunPreview>;
}

export type LinearHandlerFn<TInput = unknown, TOutput = unknown> = (
	ctx: LinearHandlerContext,
	input: TInput,
	options?: LinearCallOptions,
) => Promise<TOutput>;
