import { Hono } from 'hono';

export const api = new Hono().basePath('/api');

api.get('/live', (c) => c.json({ ok: true, app: 'wode' }, 200, { 'Cache-Control': 'no-store' }));
api.notFound((c) => c.json({ error: 'not_found' }, 404, { 'Cache-Control': 'no-store' }));
