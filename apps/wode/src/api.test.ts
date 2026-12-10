import { expect, it } from 'vitest';
import { api } from './api';

it('reports the app liveness as non-cacheable JSON', async () => {
	const response = await api.request('/api/live');
	expect(response.status).toBe(200);
	expect(response.headers.get('cache-control')).toBe('no-store');
	await expect(response.json()).resolves.toEqual({ ok: true, app: 'wode' });
});

it.each(['/api', '/api/missing'])('keeps unknown API responses as JSON: %s', async (path) => {
	const response = await api.request(path);
	expect(response.status).toBe(404);
	expect(response.headers.get('cache-control')).toBe('no-store');
	await expect(response.json()).resolves.toEqual({ error: 'not_found' });
});
