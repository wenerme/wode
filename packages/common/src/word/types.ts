export interface WordDocumentImage {
	href: string;
	filename: string;
	data: Uint8Array;
	mediaType?: string;
}

export interface WordDocumentResult {
	markdown: string;
	images: readonly WordDocumentImage[];
	warnings: readonly string[];
}

export class WordDocumentError extends Error {
	readonly kind: 'input' | 'runtime';
	constructor(
		message = 'Invalid, unsupported, or oversized Word document.',
		options?: ErrorOptions & { kind?: 'input' | 'runtime' },
	) {
		super(message, options);
		this.name = 'WordDocumentError';
		this.kind = options?.kind ?? 'input';
	}
}

export function check(value: unknown): asserts value {
	if (!value) throw new WordDocumentError();
}
/** Input archive and legacy converter output bounds shared by hosts. */
export const MaxWordDocumentBytes = 16 * 1024 * 1024;
