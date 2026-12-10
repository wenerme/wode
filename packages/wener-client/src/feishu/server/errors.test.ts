import { describe, expect, it } from 'vitest';
import { feishuScopeApplyUrl } from './endpoints';
import { failure, feishuScopes, formatFeishuFailureDetail, parseFeishuFailureDetail } from './errors';

describe('Feishu failure detail', () => {
	it.each([
		[{ status: 400, code: 1770001, logId: 'abc_1' }, ' (HTTP 400, code=1770001, log_id=abc_1)'],
		[{ code: 99991400 }, ' (code=99991400)'],
		[{ status: 503 }, ' (HTTP 503)'],
		[{}, ''],
		[
			{ status: 400, code: 99991672, scopes: ['im:chat:readonly', 'im:chat'] },
			' (HTTP 400, code=99991672, scopes=im:chat:readonly|im:chat)',
		],
	])('formats and parses back %j', (detail, suffix) => {
		expect(formatFeishuFailureDetail(detail)).toBe(suffix);
		const { logId: _, ...parsed } = detail as { logId?: string };
		expect(parseFeishuFailureDetail(`Feishu OpenAPI request failed${suffix}`)).toEqual(parsed);
	});

	it('builds the same message and structured fields from an upstream body', () => {
		const error = failure('Feishu OpenAPI request failed', 400, { code: 230002, error: { log_id: 'L1' } });
		expect(error.message).toBe('Feishu OpenAPI request failed (HTTP 400, code=230002, log_id=L1)');
		expect([error.status, error.code, error.logId]).toEqual([400, 230002, 'L1']);
	});

	it('reads missing scopes from permission_violations, keeping only valid names', () => {
		const violations = (subjects: unknown[]) => ({
			code: 99991672,
			msg: 'Access denied. One of the following scopes is required: [im:chat]. Apply at https://evil.test/x',
			error: { log_id: 'L2', permission_violations: subjects.map((subject) => ({ subject })) },
		});
		const error = failure('Feishu OpenAPI request failed', 400, violations(['im:chat:readonly', 'im:chat']));
		expect(error.scopes).toEqual(['im:chat:readonly', 'im:chat']);
		expect(error.message).toBe(
			'Feishu OpenAPI request failed (HTTP 400, code=99991672, log_id=L2, scopes=im:chat:readonly|im:chat)',
		);
		// Free text, wrong case, separators, duplicates and non-strings are dropped; the msg is never read.
		const mixed = failure(
			'x',
			400,
			violations(['im:chat', 'IM:CHAT', 'im chat', 'im', 'im:chat', 'a:b&c=d', 7, null, 'contact:user.id:readonly']),
		);
		expect(mixed.scopes).toEqual(['im:chat', 'contact:user.id:readonly']);
		expect(mixed.message).not.toContain('evil');
		expect(failure('x', 400, violations(Array.from({ length: 15 }, (_, i) => `scope${i}:read`))).scopes).toHaveLength(
			10,
		);
		expect(failure('x', 400, { code: 99991672, error: { permission_violations: 'im:chat' } }).scopes).toBeUndefined();
		expect(feishuScopes(['im:chat', 'x'.repeat(200) + ':y'])).toEqual(['im:chat']);
	});

	it('builds the scope-apply console link like lark-cli, only from valid parts', () => {
		expect(feishuScopeApplyUrl('feishu', 'cli_a1b2', ['im:chat', 'im:chat:readonly'])).toBe(
			'https://open.feishu.cn/page/scope-apply?clientID=cli_a1b2&scopes=im%3Achat%2Cim%3Achat%3Areadonly',
		);
		expect(feishuScopeApplyUrl('lark', 'cli_a1b2', ['im:chat'])).toBe(
			'https://open.larksuite.com/page/scope-apply?clientID=cli_a1b2&scopes=im%3Achat',
		);
		expect(feishuScopeApplyUrl('feishu', 'cli&x=1', ['im:chat'])).toBeUndefined();
		expect(feishuScopeApplyUrl('feishu', 'cli_a1b2', [])).toBeUndefined();
	});
});
