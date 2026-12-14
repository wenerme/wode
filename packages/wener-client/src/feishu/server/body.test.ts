import { describe, expect, it } from 'vitest';
import { parseContentDispositionFilename } from './body';

describe('FeishuOpenApiClient', () => {
	it('parses only a safe base name from Content-Disposition', () => {
		expect(parseContentDispositionFilename("attachment; filename*=UTF-8''%E6%8A%A5%E5%91%8A.pdf")).toBe('报告.pdf');
		expect(parseContentDispositionFilename('attachment; filename="..\\..\\evil.sh"')).toBe('evil.sh');
		expect(parseContentDispositionFilename('attachment; filename=".."')).toBeUndefined();
		expect(parseContentDispositionFilename(null)).toBeUndefined();
	});
});
