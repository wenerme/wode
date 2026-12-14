import { fsRouter } from 'waku';
import adapter from 'waku/adapters/default';
import { api } from './api';

const pages = fsRouter(import.meta.glob('./pages/**/*.tsx'));

export default adapter(pages, {
	middlewareFns: [
		() => async (c, next) => {
			const path = new URL(c.req.url).pathname;
			if (path === '/api' || path.startsWith('/api/')) return api.fetch(c.req.raw);
			return next();
		},
	],
});
