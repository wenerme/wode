import { describe, expect, it } from 'vitest';
import { apiApp, isApiPath } from './api';

describe('apis api', () => {
	it('GET /api/live returns ok without caching', async () => {
		const res = await apiApp.request('/api/live');
		expect(res.status).toBe(200);
		expect(res.headers.get('Cache-Control')).toBe('no-store');
		expect(await res.json()).toEqual({ ok: true, app: 'apis' });
	});

	it('returns JSON 404 for unmatched /api routes', async () => {
		for (const path of ['/api', '/api/missing']) {
			const res = await apiApp.request(path);
			expect(res.status).toBe(404);
			expect(res.headers.get('Content-Type')).toContain('application/json');
			expect(res.headers.get('Cache-Control')).toBe('no-store');
			expect(await res.json()).toEqual({ error: 'not_found' });
		}
	});

	it('matches only /api paths', () => {
		expect(isApiPath('/api')).toBe(true);
		expect(isApiPath('/api/live')).toBe(true);
		expect(isApiPath('/apis')).toBe(false);
		expect(isApiPath('/')).toBe(false);
	});
});
