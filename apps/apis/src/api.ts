import { Hono } from 'hono';

export function createApiApp() {
	const app = new Hono().basePath('/api');
	app.get('/live', (c) => {
		c.header('Cache-Control', 'no-store');
		return c.json({ ok: true, app: 'apis' });
	});
	app.notFound((c) => {
		c.header('Cache-Control', 'no-store');
		return c.json({ error: 'not_found' }, 404);
	});
	return app;
}

export const apiApp = createApiApp();

export function isApiPath(pathname: string): boolean {
	return pathname === '/api' || pathname.startsWith('/api/');
}
