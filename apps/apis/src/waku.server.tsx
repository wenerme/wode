import { fsRouter } from 'waku';
import adapter from 'waku/adapters/default';
import { apiApp, isApiPath } from './api';

type MiddlewareFn = NonNullable<NonNullable<Parameters<typeof adapter>[1]>['middlewareFns']>[number];

const apiMiddleware: MiddlewareFn = () => async (c, next) => {
	if (isApiPath(new URL(c.req.url).pathname)) {
		return apiApp.fetch(c.req.raw);
	}
	return next();
};

const pages = fsRouter(import.meta.glob('./pages/**/*.tsx'));

const serverEntry: ReturnType<typeof adapter> = adapter(pages, { middlewareFns: [apiMiddleware] });
export default serverEntry;
